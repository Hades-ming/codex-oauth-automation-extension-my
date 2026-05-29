const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const step2Source = fs.readFileSync('background/steps/submit-signup-email.js', 'utf8');
const step2Api = new Function('self', `${step2Source}; return self.MultiPageBackgroundStep2;`)({});

const step4Source = fs.readFileSync('background/steps/fetch-signup-code.js', 'utf8');
const step4Api = new Function('self', `${step4Source}; return self.MultiPageBackgroundStep4;`)({});

test('step 2 phone signup requests HeroSMS number and submits phone entry', async () => {
  const stateUpdates = [];
  const completedPayloads = [];
  const contentMessages = [];
  const activation = {
    activationId: 'act-1',
    phoneNumber: '66950000001',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 52,
    successfulUses: 0,
    maxUses: 3,
  };
  const activationWithCountry = {
    ...activation,
    countryLabel: 'Thailand',
  };

  const executor = step2Api.createStep2Executor({
    addLog: async () => {},
    chrome: { tabs: { update: async () => {} } },
    completeStepFromBackground: async (step, payload) => {
      completedPayloads.push({ step, payload });
    },
    ensureContentScriptReadyOnTab: async () => {},
    ensureSignupEntryPageReady: async () => ({ tabId: 21 }),
    ensureSignupPasswordPageReadyInTab: async () => ({
      state: 'password_page',
      url: 'https://auth.openai.com/create-account/password',
    }),
    getTabId: async () => 21,
    isTabAlive: async () => true,
    phoneVerificationHelpers: {
      requestPhoneActivation: async () => activation,
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push(message);
      return { submitted: true };
    },
    setState: async (updates) => {
      stateUpdates.push(updates);
    },
    SIGNUP_PAGE_INJECT_FILES: [],
  });

  await executor.executeStep2({
    heroSmsBaseUrl: 'http://127.0.0.1:17373/stubs/handler_api.php',
    heroSmsApiKey: 'demo-key',
    heroSmsCountryId: 52,
    heroSmsCountryLabel: 'Thailand',
  });

  assert.deepStrictEqual(stateUpdates, [{
    signupIdentifierType: 'phone',
    phoneNumber: '66950000001',
    currentPhoneActivation: activationWithCountry,
  }]);
  assert.equal(contentMessages[0].type, 'SUBMIT_SIGNUP_PHONE');
  assert.deepStrictEqual(contentMessages[0].payload, {
    phoneNumber: '66950000001',
    countryId: 52,
    countryLabel: 'Thailand',
  });
  assert.deepStrictEqual(completedPayloads, [{
    step: 2,
    payload: {
      signupIdentifierType: 'phone',
      phoneNumber: '66950000001',
      phoneActivation: activationWithCountry,
      nextSignupState: 'password_page',
      nextSignupUrl: 'https://auth.openai.com/create-account/password',
      skippedPasswordStep: false,
    },
  }]);
});

test('step 2 phone signup accepts the official HeroSMS API base url', async () => {
  const stateUpdates = [];
  const completedPayloads = [];
  const contentMessages = [];
  const activation = {
    activationId: 'act-official',
    phoneNumber: '66950000004',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 52,
    successfulUses: 0,
    maxUses: 3,
  };
  const activationWithCountry = {
    ...activation,
    countryLabel: 'Thailand',
  };

  const executor = step2Api.createStep2Executor({
    addLog: async () => {},
    chrome: { tabs: { update: async () => {} } },
    completeStepFromBackground: async (step, payload) => {
      completedPayloads.push({ step, payload });
    },
    ensureContentScriptReadyOnTab: async () => {},
    ensureSignupEntryPageReady: async () => ({ tabId: 21 }),
    ensureSignupPasswordPageReadyInTab: async () => ({
      state: 'password_page',
      url: 'https://auth.openai.com/create-account/password',
    }),
    getTabId: async () => 21,
    isTabAlive: async () => true,
    phoneVerificationHelpers: {
      requestPhoneActivation: async () => activation,
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push(message);
      return { submitted: true };
    },
    setState: async (updates) => {
      stateUpdates.push(updates);
    },
    SIGNUP_PAGE_INJECT_FILES: [],
  });

  await executor.executeStep2({
    heroSmsBaseUrl: 'https://hero-sms.com/stubs/handler_api.php',
    heroSmsApiKey: 'demo-key',
    heroSmsCountryId: 52,
    heroSmsCountryLabel: 'Thailand',
  });

  assert.deepStrictEqual(stateUpdates, [{
    signupIdentifierType: 'phone',
    phoneNumber: '66950000004',
    currentPhoneActivation: activationWithCountry,
  }]);
  assert.equal(contentMessages[0].type, 'SUBMIT_SIGNUP_PHONE');
  assert.deepStrictEqual(completedPayloads[0].payload.phoneActivation, activationWithCountry);
});

