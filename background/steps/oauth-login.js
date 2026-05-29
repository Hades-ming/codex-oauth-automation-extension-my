(function attachBackgroundStep7(root, factory) {
  root.MultiPageBackgroundStep7 = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createBackgroundStep7Module() {
  function createStep7Executor(deps = {}) {
    const {
      addLog,
      completeStepFromBackground,
      getErrorMessage,
      getLoginAuthStateLabel,
      getOAuthFlowStepTimeoutMs,
      getState,
      isAddPhoneAuthFailure = (error) => {
        const message = String(typeof error === 'string' ? error : error?.message || '');
        if (/\u624b\u673a\u53f7\u8f93\u5165\u6a21\u5f0f|phone\s+entry/i.test(message)) {
          return false;
        }
        return /https:\/\/auth\.openai\.com\/add-phone(?:[/?#]|$)|\badd-phone\b|\u6dfb\u52a0\u624b\u673a\u53f7|\u624b\u673a\u53f7\u7801|\u8fdb\u5165\u624b\u673a\u53f7\u9875\u9762|\u624b\u673a\u53f7\u9875|\u624b\u673a\u53f7\u9875\u9762|phone\s+number|telephone/i.test(message);
      },
      isStep6RecoverableResult,
      isStep6SuccessResult,
      openOAuthLoginTab,
      refreshOAuthUrlBeforeStep6,
      reuseOrCreateTab,
      sendToContentScriptResilient,
      setState,
      startOAuthFlowTimeoutWindow,
      STEP6_MAX_ATTEMPTS,
      throwIfStopped,
    } = deps;

    function isManagementSecretConfigError(error) {
      const message = String(typeof error === 'string' ? error : error?.message || '').trim();
      if (!message) {
        return false;
      }

      const mentionsSecret = /管理密钥|Admin Secret|X-Admin-Key|CPA Key/i.test(message);
      if (!mentionsSecret) {
        return false;
      }

      return /缺少|未配置|请输入|无效|错误|失败|401|认证失败|未授权|unauthorized|invalid/i.test(message);
    }

    function shouldUsePhoneOAuthLogin(state = {}) {
      if (Boolean(state.phoneOAuthEmailBindingCompleted)) {
        return false;
      }
      const signupIdentifierType = String(state.signupIdentifierType || '').trim().toLowerCase();
      const phoneNumber = String(
        state.phoneNumber
        || state.currentPhoneActivation?.phoneNumber
        || state.reusablePhoneActivation?.phoneNumber
        || ''
      ).trim();
      return signupIdentifierType === 'phone'
        || Boolean(state.phoneVerificationEnabled)
        || Boolean(phoneNumber);
    }

    function getExistingDuckEmailForPhoneOAuthLogin(state = {}) {
      const existingDuckEmail = String(state.duckEmail || state.email || '').trim().toLowerCase();
      return existingDuckEmail.endsWith('@duck.com') ? existingDuckEmail : '';
    }

    async function buildStep7LoginPayload(currentState) {
      const password = currentState.password || currentState.customPassword || '';
      if (!shouldUsePhoneOAuthLogin(currentState)) {
        const email = String(currentState.email || currentState.duckEmail || '').trim();
        if (!email) {
          throw new Error('缺少邮箱地址，请先完成步骤 3。');
        }
        return {
          payload: {
            email,
            password,
          },
          phoneOAuthLogin: false,
        };
      }

      const phoneActivation = currentState.currentPhoneActivation || currentState.reusablePhoneActivation || null;
      const phoneNumber = String(currentState.phoneNumber || phoneActivation?.phoneNumber || '').trim();
      if (!phoneNumber) {
        throw new Error('步骤 7：缺少注册手机号，请先完成步骤 2。');
      }
      if (!String(password || '').trim()) {
        throw new Error('步骤 7：缺少注册密码，请先完成步骤 3。');
      }

      const duckEmail = getExistingDuckEmailForPhoneOAuthLogin(currentState);
      return {
        payload: {
          phoneNumber,
          password,
          countryId: phoneActivation?.countryId || currentState.heroSmsCountryId || null,
          countryLabel: phoneActivation?.countryLabel || currentState.heroSmsCountryLabel || '',
          loginIdentifierType: 'phone',
          ...(duckEmail ? { email: duckEmail, duckEmail } : { deferDuckEmailGeneration: true }),
        },
        phoneOAuthLogin: true,
        duckEmail,
      };
    }

    async function openStep7OAuthUrl(oauthUrl) {
      if (typeof openOAuthLoginTab === 'function') {
        return openOAuthLoginTab(oauthUrl);
      }
      return reuseOrCreateTab('signup-page', oauthUrl);
    }

    async function executeStep7(state) {
      let attempt = 0;
      let lastError = null;
      let oauthUrl = '';
      let loginConfig = null;
      let openedOAuthUrl = false;

      while (attempt < STEP6_MAX_ATTEMPTS) {
        throwIfStopped();
        attempt += 1;
        try {
          const currentState = (attempt === 1 ? state : await getState()) || {};
          if (!shouldUsePhoneOAuthLogin(currentState) && !String(currentState.email || currentState.duckEmail || '').trim()) {
            throw new Error('缺少邮箱地址，请先完成步骤 3。');
          }
          if (!oauthUrl) {
            oauthUrl = await refreshOAuthUrlBeforeStep6(currentState);
          }
          loginConfig = await buildStep7LoginPayload(currentState);
          if (attempt === 1 && typeof startOAuthFlowTimeoutWindow === 'function') {
            await startOAuthFlowTimeoutWindow({ step: 7, oauthUrl });
          }
          const loginTimeoutMs = typeof getOAuthFlowStepTimeoutMs === 'function'
            ? await getOAuthFlowStepTimeoutMs(180000, {
              step: 7,
              actionLabel: 'OAuth 登录并进入验证码页',
              oauthUrl,
            })
            : 180000;

          if (attempt === 1) {
            if (loginConfig.phoneOAuthLogin) {
              if (loginConfig.duckEmail) {
                await addLog(`步骤 7：正在打开最新 OAuth 链接，并使用手机号 ${loginConfig.payload.phoneNumber} 登录 Codex，同时设置 Duck 邮箱 ${loginConfig.duckEmail}。`);
              } else {
                await addLog(`步骤 7：正在打开最新 OAuth 链接，并使用手机号 ${loginConfig.payload.phoneNumber} 和密码登录 Codex；进入邮箱设置页后再生成 Duck 邮箱。`);
              }
            } else {
              await addLog('步骤 7：正在打开最新 OAuth 链接并登录...');
            }
          } else {
            await addLog(`步骤 7：上一轮失败后，正在复用当前 OpenAI 登录页进行第 ${attempt} 次尝试（最多 ${STEP6_MAX_ATTEMPTS} 次），不再重新打开 CPA OAuth 页面。`, 'warn');
          }

          if (!openedOAuthUrl) {
            await openStep7OAuthUrl(oauthUrl);
            openedOAuthUrl = true;
          }

          const result = await sendToContentScriptResilient(
            'signup-page',
            {
              type: 'EXECUTE_STEP',
              step: 7,
              source: 'background',
              payload: loginConfig.payload,
            },
            {
              timeoutMs: loginTimeoutMs,
              responseTimeoutMs: loginTimeoutMs,
              retryDelayMs: 700,
              logMessage: '步骤 7：认证页正在切换，等待页面重新就绪后继续登录...',
            }
          );

          if (result?.error) {
            throw new Error(result.error);
          }

          if (isStep6SuccessResult(result)) {
            await completeStepFromBackground(7, {
              loginVerificationRequestedAt: result.loginVerificationRequestedAt || null,
              ...(loginConfig.phoneOAuthLogin && (result.duckEmail || result.email || loginConfig.duckEmail) ? {
                duckEmail: result.duckEmail || result.email || loginConfig.duckEmail,
                email: result.email || result.duckEmail || loginConfig.duckEmail,
              } : {}),
            });
            return;
          }

          if (isStep6RecoverableResult(result)) {
            const reasonMessage = result.message
              || `当前停留在${getLoginAuthStateLabel(result.state)}，准备重新执行步骤 7。`;
            throw new Error(reasonMessage);
          }

          throw new Error('步骤 7：认证页未返回可识别的登录结果。');
        } catch (err) {
          throwIfStopped(err);
          if (isAddPhoneAuthFailure(err)) {
            throw err;
          }
          if (isManagementSecretConfigError(err)) {
            await addLog(
              `步骤 7：检测到来源后台管理密钥缺失或错误，不再重试，当前流程停止。原因：${getErrorMessage(err)}`,
              'error'
            );
            throw err;
          }
          lastError = err;
          if (attempt >= STEP6_MAX_ATTEMPTS) {
            break;
          }

          await addLog(`步骤 7：第 ${attempt} 次尝试失败，原因：${getErrorMessage(err)}；准备重试...`, 'warn');
        }
      }

      throw new Error(`步骤 7：判断失败后已重试 ${STEP6_MAX_ATTEMPTS - 1} 次，仍未成功。最后原因：${getErrorMessage(lastError)}`);
    }

    return { executeStep7 };
  }

  return { createStep7Executor };
});
