(function attachSignupFlowHelpers(root, factory) {
  root.MultiPageSignupFlowHelpers = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createSignupFlowHelpersModule() {
  function createSignupFlowHelpers(deps = {}) {
    const {
      addLog,
      buildGeneratedAliasEmail,
      chrome,
      ensureContentScriptReadyOnTab,
      ensureHotmailAccountForFlow,
      ensureMail2925AccountForFlow,
      ensureLuckmailPurchaseForFlow,
      getState,
      isGeneratedAliasProvider,
      isReusableGeneratedAliasEmail,
      isHotmailProvider,
      isRetryableContentScriptTransportError = () => false,
      isLuckmailProvider,
      isSignupEmailVerificationPageUrl,
      isSignupPasswordPageUrl,
      phoneVerificationHelpers,
      reuseOrCreateTab,
      sendToContentScriptResilient,
      setEmailState,
      setState,
      SIGNUP_AUTH_ENTRY_URL = 'https://auth.openai.com/create-account',
      SIGNUP_ENTRY_URL,
      SIGNUP_PAGE_INJECT_FILES,
      waitForTabUrlMatch,
    } = deps;
    const AUTO_RUN_RESTART_STEP1_ERROR_PREFIX = 'AUTO_RUN_RESTART_STEP1::';
    const SIGNUP_PHONE_REPLACEMENT_MAX_ATTEMPTS = 3;

    function getErrorMessage(error) {
      return String(typeof error === 'string' ? error : error?.message || '');
    }

    function isSignupEntryUnavailableErrorMessage(errorLike) {
      return /当前页面没有可用的注册入口，也不在邮箱\/密码页|未找到可用的邮箱输入入口/i.test(
        getErrorMessage(errorLike)
      );
    }

    async function openSignupEntryTab(step = 1, options = {}) {
      const tabId = await reuseOrCreateTab('signup-page', SIGNUP_ENTRY_URL, {
        ...options,
        inject: SIGNUP_PAGE_INJECT_FILES,
        injectSource: 'signup-page',
      });

      await ensureContentScriptReadyOnTab('signup-page', tabId, {
        inject: SIGNUP_PAGE_INJECT_FILES,
        injectSource: 'signup-page',
        timeoutMs: 45000,
        retryDelayMs: 900,
        logMessage: `步骤 ${step}：ChatGPT 官网仍在加载，正在重试连接内容脚本...`,
      });

      return tabId;
    }

    async function openSignupAuthEntryTab(step = 1) {
      const tabId = await reuseOrCreateTab('signup-page', SIGNUP_AUTH_ENTRY_URL, {
        inject: SIGNUP_PAGE_INJECT_FILES,
        injectSource: 'signup-page',
      });

      await ensureContentScriptReadyOnTab('signup-page', tabId, {
        inject: SIGNUP_PAGE_INJECT_FILES,
        injectSource: 'signup-page',
        timeoutMs: 45000,
        retryDelayMs: 900,
        logMessage: `步骤 ${step}：认证入口页仍在加载，正在重试连接内容脚本...`,
      });

      return tabId;
    }

    async function ensureSignupEntryReadyInTab(tabId, step = 1, logMessage = `步骤 ${step}：官网注册入口正在切换，等待页面恢复...`) {
      const result = await sendToContentScriptResilient('signup-page', {
        type: 'ENSURE_SIGNUP_ENTRY_READY',
        step,
        source: 'background',
        payload: {},
      }, {
        timeoutMs: 20000,
        retryDelayMs: 700,
        logMessage,
      });

      if (result?.error) {
        throw new Error(result.error);
      }

      return result || {};
    }

    async function ensureSignupAuthEntryPageReady(step = 1) {
      const tabId = await openSignupAuthEntryTab(step);
      const result = await ensureSignupEntryReadyInTab(
        tabId,
        step,
        `步骤 ${step}：认证入口页正在切换，等待页面恢复...`
      );
      return { tabId, result };
    }

    async function ensureSignupEntryPageReady(step = 1) {
      const tabId = await openSignupEntryTab(step);
      try {
        const result = await ensureSignupEntryReadyInTab(
          tabId,
          step,
          `步骤 ${step}：官网注册入口正在切换，等待页面恢复...`
        );
        return { tabId, result };
      } catch (error) {
        if (!isSignupEntryUnavailableErrorMessage(error)) {
          throw error;
        }
        if (typeof addLog === 'function') {
          await addLog(`步骤 ${step}：官网首页未识别到可用注册入口，正在切换到认证入口页重试...`, 'warn');
        }
        return ensureSignupAuthEntryPageReady(step);
      }
    }

    function resolveSignupPostEmailState(rawUrl) {
      if (isSignupPasswordPageUrl(rawUrl)) {
        return 'password_page';
      }
      if (isSignupEmailVerificationPageUrl(rawUrl)) {
        return 'verification_page';
      }
      return '';
    }

    async function ensureSignupPostEmailPageReadyInTab(tabId, step = 2, options = {}) {
      const { skipUrlWait = false } = options;
      let landingUrl = '';
      let landingState = '';

      if (!skipUrlWait) {
        const matchedTab = await waitForTabUrlMatch(tabId, (url) => Boolean(resolveSignupPostEmailState(url)), {
          timeoutMs: 45000,
          retryDelayMs: 300,
        });
        if (!matchedTab) {
          throw new Error('等待邮箱提交后的页面跳转超时，请检查页面是否仍停留在邮箱输入页。');
        }

        landingUrl = matchedTab.url || '';
        landingState = resolveSignupPostEmailState(landingUrl);
      }

      if (!landingState) {
        try {
          const currentTab = await chrome.tabs.get(tabId);
          landingUrl = landingUrl || currentTab?.url || '';
          landingState = resolveSignupPostEmailState(landingUrl);
        } catch {
          landingUrl = landingUrl || '';
        }
      }

      if (!landingState) {
        throw new Error(`邮箱提交后未能识别当前页面，既不是密码页也不是邮箱验证码页。URL: ${landingUrl || 'unknown'}`);
      }

      await ensureContentScriptReadyOnTab('signup-page', tabId, {
        inject: SIGNUP_PAGE_INJECT_FILES,
        injectSource: 'signup-page',
        timeoutMs: 45000,
        retryDelayMs: 900,
        logMessage: landingState === 'verification_page'
          ? `步骤 ${step}：邮箱验证码页仍在加载，正在等待页面恢复...`
          : `步骤 ${step}：密码页仍在加载，正在重试连接内容脚本...`,
      });

      if (landingState === 'verification_page') {
        return {
          ready: true,
          state: landingState,
          url: landingUrl,
        };
      }

      const result = await sendToContentScriptResilient('signup-page', {
        type: 'ENSURE_SIGNUP_PASSWORD_PAGE_READY',
        step,
        source: 'background',
        payload: {},
      }, {
        timeoutMs: 20000,
        retryDelayMs: 700,
        logMessage: `步骤 ${step}：认证页正在切换，等待密码页重新就绪...`,
      });

      if (result?.error) {
        throw new Error(result.error);
      }

      return {
        ...(result || {}),
        ready: true,
        state: landingState,
        url: landingUrl,
      };
    }

    async function ensureSignupPasswordPageReadyInTab(tabId, step = 2, options = {}) {
      const result = await ensureSignupPostEmailPageReadyInTab(tabId, step, options);
      if (result.state !== 'password_page') {
        throw new Error(`当前页面不是密码页，实际落地为 ${result.state || 'unknown'}。URL: ${result.url || 'unknown'}`);
      }
      return result;
    }

    function isSignupPhoneReplacementResult(result) {
      return Boolean(result?.replacePhoneNumber);
    }

    function isPhoneSignupState(state = {}) {
      return String(state?.signupIdentifierType || '').trim().toLowerCase() === 'phone';
    }

    function buildRestartFromStep1Error(step, message) {
      return new Error(`${AUTO_RUN_RESTART_STEP1_ERROR_PREFIX}步骤 ${step}：${String(message || '').trim()}`);
    }

    async function runPrepareSignupVerification(tabId, password = '', step = 3, prepareSource = '') {
      await ensureContentScriptReadyOnTab('signup-page', tabId, {
        inject: SIGNUP_PAGE_INJECT_FILES,
        injectSource: 'signup-page',
        timeoutMs: 45000,
        retryDelayMs: 900,
        logMessage: `步骤 ${step}：认证页仍在切换，正在等待页面恢复后继续确认提交流程...`,
      });

      try {
        const result = await sendToContentScriptResilient('signup-page', {
          type: 'PREPARE_SIGNUP_VERIFICATION',
          step,
          source: 'background',
          payload: {
            password: password || '',
            prepareSource: String(prepareSource || '').trim() || (step === 3 ? 'step3_finalize' : `step${step}_finalize`),
            prepareLogLabel: step === 3 ? '步骤 3 收尾' : `步骤 ${step} 收尾`,
          },
        }, {
          timeoutMs: 30000,
          retryDelayMs: 700,
          logMessage: `步骤 ${step}：密码已提交，正在确认是否进入下一页面，必要时自动恢复重试页...`,
        });
        if (result?.error) {
          throw new Error(result.error);
        }
        return result || {};
      } catch (error) {
        if (isRetryableContentScriptTransportError(error)) {
          const message = `步骤 ${step}：认证页在提交后切换过程中页面通信超时，未能重新就绪，暂时无法确认是否进入下一页面。请重试当前轮。`;
          if (typeof addLog === 'function') {
            await addLog(message, 'warn');
          }
          throw new Error(message);
        }
        throw error;
      }
    }

    async function requestReplacementSignupPhoneAfterPasswordConflict(tabId, password = '', step = 3, replacementResult = {}, attemptNumber = 1) {
      if (!Number.isInteger(tabId)) {
        throw new Error(`认证页面标签页已关闭，无法完成步骤 ${step} 的换号恢复。`);
      }
      if (typeof getState !== 'function' || typeof setState !== 'function') {
        throw new Error(`步骤 ${step}：当前版本缺少换号恢复所需的状态读写能力。`);
      }
      if (!phoneVerificationHelpers?.requestPhoneActivation) {
        throw new Error(`步骤 ${step}：当前版本缺少自动换号能力，请回到步骤 2 手动换号后重试。`);
      }

      const latestState = await getState();
      if (!isPhoneSignupState(latestState)) {
        throw new Error(`步骤 ${step}：检测到“${replacementResult?.errorText || '与此电话号码相关联的帐户已存在'}”，但当前流程不是手机号注册。`);
      }

      const previousActivation = latestState.currentPhoneActivation || (
        latestState.phoneNumber
          ? { phoneNumber: latestState.phoneNumber }
          : null
      );
      if (typeof phoneVerificationHelpers.cancelPhoneActivation === 'function' && previousActivation) {
        await phoneVerificationHelpers.cancelPhoneActivation(latestState, previousActivation);
      }

      await setState({
        phoneNumber: null,
        currentPhoneActivation: null,
      });
      const conflictText = replacementResult?.errorText || '与此电话号码相关联的帐户已存在';
      await addLog(
        `步骤 ${step}：手机号 ${previousActivation?.phoneNumber || latestState.phoneNumber || '未知号码'} 出现“${conflictText}”，需要回到步骤 1 重新开始。`,
        'warn'
      );
      throw buildRestartFromStep1Error(
        step,
        `手机号 ${previousActivation?.phoneNumber || latestState.phoneNumber || '未知号码'} 出现“${conflictText}”，说明该号码已注册，需要重新开始新一轮。`
      );
    }

    async function finalizeSignupPasswordSubmitInTab(tabId, password = '', step = 3) {
      if (!Number.isInteger(tabId)) {
        throw new Error(`认证页面标签页已关闭，无法完成步骤 ${step} 的提交后确认。`);
      }

      let currentTabId = tabId;
      for (let attempt = 1; attempt <= SIGNUP_PHONE_REPLACEMENT_MAX_ATTEMPTS; attempt += 1) {
        const result = await runPrepareSignupVerification(currentTabId, password, step);
        if (!isSignupPhoneReplacementResult(result)) {
          return result || {};
        }

        if (attempt >= SIGNUP_PHONE_REPLACEMENT_MAX_ATTEMPTS) {
          throw new Error(
            `步骤 ${step}：连续更换 ${SIGNUP_PHONE_REPLACEMENT_MAX_ATTEMPTS} 个手机号后，仍提示“${result.errorText || '与此电话号码相关联的帐户已存在'}”，请稍后重试。`
          );
        }

        const replacement = await requestReplacementSignupPhoneAfterPasswordConflict(
          currentTabId,
          password,
          step,
          result,
          attempt + 1
        );
        currentTabId = replacement.nextTabId;
      }

      throw new Error(`步骤 ${step}：手机号换号恢复失败，请稍后重试。`);
    }

    async function resolveSignupEmailForFlow(state) {
      let resolvedEmail = state.email;
      if (isHotmailProvider(state)) {
        const account = await ensureHotmailAccountForFlow({
          allowAllocate: true,
          markUsed: true,
          preferredAccountId: state.currentHotmailAccountId || null,
        });
        resolvedEmail = account.email;
      } else if (isLuckmailProvider(state)) {
        const purchase = await ensureLuckmailPurchaseForFlow({ allowReuse: true });
        resolvedEmail = purchase.email_address;
      } else if (isGeneratedAliasProvider(state)) {
        if (Boolean(state?.mail2925UseAccountPool)
          && String(state?.mailProvider || '').trim().toLowerCase() === '2925'
          && typeof ensureMail2925AccountForFlow === 'function') {
          await ensureMail2925AccountForFlow({
            allowAllocate: true,
            preferredAccountId: state.currentMail2925AccountId || null,
            markUsed: true,
          });
        }
        if (!isReusableGeneratedAliasEmail?.(state, resolvedEmail)) {
          resolvedEmail = buildGeneratedAliasEmail(state);
        }
      }

      if (!resolvedEmail) {
        throw new Error('缺少邮箱地址，请先在侧边栏粘贴邮箱。');
      }

      if (resolvedEmail !== state.email) {
        await setEmailState(resolvedEmail);
      }

      return resolvedEmail;
    }

    return {
      ensureSignupAuthEntryPageReady,
      ensureSignupEntryPageReady,
      ensureSignupPostEmailPageReadyInTab,
      finalizeSignupPasswordSubmitInTab,
      ensureSignupPasswordPageReadyInTab,
      openSignupAuthEntryTab,
      openSignupEntryTab,
      resolveSignupEmailForFlow,
    };
  }

  return {
    createSignupFlowHelpers,
  };
});