test('step 2 phone signup retries on chatgpt entry when the homepage temporarily has no phone input entry', async () => {
  const stateUpdates = [];
  const completedPayloads = [];
  const contentMessages = [];
  const logs = [];
  let currentUrl = 'https://chatgpt.com/';
  let submitAttempt = 0;
  let openEntryCalls = 0;

  const activation = {
    activationId: 'act-fallback',
    phoneNumber: '66950000009',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 52,
    successfulUses: 0,
    maxUses: 3,
  };
  const activationWithCountry = {
    ...activation,
    countryLabel: 'Thailand',
  };

  const executor = step2Api.createStep2Executor({
    addLog: async (message, level = 'info') => {
      logs.push({ message, level });
    },
    chrome: {
      tabs: {
        update: async () => {},
        get: async () => ({ id: 21, url: currentUrl }),
      },
    },
    completeStepFromBackground: async (step, payload) => {
      completedPayloads.push({ step, payload });
    },
    ensureContentScriptReadyOnTab: async () => {},
    ensureSignupEntryPageReady: async () => {
      throw new Error('phone signup should retry on the chatgpt entry tab instead of auth fallback');
    },
    openSignupEntryTab: async () => {
      openEntryCalls += 1;
      currentUrl = 'https://chatgpt.com/';
      return 21;
    },
    ensureSignupPasswordPageReadyInTab: async () => ({
      state: 'password_page',
      url: 'https://auth.openai.com/create-account/password',
    }),
    getTabId: async () => null,
    isTabAlive: async () => false,
    phoneVerificationHelpers: {
      requestPhoneActivation: async () => activation,
    },
    sendToContentScriptResilient: async (_source, message) => {
      if (message.type === 'SUBMIT_SIGNUP_PHONE') {
        submitAttempt += 1;
      }
      contentMessages.push({ type: message.type, url: currentUrl, payload: message.payload });
      if (message.type === 'SUBMIT_SIGNUP_PHONE' && submitAttempt === 1) {
        return {
          error: '步骤 2：未找到可用的手机号输入入口。URL: https://chatgpt.com/',
        };
      }
      return { submitted: true };
    },
    setState: async (updates) => {
      stateUpdates.push(updates);
    },
    SIGNUP_PAGE_INJECT_FILES: [],
  });

  await executor.executeStep2({
    heroSmsBaseUrl: 'http://127.0.0.1:17373/stubs/handler_api.php',
    heroSmsApiKey: 'demo-key',
    heroSmsCountryId: 52,
    heroSmsCountryLabel: 'Thailand',
  });

  assert.deepStrictEqual(
    contentMessages.filter((item) => item.type === 'SUBMIT_SIGNUP_PHONE').map((item) => item.url),
    [
      'https://chatgpt.com/',
      'https://chatgpt.com/',
    ]
  );
  assert.equal(openEntryCalls >= 2, true);
  assert.equal(logs.some(({ message }) => /未找到手机号输入入口，正在重新打开 ChatGPT 官网后重试一次/.test(message)), true);
  assert.deepStrictEqual(stateUpdates, [{
    signupIdentifierType: 'phone',
    phoneNumber: '66950000009',
    currentPhoneActivation: activationWithCountry,
  }]);
  assert.deepStrictEqual(completedPayloads, [{
    step: 2,
    payload: {
      signupIdentifierType: 'phone',
      phoneNumber: '66950000009',
      phoneActivation: activationWithCountry,
      nextSignupState: 'password_page',
      nextSignupUrl: 'https://auth.openai.com/create-account/password',
      skippedPasswordStep: false,
    },
  }]);
});

