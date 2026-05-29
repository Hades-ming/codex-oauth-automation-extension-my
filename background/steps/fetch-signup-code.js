(function attachBackgroundStep4(root, factory) {
  root.MultiPageBackgroundStep4 = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createBackgroundStep4Module() {
  const MAIL_2925_FILTER_LOOKBACK_MS = 10 * 60 * 1000;
  const SIGNUP_PHONE_CODE_TIMEOUT_MS = 5 * 60 * 1000;
  const SIGNUP_PHONE_CODE_POLL_INTERVAL_MS = 5000;
  const SIGNUP_PHONE_PAGE_STATE_POLL_INTERVAL_MS = 5000;
  const SIGNUP_PHONE_RESEND_TRIGGER_WAIT_MS = 60 * 1000;
  const SIGNUP_PHONE_RESEND_COMMAND_TIMEOUT_MS = 50 * 1000;
  const SIGNUP_PHONE_MAX_NUMBER_ATTEMPTS = 3;
  const PHONE_CODE_TIMEOUT_ERROR_PREFIX = 'PHONE_CODE_TIMEOUT::';
  const SIGNUP_PHONE_REPLACEMENT_ERROR_PREFIX = 'SIGNUP_PHONE_REPLACE_NUMBER::';
  const AUTO_RUN_RESTART_STEP1_ERROR_PREFIX = 'AUTO_RUN_RESTART_STEP1::';
  const SIGNUP_PHONE_BLOCKED_TEXT_PATTERN = /(?:无法|不能|未能).{0,20}(?:电话号码|号码).{0,20}(?:文本消息|短信)|(?:unable(?:\s+to)?|cannot|can't|could\s+not|failed\s+to)\s+send\s+(?:a\s+)?text\s+message\s+to\s+(?:this\s+)?phone\s+number/i;

  function createStep4Executor(deps = {}) {
    const {
      addLog,
      chrome,
      completeStepFromBackground,
      confirmCustomVerificationStepBypass,
      ensureSignupEntryPageReady,
      ensureSignupPasswordPageReadyInTab,
      finalizeSignupPasswordSubmitInTab,
      ensureMail2925MailboxSession,
      ensureIcloudMailSession,
      getMailConfig,
      getState,
      getTabId,
      HOTMAIL_PROVIDER,
      isTabAlive,
      LUCKMAIL_PROVIDER,
      CLOUDFLARE_TEMP_EMAIL_PROVIDER,
      phoneVerificationHelpers,
      resolveVerificationStep,
      reuseOrCreateTab,
      sendToContentScriptResilient,
      setState,
      shouldUseCustomRegistrationEmail,
      STANDARD_MAIL_VERIFICATION_RESEND_INTERVAL_MS,
      throwIfStopped,
    } = deps;

    function isPhoneCodeTimeoutError(error) {
      return String(error?.message || error || '').startsWith(PHONE_CODE_TIMEOUT_ERROR_PREFIX);
    }

    function getSignupPhoneReplacementText(value) {
      const candidates = [
        value?.errorText,
        value?.blockedText,
      ];

      for (const candidate of candidates) {
        const normalizedText = String(candidate || '').replace(/\s+/g, ' ').trim();
        if (normalizedText && SIGNUP_PHONE_BLOCKED_TEXT_PATTERN.test(normalizedText)) {
          return normalizedText;
        }
      }

      const messageText = String(value?.message || '').replace(/\s+/g, ' ').trim();
      if (!messageText) {
        return '';
      }
      const matchedText = messageText.match(SIGNUP_PHONE_BLOCKED_TEXT_PATTERN);
      return String(matchedText?.[0] || '').trim();
    }

    function isSignupPhoneReplacementResult(result) {
      return Boolean(result?.replacePhoneNumber) || Boolean(getSignupPhoneReplacementText(result));
    }

    function normalizeSignupPhoneReplacementResult(result = {}) {
      return {
        ...result,
        replacePhoneNumber: true,
        errorText: getSignupPhoneReplacementText(result) || '无法向此电话号码发送文本消息',
      };
    }

    function buildSignupPhoneReplacementError(result = {}) {
      const normalizedResult = normalizeSignupPhoneReplacementResult(result);
      const error = new Error(`${SIGNUP_PHONE_REPLACEMENT_ERROR_PREFIX}${normalizedResult.errorText}`);
      error.replacePhoneNumberResult = normalizedResult;
      return error;
    }

    function buildRestartFromStep1Error(message) {
      return new Error(`${AUTO_RUN_RESTART_STEP1_ERROR_PREFIX}步骤 4：${String(message || '').trim()}`);
    }

    function getSignupPhoneReplacementResultFromError(error) {
      return isSignupPhoneReplacementResult(error?.replacePhoneNumberResult)
        ? normalizeSignupPhoneReplacementResult(error.replacePhoneNumberResult)
        : (getSignupPhoneReplacementText(error)
          ? normalizeSignupPhoneReplacementResult({ errorText: getSignupPhoneReplacementText(error) })
          : null);
    }

    function getExpectedMail2925MailboxEmail(state = {}) {
      if (Boolean(state?.mail2925UseAccountPool)) {
        const currentAccountId = String(state?.currentMail2925AccountId || '').trim();
        const accounts = Array.isArray(state?.mail2925Accounts) ? state.mail2925Accounts : [];
        const currentAccount = accounts.find((account) => String(account?.id || '') === currentAccountId) || null;
        const accountEmail = String(currentAccount?.email || '').trim().toLowerCase();
        if (accountEmail) {
          return accountEmail;
        }
      }

      return String(state?.mail2925BaseEmail || '').trim().toLowerCase();
    }

    function shouldForceRegularMailWindow(mail = {}) {
      const provider = String(mail?.provider || '').trim().toLowerCase();
      const source = String(mail?.source || '').trim().toLowerCase();
      return provider === 'qq' || source === 'qq-mail' || source === 'mail-qq';
    }

    async function focusOrOpenMailTab(mail) {
      const alive = await isTabAlive(mail.source);
      if (alive) {
        if (mail.navigateOnReuse) {
          await reuseOrCreateTab(mail.source, mail.url, {
            inject: mail.inject,
            injectSource: mail.injectSource,
            forceRegularWindow: shouldForceRegularMailWindow(mail),
          });
          return;
        }

        const tabId = await getTabId(mail.source);
        await chrome.tabs.update(tabId, { active: true });
        return;
      }

      await reuseOrCreateTab(mail.source, mail.url, {
        inject: mail.inject,
        injectSource: mail.injectSource,
        forceRegularWindow: shouldForceRegularMailWindow(mail),
      });
    }

    async function executeStep4(state) {
      if (String(state.signupIdentifierType || '').trim().toLowerCase() === 'phone') {
        return executeStep4PhoneVerification(state);
      }

      const mail = getMailConfig(state);
      if (mail.error) throw new Error(mail.error);

      const stepStartedAt = Date.now();
      const verificationFilterAfterTimestamp = mail.provider === '2925'
        ? Math.max(0, stepStartedAt - MAIL_2925_FILTER_LOOKBACK_MS)
        : stepStartedAt;
      const verificationSessionKey = `4:${stepStartedAt}`;
      const signupTabId = await getTabId('signup-page');

      if (!signupTabId) {
        throw new Error('认证页面标签页已关闭，无法继续步骤 4。请先执行步骤 1 或步骤 2，重新打开认证页后再试。');
      }

      await chrome.tabs.update(signupTabId, { active: true });
      throwIfStopped();
      await addLog('步骤 4：正在确认注册验证码页面是否就绪，必要时自动恢复密码页超时报错...');

      const prepareResult = await sendToContentScriptResilient(
        'signup-page',
        {
          type: 'PREPARE_SIGNUP_VERIFICATION',
          step: 4,
          source: 'background',
          payload: {
            password: state.password || state.customPassword || '',
            prepareSource: 'step4_execute',
            prepareLogLabel: '步骤 4 执行',
          },
        },
        {
          timeoutMs: 30000,
          retryDelayMs: 700,
          logMessage: '步骤 4：认证页正在切换，等待页面重新就绪后继续检测...',
        }
      );

      if (prepareResult && prepareResult.error) {
        throw new Error(prepareResult.error);
      }
      if (prepareResult?.alreadyVerified) {
        await completeStepFromBackground(4, prepareResult?.skipProfileStep ? { skipProfileStep: true } : {});
        return;
      }

      if (shouldUseCustomRegistrationEmail(state)) {
        await confirmCustomVerificationStepBypass(4);
        return;
      }

      if (mail.source === 'icloud-mail' && typeof ensureIcloudMailSession === 'function') {
        await addLog('步骤 4：正在确认 iCloud 邮箱登录态...', 'info');
        await ensureIcloudMailSession({
          state,
          step: 4,
          actionLabel: '步骤 4：确认 iCloud 邮箱登录态',
        });
      }

      throwIfStopped();
      if (
        mail.provider === HOTMAIL_PROVIDER
        || mail.provider === LUCKMAIL_PROVIDER
        || mail.provider === CLOUDFLARE_TEMP_EMAIL_PROVIDER
      ) {
        await addLog(`步骤 4：正在通过 ${mail.label} 轮询验证码...`);
      } else if (mail.provider === '2925') {
        await addLog(`步骤 4：正在打开${mail.label}...`);
        if (typeof ensureMail2925MailboxSession === 'function') {
          await ensureMail2925MailboxSession({
            accountId: state.currentMail2925AccountId || null,
            forceRelogin: false,
            allowLoginWhenOnLoginPage: Boolean(state?.mail2925UseAccountPool),
            expectedMailboxEmail: getExpectedMail2925MailboxEmail(state),
            actionLabel: '步骤 4：确认 2925 邮箱登录态',
          });
        } else {
          await focusOrOpenMailTab(mail);
        }
        await addLog(`步骤 4：将直接使用当前已登录的 ${mail.label} 轮询验证码。`, 'info');
      } else {
        await addLog(`步骤 4：正在打开${mail.label}...`);
        await focusOrOpenMailTab(mail);
      }

      const shouldRequestFreshCodeFirst = ![
        HOTMAIL_PROVIDER,
        CLOUDFLARE_TEMP_EMAIL_PROVIDER,
      ].includes(mail.provider);

      await resolveVerificationStep(4, state, mail, {
        filterAfterTimestamp: verificationFilterAfterTimestamp,
        sessionKey: verificationSessionKey,
        disableTimeBudgetCap: mail.provider === '2925',
        requestFreshCodeFirst: shouldRequestFreshCodeFirst,
        resendIntervalMs: (mail.provider === HOTMAIL_PROVIDER || mail.provider === '2925')
          ? 0
          : STANDARD_MAIL_VERIFICATION_RESEND_INTERVAL_MS,
      });
    }

    async function submitReplacementSignupPhone(state, activation) {
      if (typeof ensureSignupEntryPageReady !== 'function' || typeof ensureSignupPasswordPageReadyInTab !== 'function') {
        throw new Error('步骤 4：当前版本缺少重新打开注册入口的能力，无法自动切换手机号。');
      }

      const password = String(state.password || state.customPassword || '').trim();
      if (!password) {
        throw new Error('步骤 4：切换手机号需要复用步骤 3 的密码，但当前状态中没有可用密码。');
      }

      const entry = await ensureSignupEntryPageReady(4);
      const tabId = entry?.tabId || await getTabId('signup-page');
      if (!tabId) {
        throw new Error('步骤 4：重新打开注册入口后未找到认证页标签页。');
      }

      await chrome.tabs.update(tabId, { active: true });
      const submitResult = await sendToContentScriptResilient('signup-page', {
        type: 'SUBMIT_SIGNUP_PHONE',
        step: 4,
        source: 'background',
        payload: {
          phoneNumber: activation.phoneNumber,
          countryId: Number(state.heroSmsCountryId || activation.countryId || 0) || undefined,
          countryLabel: String(state.heroSmsCountryLabel || activation.countryLabel || '').trim(),
        },
      }, {
        timeoutMs: 45000,
        responseTimeoutMs: 45000,
        retryDelayMs: 700,
        logMessage: '步骤 4：换号后注册入口正在切换，等待页面恢复后继续输入手机号...',
      });

      if (submitResult?.error) {
        throw new Error(submitResult.error);
      }

      await ensureSignupPasswordPageReadyInTab(tabId, 4, {
        skipUrlWait: Boolean(submitResult?.alreadyOnPasswordPage),
      });

      const passwordResult = await sendToContentScriptResilient('signup-page', {
        type: 'EXECUTE_STEP',
        step: 3,
        source: 'background',
        payload: {
          email: '',
          phoneNumber: activation.phoneNumber,
          signupIdentifierType: 'phone',
          password,
        },
      }, {
        timeoutMs: 45000,
        responseTimeoutMs: 45000,
        retryDelayMs: 700,
        logMessage: '步骤 4：换号后的密码页正在切换，等待页面恢复后继续提交密码...',
      });

      if (passwordResult?.error) {
        throw new Error(passwordResult.error);
      }

      if (typeof finalizeSignupPasswordSubmitInTab === 'function') {
        await finalizeSignupPasswordSubmitInTab(tabId, password, 4);
      } else {
        const prepareResult = await sendToContentScriptResilient('signup-page', {
          type: 'PREPARE_SIGNUP_VERIFICATION',
          step: 4,
          source: 'background',
          payload: {
            password,
            prepareSource: 'step4_phone_rotation',
            prepareLogLabel: '步骤 4 换号',
          },
        }, {
          timeoutMs: 45000,
          responseTimeoutMs: 45000,
          retryDelayMs: 700,
          logMessage: '步骤 4：换号后正在等待手机验证码页就绪...',
        });
        if (prepareResult?.error) {
          throw new Error(prepareResult.error);
        }
      }

      return tabId;
    }

    async function requestSignupPhoneResend(state, activation) {
      if (typeof phoneVerificationHelpers?.requestAdditionalPhoneSms === 'function') {
        try {
          await phoneVerificationHelpers.requestAdditionalPhoneSms(state, activation);
        } catch (error) {
          await addLog(`步骤 4：向 HeroSMS 请求补发短信失败，仍将继续点击“重新发送文本消息”：${error.message}`, 'warn');
        }
      }

      const resendResult = await sendToContentScriptResilient('signup-page', {
        type: 'RESEND_PHONE_VERIFICATION_CODE',
        step: 4,
        source: 'background',
        payload: {},
      }, {
        timeoutMs: SIGNUP_PHONE_RESEND_COMMAND_TIMEOUT_MS,
        responseTimeoutMs: SIGNUP_PHONE_RESEND_COMMAND_TIMEOUT_MS,
        retryDelayMs: 700,
        logMessage: '步骤 4：手机验证码页正在切换，等待页面重新就绪后继续点击“重新发送文本消息”...',
      });

      if (resendResult?.error) {
        throw new Error(resendResult.error);
      }

      if (isSignupPhoneReplacementResult(resendResult)) {
        await addLog(
          `步骤 4：手机号 ${activation.phoneNumber} 点击“重新发送文本消息”后出现“${resendResult.errorText || '无法向此电话号码发送文本消息'}”，当前号码疑似已被封禁，准备直接换号。`,
          'warn'
        );
        return resendResult;
      }

      await addLog(`步骤 4：已点击“重新发送文本消息”，继续等待手机号 ${activation.phoneNumber} 的注册验证码。`, 'warn');
      return resendResult || {};
    }

    async function readSignupPhoneVerificationState() {
      const pageState = await sendToContentScriptResilient('signup-page', {
        type: 'GET_PHONE_VERIFICATION_STATE',
        step: 4,
        source: 'background',
        payload: {},
      }, {
        timeoutMs: 10000,
        responseTimeoutMs: 10000,
        retryDelayMs: 700,
        logMessage: '步骤 4：手机验证码页正在切换，等待页面恢复后继续检查号码状态...',
      });

      if (pageState?.error) {
        throw new Error(pageState.error);
      }

      return pageState || {};
    }

    async function requestReplacementActivation(state, previousActivation, attemptNumber, options = {}) {
      if (typeof phoneVerificationHelpers?.requestPhoneActivation !== 'function') {
        throw new Error('步骤 4：无法从 HeroSMS 重新获取手机号。');
      }

      if (typeof phoneVerificationHelpers?.cancelPhoneActivation === 'function' && previousActivation) {
        await phoneVerificationHelpers.cancelPhoneActivation(state, previousActivation);
      }

      const latestState = typeof getState === 'function' ? await getState() : state;
      const requestedActivation = phoneVerificationHelpers.normalizeActivation(
        await phoneVerificationHelpers.requestPhoneActivation(latestState)
      );
      if (!requestedActivation) {
        throw new Error('步骤 4：HeroSMS 未返回新的手机号激活记录。');
      }
      const nextCountryId = Number(latestState.heroSmsCountryId || requestedActivation.countryId || 0) || undefined;
      const nextCountryLabel = String(latestState.heroSmsCountryLabel || requestedActivation.countryLabel || '').trim();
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
      const reasonText = String(options.reasonText || '').trim() || '等待 5 分钟仍未收到验证码';
      await addLog(`步骤 4：手机号 ${previousActivation?.phoneNumber || '未知号码'} ${reasonText}，已切换到新手机号 ${nextActivation.phoneNumber}。`, 'warn');
      await submitReplacementSignupPhone({
        ...latestState,
        signupIdentifierType: 'phone',
        phoneNumber: nextActivation.phoneNumber,
        currentPhoneActivation: nextActivation,
      }, nextActivation);

      return nextActivation;
    }

    async function executeStep4PhoneVerification(state) {
      if (!phoneVerificationHelpers?.normalizeActivation || !phoneVerificationHelpers?.pollPhoneActivationCode) {
        throw new Error('步骤 4：手机号注册验证码流程尚未接入 HeroSMS helper。');
      }
      if (typeof setState !== 'function') {
        throw new Error('步骤 4：手机号注册验证码流程缺少状态写入能力。');
      }

      const signupTabId = await getTabId('signup-page');
      if (!signupTabId) {
        throw new Error('认证页面标签页已关闭，无法继续步骤 4。请先执行步骤 1 或步骤 2，重新打开认证页后再试。');
      }

      let activation = phoneVerificationHelpers.normalizeActivation(state.currentPhoneActivation);
      if (!activation) {
        throw new Error('步骤 4：缺少 HeroSMS 激活记录，请先重新执行步骤 2 获取手机号。');
      }

      await chrome.tabs.update(signupTabId, { active: true });
      throwIfStopped();
      let currentState = state;
      let shouldCancelActivationOnFailure = true;

      try {
        for (let attempt = 1; attempt <= SIGNUP_PHONE_MAX_NUMBER_ATTEMPTS; attempt += 1) {
          await addLog(
            `步骤 4：正在通过 HeroSMS 轮询手机号 ${activation.phoneNumber} 的注册验证码，最长等待 5 分钟（号码 ${attempt}/${SIGNUP_PHONE_MAX_NUMBER_ATTEMPTS}）...`,
            'info'
          );

          let lastLoggedStatus = '';
          let lastLoggedPollCount = 0;
          let lastPageStateCheckAt = 0;
          let code = '';
          try {
            code = await phoneVerificationHelpers.pollPhoneActivationCode(currentState, activation, {
              actionLabel: '轮询手机注册验证码',
              timeoutMs: SIGNUP_PHONE_RESEND_TRIGGER_WAIT_MS,
              intervalMs: SIGNUP_PHONE_CODE_POLL_INTERVAL_MS,
              onStatus: async ({ elapsedMs, pollCount, statusText }) => {
                const shouldLog = (
                  pollCount === 1
                  || statusText !== lastLoggedStatus
                  || pollCount - lastLoggedPollCount >= 6
                );
                if (!shouldLog) {
                  return;
                }
                lastLoggedStatus = statusText;
                lastLoggedPollCount = pollCount;
                await addLog(
                  `步骤 4：HeroSMS 状态 ${activation.phoneNumber}: ${statusText}（已等待 ${Math.ceil(elapsedMs / 1000)} 秒）`,
                  'info'
                );
              },
              onPendingStatus: async ({ elapsedMs, pollCount }) => {
                if (pollCount !== 1 && elapsedMs - lastPageStateCheckAt < SIGNUP_PHONE_PAGE_STATE_POLL_INTERVAL_MS) {
                  return;
                }
                lastPageStateCheckAt = elapsedMs;
                const pageState = await readSignupPhoneVerificationState();
                if (isSignupPhoneReplacementResult(pageState)) {
                  throw buildSignupPhoneReplacementError(pageState);
                }
              },
            });
          } catch (error) {
            const immediateReplacementResult = getSignupPhoneReplacementResultFromError(error);
            let resendResult = immediateReplacementResult;
            if (!resendResult) {
              if (!isPhoneCodeTimeoutError(error)) {
                throw error;
              }
              resendResult = await requestSignupPhoneResend(currentState, activation);
            } else {
              await addLog(
                `步骤 4：手机号 ${activation.phoneNumber} 的验证码页已出现“${resendResult.errorText || '无法向此电话号码发送文本消息'}”，当前号码疑似已被封禁，准备直接换号。`,
                'warn'
              );
            }

            if (isSignupPhoneReplacementResult(resendResult)) {
              throw buildRestartFromStep1Error(
                `手机号 ${activation.phoneNumber} 点击“重新发送文本消息”后出现“${resendResult.errorText || '无法向此电话号码发送文本消息'}”，当前号码疑似已被封禁，需要回到步骤 1 重新开始。`
              );
            }

            try {
              code = await phoneVerificationHelpers.pollPhoneActivationCode(currentState, activation, {
                actionLabel: '轮询重发后的手机注册验证码',
                timeoutMs: Math.max(1000, SIGNUP_PHONE_CODE_TIMEOUT_MS - SIGNUP_PHONE_RESEND_TRIGGER_WAIT_MS),
                intervalMs: SIGNUP_PHONE_CODE_POLL_INTERVAL_MS,
                onStatus: async ({ elapsedMs, pollCount, statusText }) => {
                  const shouldLog = (
                    pollCount === 1
                    || statusText !== lastLoggedStatus
                    || pollCount - lastLoggedPollCount >= 6
                  );
                  if (!shouldLog) {
                    return;
                  }
                  lastLoggedStatus = statusText;
                  lastLoggedPollCount = pollCount;
                  await addLog(
                    `步骤 4：HeroSMS 状态 ${activation.phoneNumber}: ${statusText}（重发后已等待 ${Math.ceil(elapsedMs / 1000)} 秒）`,
                    'info'
                  );
                },
              });
            } catch (retryError) {
              if (!isPhoneCodeTimeoutError(retryError)) {
                throw retryError;
              }
              throw buildRestartFromStep1Error(
                `手机号 ${activation.phoneNumber} 在点击“重新发送文本消息”后等待 5 分钟仍未收到验证码，需要回到步骤 1 重新开始。`
              );
            }
          }

          const submitResult = await sendToContentScriptResilient('signup-page', {
            type: 'SUBMIT_PHONE_VERIFICATION_CODE',
            step: 4,
            source: 'background',
            payload: { code },
          }, {
            timeoutMs: 45000,
            responseTimeoutMs: 45000,
            retryDelayMs: 700,
            logMessage: '步骤 4：手机验证码页正在切换，等待页面重新就绪后继续填写...',
          });

          if (submitResult?.error) {
            throw new Error(submitResult.error);
          }
          if (submitResult?.invalidCode) {
            throw new Error(`步骤 4：手机验证码被拒绝：${submitResult.errorText || '未知错误'}`);
          }
          if (submitResult?.returnedToAddPhone || isSignupPhoneReplacementResult(submitResult)) {
            const reasonText = isSignupPhoneReplacementResult(submitResult)
              ? `提交或等待短信结果时出现“${submitResult.errorText || '无法向此电话号码发送文本消息'}”`
              : '提交手机验证码后回到手机号输入页';
            throw buildRestartFromStep1Error(
              `手机号 ${activation.phoneNumber} ${reasonText}，需要回到步骤 1 重新开始。`
            );
          }

          if (typeof phoneVerificationHelpers.completePhoneActivation === 'function') {
            await phoneVerificationHelpers.completePhoneActivation(currentState, activation);
          }
          shouldCancelActivationOnFailure = false;
          await setState({
            currentPhoneActivation: null,
            signupVerificationRequestedAt: null,
            lastSignupCode: code,
          });
          await completeStepFromBackground(4, {
            phoneNumber: activation.phoneNumber,
            phoneCode: code,
            skipProfileStep: Boolean(submitResult?.skipProfileStep || submitResult?.consentReady),
          });
          return;
        }
      } catch (error) {
        if (shouldCancelActivationOnFailure && typeof phoneVerificationHelpers.cancelPhoneActivation === 'function') {
          await phoneVerificationHelpers.cancelPhoneActivation(currentState, activation);
        }
        await setState({ currentPhoneActivation: null });
        throw error;
      }
    }

    return { executeStep4 };
  }

  return { createStep4Executor };
});
