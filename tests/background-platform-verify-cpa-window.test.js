const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

test('platform verify opens the CPA oauth page in a regular window', async () => {
  const source = fs.readFileSync('background/steps/platform-verify.js', 'utf8');
  const api = new Function('self', `${source}; return self.MultiPageBackgroundStep10;`)({});
  const openedTabs = [];
  const ensuredTabs = [];
  const sentMessages = [];

  const executor = api.createStep10Executor({
    addLog: async () => {},
    chrome: {},
    closeConflictingTabsForSource: async () => {
      throw new Error('should rely on reuseOrCreateTab for the CPA panel');
    },
    completeStepFromBackground: async () => {},
    ensureContentScriptReadyOnTab: async (sourceName, tabId, options) => {
      ensuredTabs.push({ sourceName, tabId, options });
    },
    getPanelMode: () => 'cpa',
    getTabId: async () => 17,
    isLocalhostOAuthCallbackUrl: (value) => String(value || '').includes('/auth/callback?code='),
    isTabAlive: async () => true,
    normalizeCodex2ApiUrl: (value) => value,
    normalizeSub2ApiUrl: (value) => value,
    rememberSourceLastUrl: async () => {
      throw new Error('should not bypass reuseOrCreateTab');
    },
    reuseOrCreateTab: async (...args) => {
      openedTabs.push(args);
      return 71;
    },
    sendToContentScript: async () => ({}),
    sendToContentScriptResilient: async (sourceName, message) => {
      sentMessages.push({ sourceName, message });
      return {};
    },
    shouldBypassStep9ForLocalCpa: () => false,
    SUB2API_STEP9_RESPONSE_TIMEOUT_MS: 120000,
  });

  await executor.executeStep10({
    panelMode: 'cpa',
    vpsUrl: 'http://127.0.0.1:8317/management.html#/',
    vpsPassword: 'secret',
    localhostUrl: 'http://localhost:1455/auth/callback?code=callback-code&state=oauth-state',
  });

  assert.deepStrictEqual(openedTabs, [[
    'vps-panel',
    'http://127.0.0.1:8317/management.html#/oauth',
    {
      inject: ['content/activation-utils.js', 'content/utils.js', 'content/vps-panel.js'],
      forceRegularWindow: true,
    },
  ]]);
  assert.deepStrictEqual(ensuredTabs, [{
    sourceName: 'vps-panel',
    tabId: 71,
    options: {
      inject: ['content/activation-utils.js', 'content/utils.js', 'content/vps-panel.js'],
      timeoutMs: 45000,
      retryDelayMs: 900,
      logMessage: '步骤 10：CPA 面板仍在加载，正在重试连接...',
    },
  }]);
  assert.deepStrictEqual(sentMessages, [{
    sourceName: 'vps-panel',
    message: {
      type: 'EXECUTE_STEP',
      step: 10,
      source: 'background',
      payload: {
        localhostUrl: 'http://localhost:1455/auth/callback?code=callback-code&state=oauth-state',
        vpsPassword: 'secret',
      },
    },
  }]);
});

test('platform verify keeps an existing CPA oauth url unchanged', () => {
  const source = fs.readFileSync('background/steps/platform-verify.js', 'utf8');
  const api = new Function('self', `${source}; return self.MultiPageBackgroundStep10;`)({});

  const executor = api.createStep10Executor({
    addLog: async () => {},
    chrome: {},
    closeConflictingTabsForSource: async () => {},
    completeStepFromBackground: async () => {},
    ensureContentScriptReadyOnTab: async () => {},
    getPanelMode: () => 'cpa',
    getTabId: async () => 0,
    isLocalhostOAuthCallbackUrl: () => true,
    isTabAlive: async () => false,
    normalizeCodex2ApiUrl: (value) => value,
    normalizeSub2ApiUrl: (value) => value,
    rememberSourceLastUrl: async () => {},
    reuseOrCreateTab: async () => 0,
    sendToContentScript: async () => ({}),
    sendToContentScriptResilient: async () => ({}),
    shouldBypassStep9ForLocalCpa: () => false,
    SUB2API_STEP9_RESPONSE_TIMEOUT_MS: 120000,
  });

  assert.equal(
    executor.getCpaOauthManagementUrl('http://127.0.0.1:8317/management.html#/oauth'),
    'http://127.0.0.1:8317/management.html#/oauth'
  );
  assert.equal(
    executor.getCpaOauthManagementUrl('http://127.0.0.1:8317/management.html#/'),
    'http://127.0.0.1:8317/management.html#/oauth'
  );
});