test('step 2 phone signup does not proactively switch to auth entry just because the tab is on chatgpt root', async () => {
  const completedPayloads = [];
  let authFallbackCalls = 0;

  const executor = step2Api.createStep2Executor({
    addLog: async () => {
    },
    chrome: {
      tabs: {
        update: async () => {},
        get: async () => ({ id: 51, url: 'https://chatgpt.com/' }),
      },
    },
    completeStepFromBackground: async (step, payload) => {
      completedPayloads.push({ step, payload });
    },
    ensureContentScriptReadyOnTab: async () => {},
    ensureSignupAuthEntryPageReady: async () => {
      authFallbackCalls += 1;
      return { tabId: 99 };
    },
    ensureSignupEntryPageReady: async () => ({ tabId: 51 }),
    ensureSignupPasswordPageReadyInTab: async () => ({
      state: 'password_page',
      url: 'https://auth.openai.com/create-account/password',
    }),
    getTabId: async () => 51,
    isTabAlive: async () => true,
    openSignupEntryTab: async () => 51,
    phoneVerificationHelpers: {
      requestPhoneActivation: async () => ({
        phoneNumber: '66950000999',
        countryId: 52,
        countryLabel: 'Thailand',
      }),
    },
    sendToContentScriptResilient: async () => ({ submitted: true }),
    setState: async () => {},
    SIGNUP_PAGE_INJECT_FILES: [],
  });

  await executor.executeStep2({
    heroSmsBaseUrl: 'http://127.0.0.1:17373/stubs/handler_api.php',
    heroSmsApiKey: 'demo-key',
    heroSmsCountryId: 52,
    heroSmsCountryLabel: 'Thailand',
  });

  assert.equal(authFallbackCalls, 0);
  assert.equal(completedPayloads.length, 1);
});

test('step 2 phone signup escalates through signup entry recovery when chatgpt home keeps missing the phone entry', async () => {
  const completedPayloads = [];
  const contentMessages = [];
  const logs = [];
  let currentUrl = 'https://chatgpt.com/';
  let entryRecoveryCalls = 0;

  const executor = step2Api.createStep2Executor({
    addLog: async (message, level = 'info') => {
      logs.push({ message, level });
    },
    chrome: {
      tabs: {
        update: async () => {},
        get: async () => ({ id: 61, url: currentUrl }),
      },
    },
    completeStepFromBackground: async (step, payload) => {
      completedPayloads.push({ step, payload });
    },
    ensureContentScriptReadyOnTab: async () => {},
    ensureSignupEntryPageReady: async () => {
      entryRecoveryCalls += 1;
      currentUrl = 'https://auth.openai.com/create-account';
      return { tabId: 61 };
    },
    ensureSignupPasswordPageReadyInTab: async () => ({
      state: 'password_page',
      url: 'https://auth.openai.com/create-account/password',
    }),
    getTabId: async () => 61,
    isTabAlive: async () => true,
    openSignupEntryTab: async () => {
      currentUrl = 'https://chatgpt.com/';
      return 61;
    },
    phoneVerificationHelpers: {
      requestPhoneActivation: async () => ({
        phoneNumber: '66950000123',
        countryId: 52,
        countryLabel: 'Thailand',
      }),
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push({ type: message.type, url: currentUrl });
      if (message.type === 'SUBMIT_SIGNUP_PHONE' && /chatgpt\.com/i.test(currentUrl)) {
        return {
          error: '步骤 2：未找到可用的手机号输入入口。URL: https://chatgpt.com/',
        };
      }
      return { submitted: true };
    },
    setState: async () => {},
    SIGNUP_PAGE_INJECT_FILES: [],
  });

  await executor.executeStep2({
    heroSmsBaseUrl: 'http://127.0.0.1:17373/stubs/handler_api.php',
    heroSmsApiKey: 'demo-key',
    heroSmsCountryId: 52,
    heroSmsCountryLabel: 'Thailand',
  });

  assert.equal(entryRecoveryCalls, 1);
  assert.deepStrictEqual(
    contentMessages.filter((item) => item.type === 'SUBMIT_SIGNUP_PHONE').map((item) => item.url),
    [
      'https://chatgpt.com/',
      'https://chatgpt.com/',
      'https://auth.openai.com/create-account',
    ]
  );
  assert.equal(logs.some(({ message }) => /注册入口恢复/.test(message)), true);
  assert.deepStrictEqual(completedPayloads, [{
    step: 2,
    payload: {
      signupIdentifierType: 'phone',
      phoneNumber: '66950000123',
      phoneActivation: {
        phoneNumber: '66950000123',
        countryId: 52,
        countryLabel: 'Thailand',
      },
      nextSignupState: 'password_page',
      nextSignupUrl: 'https://auth.openai.com/create-account/password',
      skippedPasswordStep: false,
    },
  }]);
});

