(function attachBackgroundStep3(root, factory) {
  root.MultiPageBackgroundStep3 = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createBackgroundStep3Module() {
  function createStep3Executor(deps = {}) {
    const {
      addLog,
      chrome,
      ensureContentScriptReadyOnTab,
      generatePassword,
      getTabId,
      isTabAlive,
      sendToContentScript,
      setPasswordState,
      setState,
      SIGNUP_PAGE_INJECT_FILES,
    } = deps;

    async function executeStep3(state) {
      const isPhoneSignup = String(state.signupIdentifierType || '').trim().toLowerCase() === 'phone';
      const resolvedEmail = String(state.email || '').trim();
      const resolvedPhone = String(state.phoneNumber || '').trim();
      if (!isPhoneSignup && !resolvedEmail) {
        throw new Error('缺少邮箱地址，请先完成步骤 2。');
      }
      if (isPhoneSignup && !resolvedPhone) {
        throw new Error('缺少手机号，请先完成步骤 2。');
      }

      const signupTabId = await getTabId('signup-page');
      if (!signupTabId || !(await isTabAlive('signup-page'))) {
        throw new Error('认证页面标签页已关闭，请先重新完成步骤 2。');
      }

      const password = state.customPassword || state.password || generatePassword();
      await setPasswordState(password);

      const accounts = state.accounts || [];
      // 手机号注册模式下，Duck 邮箱会在后续绑定步骤补齐。
      accounts.push({
        ...(resolvedEmail ? { email: resolvedEmail } : {}),
        ...(resolvedPhone ? { phoneNumber: resolvedPhone } : {}),
        password,
        createdAt: new Date().toISOString(),
      });
      await setState({ accounts });

      await chrome.tabs.update(signupTabId, { active: true });
      await ensureContentScriptReadyOnTab('signup-page', signupTabId, {
        inject: SIGNUP_PAGE_INJECT_FILES,
        injectSource: 'signup-page',
        timeoutMs: 45000,
        retryDelayMs: 900,
        logMessage: '步骤 3：密码页内容脚本未就绪，正在等待页面恢复...',
      });

      await addLog(
        `步骤 3：正在填写密码，注册标识为 ${isPhoneSignup ? resolvedPhone : resolvedEmail}，密码为${state.customPassword ? '自定义' : '自动生成'}（${password.length} 位）`
      );
      const payload = isPhoneSignup
        ? {
          email: '',
          phoneNumber: resolvedPhone,
          signupIdentifierType: 'phone',
          password,
        }
        : { email: resolvedEmail, password };

      await sendToContentScript('signup-page', {
        type: 'EXECUTE_STEP',
        step: 3,
        source: 'background',
        payload,
      });
    }

    return { executeStep3 };
  }

  return { createStep3Executor };
});
