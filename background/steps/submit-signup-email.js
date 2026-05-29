(function attachBackgroundStep2(root, factory) {
  root.MultiPageBackgroundStep2 = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createBackgroundStep2Module() {
  function createStep2Executor(deps = {}) {
    const {
      addLog,
      chrome,
      completeStepFromBackground,
      ensureContentScriptReadyOnTab,
      openSignupEntryTab,
      ensureSignupAuthEntryPageReady,
      ensureSignupEntryPageReady,
      ensureSignupPostEmailPageReadyInTab,
      ensureSignupPasswordPageReadyInTab,
      getTabId,
      isTabAlive,
      phoneVerificationHelpers,
      resolveSignupEmailForFlow,
      resetSignupEntryPageAfterPhoneRegistered,
      sendToContentScriptResilient,
      setState,
      SIGNUP_PAGE_INJECT_FILES,
      DEFAULT_HERO_SMS_BASE_URL = 'https://hero-sms.com/stubs/handler_api.php',
    } = deps;
    const STEP2_PHONE_MAX_ATTEMPTS = 3;
    const AUTO_RUN_RESTART_STEP1_ERROR_PREFIX = 'AUTO_RUN_RESTART_STEP1::';

    function getErrorMessage(error) {
      return String(typeof error === 'string' ? error : error?.message || '');
    }

    function isSignupEntryUnavailableErrorMessage(errorLike) {
      const message = getErrorMessage(errorLike);
      return /未找到可用的邮箱输入入口|当前页面没有可用的注册入口，也不在邮箱\/密码页/i.test(message);
    }

    function isSignupPhoneEntryUnavailableErrorMessage(errorLike) {
      const message = getErrorMessage(errorLike);
      return /未找到可用的手机号输入入口|当前页面没有可用的注册入口，也不在邮箱\/密码页/i.test(message);
    }

    function isRetryableStep2TransportErrorMessage(errorLike) {
      const message = getErrorMessage(errorLike);
      return /Content script on signup-page did not respond in \d+s|Receiving end does not exist|message channel closed|A listener indicated an asynchronous response|port closed before a response was received|did not respond in \d+s/i.test(message);
    }

    function isRetryablePhonePasswordLandingError(errorLike) {
      const message = getErrorMessage(errorLike);
      return /等待(?:邮箱提交后的)?页面跳转超时|当前页面不是密码页|未能识别当前页面/i.test(message);
    }

    function isExistingPhoneLoginPasswordUrl(rawUrl) {
      const url = String(rawUrl || '').trim();
      if (!url) {
        return false;
      }

      try {
        const parsed = new URL(url);
        const host = String(parsed.hostname || '').toLowerCase();
        if (!['auth.openai.com', 'auth0.openai.com', 'accounts.openai.com'].includes(host)) {
          return false;
        }
        return /\/log-in\/password(?:[/?#]|$)/i.test(String(parsed.pathname || ''));
      } catch {
        return /https:\/\/(?:auth|auth0|accounts)\.openai\.com\/log-in\/password(?:[/?#]|$)/i.test(url);
      }
    }

    function buildRestartFromStep1Error(step, message) {
      return new Error(`${AUTO_RUN_RESTART_STEP1_ERROR_PREFIX}步骤 ${step}：${String(message || '').trim()}`);
    }

    function isPrivateHeroSmsHost(hostname) {
      const host = String(hostname || '').trim().toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
        return true;
      }
      const parts = host.split('.').map((part) => Number(part));
      if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
        return false;
      }
      return parts[0] === 10
        || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
        || (parts[0] === 192 && parts[1] === 168);
    }

    function isOfficialHeroSmsHost(hostname) {
      const host = String(hostname || '').trim().toLowerCase();
      return host === 'hero-sms.com' || host.endsWith('.hero-sms.com');
    }

    function getHeroSmsBaseUrl(state = {}) {
      return String(state.heroSmsBaseUrl || DEFAULT_HERO_SMS_BASE_URL).trim() || DEFAULT_HERO_SMS_BASE_URL;
    }

    function ensureHeroSmsBaseUrl(state = {}) {
      const rawUrl = getHeroSmsBaseUrl(state);
      if (!rawUrl) {
        throw new Error('手机号注册流程需要配置 HeroSMS API 地址，例如 https://hero-sms.com/stubs/handler_api.php。');
      }

      let parsed;
      try {
        parsed = new URL(rawUrl);
      } catch {
        throw new Error('HeroSMS API 地址格式无效，请填写 https://hero-sms.com/stubs/handler_api.php 或本地 Mock 地址。');
      }

      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('HeroSMS API 地址只支持 HTTP 或 HTTPS。');
      }

      const privateHost = isPrivateHeroSmsHost(parsed.hostname);
      const officialHost = isOfficialHeroSmsHost(parsed.hostname);
      if (!privateHost && !officialHost) {
        throw new Error('手机号注册流程仅允许使用官方 HeroSMS API 地址或本地/内网 HeroSMS Mock 地址。');
      }

      if (officialHost && parsed.protocol !== 'https:') {
        throw new Error('官方 HeroSMS API 地址必须使用 HTTPS。');
      }

      return parsed;
    }

    function getHeroSmsProviderLabel(state = {}) {
      try {
        const parsed = new URL(getHeroSmsBaseUrl(state));
        return isPrivateHeroSmsHost(parsed.hostname) ? '本地 HeroSMS Mock' : 'HeroSMS API';
      } catch {
        return 'HeroSMS API';
      }
    }

    function isLikelyLoggedInChatgptHomeUrl(rawUrl) {
      const url = String(rawUrl || '').trim();
      if (!url) {
        return false;
      }

      try {
        const parsed = new URL(url);
        const host = String(parsed.hostname || '').toLowerCase();
        if (!['chatgpt.com', 'www.chatgpt.com'].includes(host)) {
          return false;
        }

        const path = String(parsed.pathname || '');
        if (/^\/(?:auth\/|create-account\/|email-verification|log-in|add-phone)(?:[/?#]|$)/i.test(path)) {
          return false;
        }

        return true;
      } catch {
        return false;
      }
    }

    async function shouldForceAuthEntryRetry(tabId) {
      if (!Number.isInteger(tabId) || typeof chrome?.tabs?.get !== 'function') {
        return false;
      }

      try {
        const tab = await chrome.tabs.get(tabId);
        return isLikelyLoggedInChatgptHomeUrl(tab?.url);
      } catch {
        return false;
      }
    }

    async function getTabUrl(tabId) {
      if (!Number.isInteger(tabId) || typeof chrome?.tabs?.get !== 'function') {
        return '';
      }

      try {
        const tab = await chrome.tabs.get(tabId);
        return String(tab?.url || '');
      } catch {
        return '';
      }
    }

    async function failStep2OnLoggedInSession(tabId, reasonMessage = '') {
      const currentUrl = await getTabUrl(tabId);
      if (!isLikelyLoggedInChatgptHomeUrl(currentUrl)) {
        return false;
      }

      const reasonText = getErrorMessage(reasonMessage);
      const reasonSuffix = reasonText ? `（触发原因：${reasonText}）` : '';
      const message = `步骤 2：检测到当前停留在已登录 ChatGPT 首页，已阻止自动跳过步骤 3/4/5。请先执行步骤 1 清理会话后重试。${reasonSuffix}`;
      await addLog(message, 'error');
      throw new Error(message);
    }

    async function submitSignupEmail(resolvedEmail, options = {}) {
      const {
        timeoutMs = 35000,
        retryDelayMs = 700,
        logMessage = '步骤 2：官网注册入口正在切换，等待页面恢复后继续输入邮箱...',
      } = options;

      try {
        return await sendToContentScriptResilient('signup-page', {
          type: 'EXECUTE_STEP',
          step: 2,
          source: 'background',
          payload: { email: resolvedEmail },
        }, {
          timeoutMs,
          retryDelayMs,
          logMessage,
        });
      } catch (error) {
        return { error: getErrorMessage(error) };
      }
    }

    async function submitSignupPhone(phoneNumber, options = {}) {
      const {
        countryId,
        countryLabel = '',
        timeoutMs = 35000,
        retryDelayMs = 700,
        logMessage = '步骤 2：官网注册入口正在切换，等待页面恢复后继续输入手机号...',
      } = options;

      try {
        return await sendToContentScriptResilient('signup-page', {
          type: 'SUBMIT_SIGNUP_PHONE',
          step: 2,
          source: 'background',
          payload: {
            phoneNumber,
            ...(countryId ? { countryId } : {}),
            ...(countryLabel ? { countryLabel } : {}),
          },
        }, {
          timeoutMs,
          retryDelayMs,
          logMessage,
        });
      } catch (error) {
        return { error: getErrorMessage(error) };
      }
    }

    async function getPhoneSignupLandingSnapshot(tabId) {
      const url = await getTabUrl(tabId);
      return {
        url,
        existingPhoneLoginPassword: isExistingPhoneLoginPasswordUrl(url),
      };
    }

    async function ensurePhoneSignupPasswordLanding(signupTabId, activation, initialSubmitResult = null) {
      const ensureLanding = async (submitResult) => {
        if (typeof ensureSignupPasswordPageReadyInTab === 'function') {
          return ensureSignupPasswordPageReadyInTab(signupTabId, 2, {
            skipUrlWait: Boolean(submitResult?.alreadyOnPasswordPage),
          });
        }
        return ensureSignupPostEmailPageReadyInTab(signupTabId, 2, {
          skipUrlWait: Boolean(submitResult?.alreadyOnPasswordPage),
        });
      };

      try {
        return await ensureLanding(initialSubmitResult);
      } catch (error) {
        const firstLandingSnapshot = await getPhoneSignupLandingSnapshot(signupTabId);
        if (firstLandingSnapshot.existingPhoneLoginPassword) {
          return {
            existingPhoneRegistered: true,
            state: 'existing_phone_registered',
            url: firstLandingSnapshot.url,
          };
        }

        if (!isRetryablePhonePasswordLandingError(error)) {
          throw error;
        }

        await addLog(`步骤 2：手机号 ${activation.phoneNumber} 已填写，但页面尚未进入密码页，正在补提一次...`, 'warn');
        const retryResult = await submitSignupPhone(activation.phoneNumber, {
          countryId: Number(activation.countryId || 0) || undefined,
          countryLabel: String(activation.countryLabel || '').trim(),
          timeoutMs: 45000,
          retryDelayMs: 700,
          logMessage: '步骤 2：手机号入口页仍在切换，正在重新提交手机号...',
        });
        if (retryResult?.error) {
          throw new Error(getErrorMessage(retryResult.error));
        }
        if (!retryResult?.alreadyOnPasswordPage) {
          await addLog(`步骤 2：已重新提交手机号 ${activation.phoneNumber}，再次等待密码页...`, 'info');
        }
        try {
          return await ensureLanding(retryResult);
        } catch (retryError) {
          const retryLandingSnapshot = await getPhoneSignupLandingSnapshot(signupTabId);
          if (retryLandingSnapshot.existingPhoneLoginPassword) {
            return {
              existingPhoneRegistered: true,
              state: 'existing_phone_registered',
              url: retryLandingSnapshot.url,
            };
          }
          throw retryError;
        }
      }
    }

    async function requestReplacementPhoneActivation(state, previousActivation, attemptNumber, landingUrl = '') {
      if (typeof phoneVerificationHelpers?.cancelPhoneActivation === 'function' && previousActivation) {
        await phoneVerificationHelpers.cancelPhoneActivation(state, previousActivation);
      }

      const requestedActivation = await phoneVerificationHelpers.requestPhoneActivation(state);
      const nextCountryId = Number(state.heroSmsCountryId || requestedActivation.countryId || 0) || undefined;
      const nextCountryLabel = String(state.heroSmsCountryLabel || requestedActivation.countryLabel || '').trim();
      const nextActivation = {
        ...requestedActivation,
        ...(nextCountryId ? { countryId: nextCountryId } : {}),
        ...(nextCountryLabel ? { countryLabel: nextCountryLabel } : {}),
      };

      await setState({
        signupIdentifierType: 'phone',
        phoneNumber: nextActivation.phoneNumber,
        currentPhoneActivation: nextActivation,
      });

      const urlSuffix = landingUrl ? `（提交后落地：${landingUrl}）` : '';
      await addLog(
        `步骤 2：手机号 ${previousActivation?.phoneNumber || '未知号码'} 已进入登录密码页，说明该号码已注册；已切换到新手机号 ${nextActivation.phoneNumber}，准备重试（${attemptNumber}/${STEP2_PHONE_MAX_ATTEMPTS}）。${urlSuffix}`,
        'warn'
      );

      return nextActivation;
    }

    async function reopenSignupEntryAfterRegisteredPhone(step = 2, landingUrl = '') {
      if (typeof resetSignupEntryPageAfterPhoneRegistered === 'function') {
        return resetSignupEntryPageAfterPhoneRegistered(step, landingUrl);
      }
      return ensureSignupEntryPageReady(step);
    }

    async function openPhoneSignupChatgptEntry(step = 2) {
      if (typeof openSignupEntryTab === 'function') {
        const tabId = await openSignupEntryTab(step);
        return { tabId };
      }
      return ensureSignupEntryPageReady(step);
    }

    async function executeStep2WithPhone(state) {
      if (!phoneVerificationHelpers?.requestPhoneActivation) {
        throw new Error('手机号注册流程尚未接入 HeroSMS helper。');
      }
      if (typeof setState !== 'function') {
        throw new Error('手机号注册流程缺少状态写入能力。');
      }

      ensureHeroSmsBaseUrl(state);

      let signupTabId = await getTabId('signup-page');
      if (!signupTabId || !(await isTabAlive('signup-page'))) {
        await addLog('步骤 2：未发现可用的注册页标签，正在重新打开 ChatGPT 官网...', 'warn');
        signupTabId = (await openPhoneSignupChatgptEntry(2)).tabId;
      } else {
        await chrome.tabs.update(signupTabId, { active: true });
        await ensureContentScriptReadyOnTab('signup-page', signupTabId, {
          inject: SIGNUP_PAGE_INJECT_FILES,
          injectSource: 'signup-page',
          timeoutMs: 45000,
          retryDelayMs: 900,
          logMessage: '步骤 2：注册入口页内容脚本未就绪，正在等待页面恢复...',
        });
      }

      const activation = await phoneVerificationHelpers.requestPhoneActivation(state);
      let activationWithCountry = {
        ...activation,
        ...(Number(state.heroSmsCountryId || activation.countryId || 0) ? {
          countryId: Number(state.heroSmsCountryId || activation.countryId || 0) || undefined,
        } : {}),
        ...(String(state.heroSmsCountryLabel || activation.countryLabel || '').trim() ? {
          countryLabel: String(state.heroSmsCountryLabel || activation.countryLabel || '').trim(),
        } : {}),
      };
      await setState({
        signupIdentifierType: 'phone',
        phoneNumber: activationWithCountry.phoneNumber,
        currentPhoneActivation: activationWithCountry,
      });
      await addLog(`步骤 2：已从 ${getHeroSmsProviderLabel(state)} 获取手机号 ${activationWithCountry.phoneNumber}。`, 'ok');

      for (let attempt = 1; attempt <= STEP2_PHONE_MAX_ATTEMPTS; attempt += 1) {
        let step2Result = await submitSignupPhone(activationWithCountry.phoneNumber, {
          countryId: Number(activationWithCountry.countryId || 0) || undefined,
          countryLabel: String(activationWithCountry.countryLabel || '').trim(),
        });
        if (step2Result?.error) {
          const errorMessage = getErrorMessage(step2Result.error);
          if (isSignupPhoneEntryUnavailableErrorMessage(errorMessage)) {
            await addLog('步骤 2：未找到手机号输入入口，正在重新打开 ChatGPT 官网后重试一次...', 'warn');
            signupTabId = (await openPhoneSignupChatgptEntry(2)).tabId;
            step2Result = await submitSignupPhone(activationWithCountry.phoneNumber, {
              countryId: Number(activationWithCountry.countryId || 0) || undefined,
              countryLabel: String(activationWithCountry.countryLabel || '').trim(),
              timeoutMs: 45000,
              retryDelayMs: 700,
              logMessage: '步骤 2：ChatGPT 官网已重新打开，正在重新提交手机号...',
            });

            if (step2Result?.error) {
              const retryErrorMessage = getErrorMessage(step2Result.error);
              if (isSignupPhoneEntryUnavailableErrorMessage(retryErrorMessage)) {
                await addLog('步骤 2：ChatGPT 官网仍未出现手机号输入入口，正在执行一次注册入口恢复；如果官网入口不可用，将自动切换到认证入口后再重试一次...', 'warn');
                if (typeof ensureSignupEntryPageReady === 'function') {
                  signupTabId = (await ensureSignupEntryPageReady(2)).tabId;
                } else {
                  signupTabId = (await openPhoneSignupChatgptEntry(2)).tabId;
                }
                step2Result = await submitSignupPhone(activationWithCountry.phoneNumber, {
                  countryId: Number(activationWithCountry.countryId || 0) || undefined,
                  countryLabel: String(activationWithCountry.countryLabel || '').trim(),
                  timeoutMs: 45000,
                  retryDelayMs: 700,
                  logMessage: '步骤 2：注册入口恢复后正在重新提交手机号...',
                });
              }
            }
          } else if (isRetryableStep2TransportErrorMessage(errorMessage)) {
            await addLog('步骤 2：手机号入口页通信超时，正在重新打开 ChatGPT 官网并重试提交手机号...', 'warn');
            signupTabId = (await openPhoneSignupChatgptEntry(2)).tabId;
            step2Result = await submitSignupPhone(activationWithCountry.phoneNumber, {
              countryId: Number(activationWithCountry.countryId || 0) || undefined,
              countryLabel: String(activationWithCountry.countryLabel || '').trim(),
              timeoutMs: 45000,
              retryDelayMs: 700,
              logMessage: '步骤 2：ChatGPT 官网已重新打开，正在重新提交手机号...',
            });
          }
        }
        if (step2Result?.error) {
          throw new Error(getErrorMessage(step2Result.error));
        }

        if (!step2Result?.alreadyOnPasswordPage) {
          await addLog(`步骤 2：手机号 ${activationWithCountry.phoneNumber} 已提交，正在等待密码页...`);
        }

        const landingResult = await ensurePhoneSignupPasswordLanding(
          signupTabId,
          activationWithCountry,
          step2Result
        );

        if (landingResult?.existingPhoneRegistered) {
          if (typeof phoneVerificationHelpers?.cancelPhoneActivation === 'function') {
            await phoneVerificationHelpers.cancelPhoneActivation(state, activationWithCountry);
          }
          await setState({
            phoneNumber: null,
            currentPhoneActivation: null,
          });
          const urlSuffix = landingResult?.url ? ` URL: ${landingResult.url}` : '';
          const restartMessage = `手机号 ${activationWithCountry.phoneNumber} 已进入登录密码页，说明该号码已注册，需要回到步骤 1 重新开始。${urlSuffix}`;
          await addLog(`步骤 2：${restartMessage}`, 'warn');
          throw buildRestartFromStep1Error(2, restartMessage);
        }

        await completeStepFromBackground(2, {
          signupIdentifierType: 'phone',
          phoneNumber: activationWithCountry.phoneNumber,
          phoneActivation: activationWithCountry,
          nextSignupState: landingResult?.state || 'password_page',
          nextSignupUrl: landingResult?.url || step2Result?.url || '',
          skippedPasswordStep: false,
        });
        return;
      }
    }

    async function executeStep2(state) {
      if (phoneVerificationHelpers?.requestPhoneActivation) {
        return executeStep2WithPhone(state);
      }

      const resolvedEmail = await resolveSignupEmailForFlow(state);

      let signupTabId = await getTabId('signup-page');
      if (!signupTabId || !(await isTabAlive('signup-page'))) {
        await addLog('步骤 2：未发现可用的注册页标签，正在重新打开 ChatGPT 官网...', 'warn');
        signupTabId = (await ensureSignupEntryPageReady(2)).tabId;
      } else {
        await chrome.tabs.update(signupTabId, { active: true });
        await ensureContentScriptReadyOnTab('signup-page', signupTabId, {
          inject: SIGNUP_PAGE_INJECT_FILES,
          injectSource: 'signup-page',
          timeoutMs: 45000,
          retryDelayMs: 900,
          logMessage: '步骤 2：注册入口页内容脚本未就绪，正在等待页面恢复...',
        });
      }

      if (await shouldForceAuthEntryRetry(signupTabId)) {
        await addLog('步骤 2：检测到当前位于已登录 ChatGPT 首页，先切换认证入口页再提交邮箱。', 'warn');
        try {
          signupTabId = (await ensureSignupAuthEntryPageReady(2)).tabId;
        } catch (entryError) {
          const entryErrorMessage = getErrorMessage(entryError);
          if (await failStep2OnLoggedInSession(signupTabId, entryErrorMessage)) {
            return;
          }
          await addLog('步骤 2：切换认证入口失败，正在重新打开官网入口并重试提交邮箱...', 'warn');
          signupTabId = (await ensureSignupEntryPageReady(2)).tabId;
        }
      }

      let step2Result = await submitSignupEmail(resolvedEmail, {
        timeoutMs: 35000,
        retryDelayMs: 700,
        logMessage: '步骤 2：官网注册入口正在切换，等待页面恢复后继续输入邮箱...',
      });

      if (step2Result?.error) {
        const errorMessage = getErrorMessage(step2Result.error);
        if (isSignupEntryUnavailableErrorMessage(errorMessage)) {
          await addLog('步骤 2：未找到邮箱输入入口，正在切换认证入口页后重试一次...', 'warn');
          signupTabId = (await ensureSignupAuthEntryPageReady(2)).tabId;
          step2Result = await submitSignupEmail(resolvedEmail, {
            timeoutMs: 35000,
            retryDelayMs: 700,
            logMessage: '步骤 2：认证入口页已打开，正在重新提交邮箱...',
          });

          if (step2Result?.error) {
            const retryErrorMessage = getErrorMessage(step2Result.error);
            if (isSignupEntryUnavailableErrorMessage(retryErrorMessage)) {
              if (await failStep2OnLoggedInSession(signupTabId, retryErrorMessage)) {
                return;
              }
              await addLog('步骤 2：认证入口仍不可用，正在重新进入官网注册入口再重试一次...', 'warn');
              signupTabId = (await ensureSignupEntryPageReady(2)).tabId;
              step2Result = await submitSignupEmail(resolvedEmail, {
                timeoutMs: 35000,
                retryDelayMs: 700,
                logMessage: '步骤 2：重试官网注册入口后正在重新提交邮箱...',
              });
            }
          }
        } else if (isRetryableStep2TransportErrorMessage(errorMessage)) {
          await addLog('步骤 2：注册入口页通信超时，正在切换认证入口页并重试提交邮箱...', 'warn');
          signupTabId = (await ensureSignupAuthEntryPageReady(2)).tabId;
          step2Result = await submitSignupEmail(resolvedEmail, {
            timeoutMs: 45000,
            retryDelayMs: 700,
            logMessage: '步骤 2：认证入口页已打开，正在重新提交邮箱...',
          });
        }
      }

      if (step2Result?.error) {
        const finalErrorMessage = getErrorMessage(step2Result.error);
        if (
          (isSignupEntryUnavailableErrorMessage(finalErrorMessage)
            || isRetryableStep2TransportErrorMessage(finalErrorMessage))
          && await failStep2OnLoggedInSession(signupTabId, finalErrorMessage)
        ) {
          return;
        }
        throw new Error(finalErrorMessage);
      }

      if (!step2Result?.alreadyOnPasswordPage) {
        await addLog(`步骤 2：邮箱 ${resolvedEmail} 已提交，正在等待页面加载并确认下一步入口...`);
      }

      const landingResult = await ensureSignupPostEmailPageReadyInTab(signupTabId, 2, {
        skipUrlWait: Boolean(step2Result?.alreadyOnPasswordPage),
      });

      await completeStepFromBackground(2, {
        email: resolvedEmail,
        nextSignupState: landingResult?.state || 'password_page',
        nextSignupUrl: landingResult?.url || step2Result?.url || '',
        skippedPasswordStep: landingResult?.state === 'verification_page',
      });
    }

    return { executeStep2 };
  }

  return { createStep2Executor };
});