test('step 2 phone signup requests a full restart when the first number falls into /log-in/password', async () => {
  const stateUpdates = [];
  const completedPayloads = [];
  const contentMessages = [];
  const logs = [];
  const cancelledActivations = [];
  let activationIndex = 0;
  let landingAttempt = 0;
  let tabIdCounter = 40;
  let currentTabUrl = 'https://auth.openai.com/log-in/password';

  const activations = [
    {
      activationId: 'act-old',
      phoneNumber: '66950000011',
      provider: 'hero-sms',
      serviceCode: 'dr',
      countryId: 52,
      successfulUses: 0,
      maxUses: 3,
    },
    {
      activationId: 'act-new',
      phoneNumber: '66950000012',
      provider: 'hero-sms',
      serviceCode: 'dr',
      countryId: 52,
      successfulUses: 0,
      maxUses: 3,
    },
  ];

  const executor = step2Api.createStep2Executor({
    addLog: async (message, level = 'info') => {
      logs.push({ message, level });
    },
    chrome: {
      tabs: {
        update: async () => {},
        get: async () => ({ id: tabIdCounter, url: currentTabUrl }),
      },
    },
    completeStepFromBackground: async (step, payload) => {
      completedPayloads.push({ step, payload });
    },
    ensureContentScriptReadyOnTab: async () => {},
    ensureSignupEntryPageReady: async () => {
      tabIdCounter += 1;
      return { tabId: tabIdCounter };
    },
    ensureSignupPasswordPageReadyInTab: async () => {
      landingAttempt += 1;
      if (landingAttempt === 1) {
        throw new Error('等待邮箱提交后的页面跳转超时，请检查页面是否仍停留在邮箱输入页。');
      }
      currentTabUrl = 'https://auth.openai.com/create-account/password';
      return {
        state: 'password_page',
        url: currentTabUrl,
      };
    },
    getTabId: async () => 40,
    isTabAlive: async () => true,
    phoneVerificationHelpers: {
      requestPhoneActivation: async () => activations[activationIndex++],
      cancelPhoneActivation: async (_state, activation) => {
        cancelledActivations.push(activation.phoneNumber);
      },
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push(message);
      return { submitted: true };
    },
    setState: async (updates) => {
      stateUpdates.push(updates);
    },
    SIGNUP_PAGE_INJECT_FILES: [],
  });

  await assert.rejects(
    () => executor.executeStep2({
      heroSmsBaseUrl: 'http://127.0.0.1:17373/stubs/handler_api.php',
      heroSmsApiKey: 'demo-key',
      heroSmsCountryId: 52,
      heroSmsCountryLabel: 'Thailand',
    }),
    /AUTO_RUN_RESTART_STEP1::.*已进入登录密码页/
  );

  assert.deepStrictEqual(cancelledActivations, ['66950000011']);
  assert.deepStrictEqual(contentMessages.map((message) => message.payload.phoneNumber), ['66950000011']);
  assert.equal(logs.some(({ message }) => /已进入登录密码页，说明该号码已注册/.test(message)), true);
  assert.deepStrictEqual(stateUpdates, [
    {
      signupIdentifierType: 'phone',
      phoneNumber: '66950000011',
      currentPhoneActivation: {
        ...activations[0],
        countryLabel: 'Thailand',
      },
    },
    {
      phoneNumber: null,
      currentPhoneActivation: null,
    },
  ]);
  assert.deepStrictEqual(completedPayloads, []);
});

test('step 2 phone signup no longer performs an in-step entry reset after /log-in/password', async () => {
  const logs = [];
  const contentMessages = [];
  const resetCalls = [];
  let activationIndex = 0;
  let landingAttempt = 0;
  let currentTabUrl = 'https://auth.openai.com/log-in/password';

  const activations = [
    {
      activationId: 'act-old-reset',
      phoneNumber: '66950000111',
      provider: 'hero-sms',
      serviceCode: 'dr',
      countryId: 52,
      successfulUses: 0,
      maxUses: 3,
    },
    {
      activationId: 'act-new-reset',
      phoneNumber: '66950000112',
      provider: 'hero-sms',
      serviceCode: 'dr',
      countryId: 52,
      successfulUses: 0,
      maxUses: 3,
    },
  ];

  const executor = step2Api.createStep2Executor({
    addLog: async (message, level = 'info') => {
      logs.push({ message, level });
    },
    chrome: {
      tabs: {
        update: async () => {},
        get: async () => ({ id: 51, url: currentTabUrl }),
      },
    },
    completeStepFromBackground: async () => {},
    ensureContentScriptReadyOnTab: async () => {},
    ensureSignupEntryPageReady: async () => {
      throw new Error('reset helper should own the fresh entry reopen');
    },
    ensureSignupPasswordPageReadyInTab: async () => {
      landingAttempt += 1;
      if (landingAttempt === 1) {
        throw new Error('等待邮箱提交后的页面跳转超时，请检查页面是否仍停留在邮箱输入页。');
      }
      currentTabUrl = 'https://auth.openai.com/create-account/password';
      return {
        state: 'password_page',
        url: currentTabUrl,
      };
    },
    getTabId: async () => 51,
    isTabAlive: async () => true,
    phoneVerificationHelpers: {
      requestPhoneActivation: async () => activations[activationIndex++],
      cancelPhoneActivation: async () => {},
    },
    resetSignupEntryPageAfterPhoneRegistered: async (step, landingUrl) => {
      resetCalls.push({ step, landingUrl });
      return { tabId: 88 };
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push(message);
      return { submitted: true };
    },
    setState: async () => {},
    SIGNUP_PAGE_INJECT_FILES: [],
  });

  await assert.rejects(
    () => executor.executeStep2({
      heroSmsBaseUrl: 'http://127.0.0.1:17373/stubs/handler_api.php',
      heroSmsApiKey: 'demo-key',
      heroSmsCountryId: 52,
      heroSmsCountryLabel: 'Thailand',
    }),
    /AUTO_RUN_RESTART_STEP1::.*已进入登录密码页/
  );

  assert.deepStrictEqual(resetCalls, []);
  assert.deepStrictEqual(contentMessages.map((message) => message.payload.phoneNumber), ['66950000111']);
  assert.equal(logs.some(({ message }) => /说明该号码已注册/.test(message)), true);
});

test('step 2 phone signup rejects unknown public HeroSMS base url hosts', async () => {
  const executor = step2Api.createStep2Executor({
    addLog: async () => {},
    chrome: { tabs: { update: async () => {} } },
    ensureContentScriptReadyOnTab: async () => {},
    ensureSignupEntryPageReady: async () => ({ tabId: 21 }),
    getTabId: async () => 21,
    isTabAlive: async () => true,
    phoneVerificationHelpers: {
      requestPhoneActivation: async () => {
        throw new Error('should not request an unknown sms provider host');
      },
    },
    setState: async () => {},
    SIGNUP_PAGE_INJECT_FILES: [],
  });

  await assert.rejects(
    () => executor.executeStep2({
      heroSmsBaseUrl: 'https://sms.example.com/stubs/handler_api.php',
      heroSmsApiKey: 'demo-key',
    }),
    /仅允许使用官方 HeroSMS API 地址或本地\/内网 HeroSMS Mock 地址/
  );
});

test('step 4 phone signup polls HeroSMS code, submits it, and completes activation', async () => {
  const stateUpdates = [];
  const contentMessages = [];
  const completedPayloads = [];
  const activation = {
    activationId: 'act-2',
    phoneNumber: '66950000002',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 52,
    successfulUses: 0,
    maxUses: 3,
  };

  const executor = step4Api.createStep4Executor({
    addLog: async () => {},
    chrome: { tabs: { update: async () => {} } },
    completeStepFromBackground: async (step, payload) => {
      completedPayloads.push({ step, payload });
    },
    getTabId: async () => 31,
    phoneVerificationHelpers: {
      normalizeActivation: (record) => record,
      pollPhoneActivationCode: async () => '123456',
      completePhoneActivation: async () => 'ACCESS_ACTIVATION',
      cancelPhoneActivation: async () => {},
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push(message);
      return { success: true };
    },
    setState: async (updates) => {
      stateUpdates.push(updates);
    },
    throwIfStopped: () => {},
  });

  await executor.executeStep4({
    signupIdentifierType: 'phone',
    currentPhoneActivation: activation,
  });

  assert.equal(contentMessages[0].type, 'SUBMIT_PHONE_VERIFICATION_CODE');
  assert.deepStrictEqual(contentMessages[0].payload, { code: '123456' });
  assert.deepStrictEqual(stateUpdates, [{
    currentPhoneActivation: null,
    signupVerificationRequestedAt: null,
    lastSignupCode: '123456',
  }]);
  assert.deepStrictEqual(completedPayloads, [{
    step: 4,
    payload: {
      phoneNumber: '66950000002',
      phoneCode: '123456',
      skipProfileStep: false,
    },
  }]);
});

test('step 4 phone signup requests a full restart when resend text message reports the phone is blocked', async () => {
  const stateUpdates = [];
  const contentMessages = [];
  const completedPayloads = [];
  const logs = [];
  const cancelledActivations = [];
  const additionalSmsRequests = [];
  const completedActivations = [];
  const pollTimeouts = [];

  const firstActivation = {
    activationId: 'act-21',
    phoneNumber: '66950000021',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 52,
    successfulUses: 0,
    maxUses: 3,
  };
  const secondActivation = {
    activationId: 'act-22',
    phoneNumber: '66950000022',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 52,
    successfulUses: 0,
    maxUses: 3,
  };

  let currentState = {
    signupIdentifierType: 'phone',
    phoneNumber: firstActivation.phoneNumber,
    currentPhoneActivation: firstActivation,
    password: 'Secret123!',
    heroSmsCountryId: 52,
    heroSmsCountryLabel: 'Thailand',
  };
  let replacementRequested = false;

  const executor = step4Api.createStep4Executor({
    addLog: async (message, level = 'info') => {
      logs.push({ message, level });
    },
    chrome: { tabs: { update: async () => {} } },
    completeStepFromBackground: async (step, payload) => {
      completedPayloads.push({ step, payload });
    },
    ensureSignupEntryPageReady: async () => ({ tabId: 31 }),
    ensureSignupPasswordPageReadyInTab: async () => ({
      state: 'password_page',
      url: 'https://auth.openai.com/create-account/password',
    }),
    finalizeSignupPasswordSubmitInTab: async () => {},
    getState: async () => ({ ...currentState }),
    getTabId: async () => 31,
    phoneVerificationHelpers: {
      normalizeActivation: (record) => record || null,
      pollPhoneActivationCode: async (_state, activation, options = {}) => {
        pollTimeouts.push(options.timeoutMs);
        if (activation.phoneNumber === firstActivation.phoneNumber) {
          throw new Error('PHONE_CODE_TIMEOUT::Timed out waiting for the phone verification code.');
        }
        return '123456';
      },
      requestAdditionalPhoneSms: async (_state, activation) => {
        additionalSmsRequests.push(activation.phoneNumber);
      },
      requestPhoneActivation: async () => {
        replacementRequested = true;
        return secondActivation;
      },
      cancelPhoneActivation: async (_state, activation) => {
        cancelledActivations.push(activation.phoneNumber);
      },
      completePhoneActivation: async (_state, activation) => {
        completedActivations.push(activation.phoneNumber);
      },
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push(message);
      if (message.type === 'RESEND_PHONE_VERIFICATION_CODE') {
        return {
          replacePhoneNumber: true,
          errorText: '无法向此电话号码发送文本消息',
          url: 'https://auth.openai.com/phone-verification',
        };
      }
      if (message.type === 'SUBMIT_SIGNUP_PHONE') {
        return { submitted: true };
      }
      if (message.type === 'EXECUTE_STEP') {
        return { success: true };
      }
      if (message.type === 'SUBMIT_PHONE_VERIFICATION_CODE') {
        return { success: true };
      }
      throw new Error(`Unexpected content-script message: ${message.type}`);
    },
    setState: async (updates) => {
      stateUpdates.push(updates);
      currentState = { ...currentState, ...updates };
    },
    throwIfStopped: () => {},
  });

  await assert.rejects(
    () => executor.executeStep4({ ...currentState }),
    /AUTO_RUN_RESTART_STEP1::.*无法向此电话号码发送文本消息/
  );

  assert.equal(replacementRequested, false);
  assert.deepStrictEqual(additionalSmsRequests, ['66950000021']);
  assert.deepStrictEqual(cancelledActivations, ['66950000021']);
  assert.deepStrictEqual(completedActivations, []);
  assert.deepStrictEqual(pollTimeouts, [60000]);
  assert.deepStrictEqual(contentMessages.map((message) => message.type), ['RESEND_PHONE_VERIFICATION_CODE']);
  assert.equal(logs.some(({ message }) => /无法向此电话号码发送文本消息/.test(message)), true);
  assert.deepStrictEqual(stateUpdates, [
    {
      currentPhoneActivation: null,
    },
  ]);
  assert.deepStrictEqual(completedPayloads, []);
});

test('step 4 phone signup restarts from step 1 when the English blocked-number message is returned without an explicit replacement flag', async () => {
  const stateUpdates = [];
  const contentMessages = [];
  const logs = [];
  const cancelledActivations = [];
  const additionalSmsRequests = [];
  const pollTimeouts = [];

  const activation = {
    activationId: 'act-21-en',
    phoneNumber: '447361169442',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 16,
    successfulUses: 0,
    maxUses: 3,
  };

  let currentState = {
    signupIdentifierType: 'phone',
    phoneNumber: activation.phoneNumber,
    currentPhoneActivation: activation,
    password: 'Secret123!',
    heroSmsCountryId: 16,
    heroSmsCountryLabel: 'United Kingdom',
  };

  const executor = step4Api.createStep4Executor({
    addLog: async (message, level = 'info') => {
      logs.push({ message, level });
    },
    chrome: { tabs: { update: async () => {} } },
    completeStepFromBackground: async () => {
      throw new Error('step 4 should restart instead of completing');
    },
    getState: async () => ({ ...currentState }),
    getTabId: async () => 31,
    phoneVerificationHelpers: {
      normalizeActivation: (record) => record || null,
      pollPhoneActivationCode: async (_state, _currentActivation, options = {}) => {
        pollTimeouts.push(options.timeoutMs);
        throw new Error('PHONE_CODE_TIMEOUT::Timed out waiting for the phone verification code.');
      },
      requestAdditionalPhoneSms: async (_state, currentActivation) => {
        additionalSmsRequests.push(currentActivation.phoneNumber);
      },
      cancelPhoneActivation: async (_state, currentActivation) => {
        cancelledActivations.push(currentActivation.phoneNumber);
      },
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push(message);
      if (message.type === 'RESEND_PHONE_VERIFICATION_CODE') {
        return {
          errorText: 'Unable to send a text message to this phone number',
          url: 'https://auth.openai.com/phone-verification',
        };
      }
      throw new Error(`Unexpected content-script message: ${message.type}`);
    },
    setState: async (updates) => {
      stateUpdates.push(updates);
      currentState = { ...currentState, ...updates };
    },
    throwIfStopped: () => {},
  });

  await assert.rejects(
    () => executor.executeStep4({ ...currentState }),
    /AUTO_RUN_RESTART_STEP1::.*Unable to send a text message to this phone number/
  );

  assert.deepStrictEqual(additionalSmsRequests, ['447361169442']);
  assert.deepStrictEqual(cancelledActivations, ['447361169442']);
  assert.deepStrictEqual(pollTimeouts, [60000]);
  assert.deepStrictEqual(contentMessages.map((message) => message.type), ['RESEND_PHONE_VERIFICATION_CODE']);
  assert.equal(logs.some(({ message }) => /Unable to send a text message to this phone number/.test(message)), true);
  assert.deepStrictEqual(stateUpdates, [{ currentPhoneActivation: null }]);
});

test('step 4 phone signup requests a full restart when no code arrives even after resend wait window', async () => {
  const stateUpdates = [];
  const contentMessages = [];
  const logs = [];
  const cancelledActivations = [];
  const pollTimeouts = [];
  const additionalSmsRequests = [];

  const activation = {
    activationId: 'act-timeout-41',
    phoneNumber: '66950000031',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 52,
    successfulUses: 0,
    maxUses: 3,
  };

  let currentState = {
    signupIdentifierType: 'phone',
    phoneNumber: activation.phoneNumber,
    currentPhoneActivation: activation,
    password: 'Secret123!',
    heroSmsCountryId: 52,
    heroSmsCountryLabel: 'Thailand',
  };

  const executor = step4Api.createStep4Executor({
    addLog: async (message, level = 'info') => {
      logs.push({ message, level });
    },
    chrome: { tabs: { update: async () => {} } },
    completeStepFromBackground: async () => {
      throw new Error('step 4 should not complete when resend window also times out');
    },
    getState: async () => ({ ...currentState }),
    getTabId: async () => 31,
    phoneVerificationHelpers: {
      normalizeActivation: (record) => record || null,
      pollPhoneActivationCode: async (_state, _activation, options = {}) => {
        pollTimeouts.push(options.timeoutMs);
        throw new Error('PHONE_CODE_TIMEOUT::Timed out waiting for the phone verification code.');
      },
      requestAdditionalPhoneSms: async (_state, currentActivation) => {
        additionalSmsRequests.push(currentActivation.phoneNumber);
      },
      cancelPhoneActivation: async (_state, currentActivation) => {
        cancelledActivations.push(currentActivation.phoneNumber);
      },
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push(message);
      if (message.type === 'RESEND_PHONE_VERIFICATION_CODE') {
        return {
          resent: true,
          url: 'https://auth.openai.com/phone-verification',
        };
      }
      throw new Error(`Unexpected content-script message: ${message.type}`);
    },
    setState: async (updates) => {
      stateUpdates.push(updates);
      currentState = { ...currentState, ...updates };
    },
    throwIfStopped: () => {},
  });

  await assert.rejects(
    () => executor.executeStep4({ ...currentState }),
    /AUTO_RUN_RESTART_STEP1::.*等待 5 分钟仍未收到验证码/
  );

  assert.deepStrictEqual(additionalSmsRequests, ['66950000031']);
  assert.deepStrictEqual(cancelledActivations, ['66950000031']);
  assert.deepStrictEqual(pollTimeouts, [60000, 240000]);
  assert.deepStrictEqual(contentMessages.map((message) => message.type), ['RESEND_PHONE_VERIFICATION_CODE']);
  assert.equal(logs.some(({ message }) => /等待 5 分钟仍未收到验证码/.test(message)), false);
  assert.deepStrictEqual(stateUpdates, [{ currentPhoneActivation: null }]);
});

test('step 4 phone signup requests a full restart as soon as the page reports blocked SMS delivery', async () => {
  const stateUpdates = [];
  const contentMessages = [];
  const completedPayloads = [];
  const logs = [];
  const cancelledActivations = [];
  const completedActivations = [];

  const firstActivation = {
    activationId: 'act-31',
    phoneNumber: '447361169442',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 16,
    successfulUses: 0,
    maxUses: 3,
  };
  const secondActivation = {
    activationId: 'act-32',
    phoneNumber: '447383374525',
    provider: 'hero-sms',
    serviceCode: 'dr',
    countryId: 16,
    successfulUses: 0,
    maxUses: 3,
  };

  let currentState = {
    signupIdentifierType: 'phone',
    phoneNumber: firstActivation.phoneNumber,
    currentPhoneActivation: firstActivation,
    password: 'Secret123!',
    heroSmsCountryId: 16,
    heroSmsCountryLabel: 'United Kingdom',
  };

  const executor = step4Api.createStep4Executor({
    addLog: async (message, level = 'info') => {
      logs.push({ message, level });
    },
    chrome: { tabs: { update: async () => {} } },
    completeStepFromBackground: async (step, payload) => {
      completedPayloads.push({ step, payload });
    },
    ensureSignupEntryPageReady: async () => ({ tabId: 41 }),
    ensureSignupPasswordPageReadyInTab: async () => ({
      state: 'password_page',
      url: 'https://auth.openai.com/create-account/password',
    }),
    finalizeSignupPasswordSubmitInTab: async () => {},
    getState: async () => ({ ...currentState }),
    getTabId: async () => 41,
    phoneVerificationHelpers: {
      normalizeActivation: (record) => record || null,
      pollPhoneActivationCode: async (_state, activation, options = {}) => {
        if (activation.phoneNumber === firstActivation.phoneNumber) {
          await options.onPendingStatus?.({
            elapsedMs: 5000,
            pollCount: 1,
            statusText: 'STATUS_WAIT_CODE',
            timeoutMs: 60000,
          });
          throw new Error('the blocked page state should have replaced the number before this line');
        }
        return '654321';
      },
      requestPhoneActivation: async () => secondActivation,
      cancelPhoneActivation: async (_state, activation) => {
        cancelledActivations.push(activation.phoneNumber);
      },
      completePhoneActivation: async (_state, activation) => {
        completedActivations.push(activation.phoneNumber);
      },
    },
    sendToContentScriptResilient: async (_source, message) => {
      contentMessages.push(message);
      if (message.type === 'GET_PHONE_VERIFICATION_STATE') {
        return {
          phoneVerificationPage: true,
          replacePhoneNumber: true,
          blockedText: '无法向此电话号码发送文本消息',
          errorText: '无法向此电话号码发送文本消息',
          url: 'https://auth.openai.com/contact-verification',
        };
      }
      if (message.type === 'SUBMIT_SIGNUP_PHONE') {
        return { submitted: true };
      }
      if (message.type === 'EXECUTE_STEP') {
        return { success: true };
      }
      if (message.type === 'SUBMIT_PHONE_VERIFICATION_CODE') {
        return { success: true };
      }
      throw new Error(`Unexpected content-script message: ${message.type}`);
    },
    setState: async (updates) => {
      stateUpdates.push(updates);
      currentState = { ...currentState, ...updates };
    },
    throwIfStopped: () => {},
  });

  await assert.rejects(
    () => executor.executeStep4({ ...currentState }),
    /AUTO_RUN_RESTART_STEP1::.*无法向此电话号码发送文本消息/
  );

  assert.deepStrictEqual(contentMessages.map((message) => message.type), ['GET_PHONE_VERIFICATION_STATE']);
  assert.equal(logs.some(({ message }) => /验证码页已出现“无法向此电话号码发送文本消息”/.test(message)), true);
  assert.deepStrictEqual(cancelledActivations, ['447361169442']);
  assert.deepStrictEqual(completedActivations, []);
  assert.deepStrictEqual(stateUpdates, [
    {
      currentPhoneActivation: null,
    },
  ]);
  assert.deepStrictEqual(completedPayloads, []);
});
