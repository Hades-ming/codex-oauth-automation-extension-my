const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('background imports panel bridge module', () => {
  const source = fs.readFileSync('background.js', 'utf8');
  assert.match(source, /importScripts\([\s\S]*'background\/panel-bridge\.js'/);
});

test('panel bridge module exposes a factory', () => {
  const source = fs.readFileSync('background/panel-bridge.js', 'utf8');
  const globalScope = {};

  const api = new Function('self', `${source}; return self.MultiPageBackgroundPanelBridge;`)(globalScope);

  assert.equal(typeof api?.createPanelBridge, 'function');
});

test('panel bridge requests oauth url with step 7 log label payload', () => {
  const source = fs.readFileSync('background/panel-bridge.js', 'utf8');
  assert.match(source, /logStep:\s*7/);
  assert.doesNotMatch(source, /logStep:\s*6/);
});

test('panel bridge can request codex2api oauth url via protocol', async () => {
  const source = fs.readFileSync('background/panel-bridge.js', 'utf8');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
      assert.equal(url, 'http://localhost:8080/api/admin/oauth/generate-auth-url');
      assert.equal(options.method, 'POST');
      assert.equal(options.headers['X-Admin-Key'], 'admin-secret');
      return {
        ok: true,
        json: async () => ({
          auth_url: 'https://auth.openai.com/authorize?state=oauth-state',
          session_id: 'session-123',
        }),
      };
  };

  try {
    const api = new Function('self', `${source}; return self.MultiPageBackgroundPanelBridge;`)({});
    const bridge = api.createPanelBridge({
      addLog: async () => {},
      chrome: {},
      closeConflictingTabsForSource: async () => {},
      ensureContentScriptReadyOnTab: async () => {},
      getPanelMode: () => 'codex2api',
      normalizeCodex2ApiUrl: (value) => value ? `http://${value.replace(/^https?:\/\//, '')}`.replace(/\/admin$/, '/admin/accounts') : 'http://localhost:8080/admin/accounts',
      normalizeSub2ApiUrl: (value) => value,
      rememberSourceLastUrl: async () => {},
      sendToContentScript: async () => ({}),
      sendToContentScriptResilient: async () => ({}),
      waitForTabUrlFamily: async () => null,
      DEFAULT_SUB2API_GROUP_NAME: 'codex',
      SUB2API_STEP1_RESPONSE_TIMEOUT_MS: 90000,
    });

    const result = await bridge.requestOAuthUrlFromPanel({
      panelMode: 'codex2api',
      codex2apiUrl: 'localhost:8080/admin',
      codex2apiAdminKey: 'admin-secret',
    }, { logLabel: '步骤 7' });

    assert.deepStrictEqual(result, {
      oauthUrl: 'https://auth.openai.com/authorize?state=oauth-state',
      codex2apiSessionId: 'session-123',
      codex2apiOAuthState: 'oauth-state',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('panel bridge opens the CPA panel in a regular window before requesting oauth url', async () => {
  const source = fs.readFileSync('background/panel-bridge.js', 'utf8');
  const api = new Function('self', `${source}; return self.MultiPageBackgroundPanelBridge;`)({});
  const openedTabs = [];
  const ensuredTabs = [];
  const messages = [];

  const bridge = api.createPanelBridge({
    addLog: async () => {},
    chrome: {
      tabs: {
        create: async () => {
          throw new Error('should prefer reuseOrCreateTab when available');
        },
      },
    },
    closeConflictingTabsForSource: async () => {
      throw new Error('should rely on reuseOrCreateTab to reuse or deduplicate the CPA panel');
    },
    ensureContentScriptReadyOnTab: async (sourceName, tabId, options) => {
      ensuredTabs.push({ sourceName, tabId, options });
    },
    getPanelMode: () => 'cpa',
    normalizeCodex2ApiUrl: (value) => value,
    normalizeSub2ApiUrl: (value) => value,
    rememberSourceLastUrl: async () => {},
    reuseOrCreateTab: async (...args) => {
      openedTabs.push(args);
      return 52;
    },
    sendToContentScript: async () => ({}),
    sendToContentScriptResilient: async (sourceName, message) => {
      messages.push({ sourceName, message });
      return { oauthUrl: 'https://auth.openai.com/authorize?state=demo' };
    },
    waitForTabUrlFamily: async () => true,
    DEFAULT_SUB2API_GROUP_NAME: 'codex',
    SUB2API_STEP1_RESPONSE_TIMEOUT_MS: 90000,
  });

  const result = await bridge.requestOAuthUrlFromPanel({
    panelMode: 'cpa',
    vpsUrl: 'http://127.0.0.1:8317/management.html#/oauth',
    vpsPassword: 'secret',
  }, { logLabel: '步骤 7' });

  assert.deepStrictEqual(openedTabs, [[
    'vps-panel',
    'http://127.0.0.1:8317/management.html#/oauth',
    { forceRegularWindow: true },
  ]]);
  assert.deepStrictEqual(ensuredTabs, [{
    sourceName: 'vps-panel',
    tabId: 52,
    options: {
      inject: ['content/activation-utils.js', 'content/utils.js', 'content/vps-panel.js'],
      timeoutMs: 45000,
      retryDelayMs: 900,
      logMessage: '步骤 7：CPA 面板仍在加载，正在重试连接内容脚本...',
    },
  }]);
  assert.deepStrictEqual(messages, [{
    sourceName: 'vps-panel',
    message: {
      type: 'REQUEST_OAUTH_URL',
      source: 'background',
      payload: {
        vpsPassword: 'secret',
        logStep: 7,
      },
    },
  }]);
  assert.deepStrictEqual(result, {
    oauthUrl: 'https://auth.openai.com/authorize?state=demo',
  });
});

test('panel bridge normalizes a CPA management root url to the oauth page before requesting oauth url', async () => {
  const source = fs.readFileSync('background/panel-bridge.js', 'utf8');
  const api = new Function('self', `${source}; return self.MultiPageBackgroundPanelBridge;`)({});
  const openedTabs = [];
  const waitedTabs = [];

  const bridge = api.createPanelBridge({
    addLog: async () => {},
    chrome: {
      tabs: {
        create: async () => {
          throw new Error('should prefer reuseOrCreateTab when available');
        },
      },
    },
    closeConflictingTabsForSource: async () => {
      throw new Error('should not close existing CPA tabs before reuseOrCreateTab runs');
    },
    ensureContentScriptReadyOnTab: async () => {},
    getPanelMode: () => 'cpa',
    normalizeCodex2ApiUrl: (value) => value,
    normalizeSub2ApiUrl: (value) => value,
    rememberSourceLastUrl: async () => {},
    reuseOrCreateTab: async (...args) => {
      openedTabs.push(args);
      return 81;
    },
    sendToContentScript: async () => ({}),
    sendToContentScriptResilient: async () => ({ oauthUrl: 'https://auth.openai.com/authorize?state=demo-root' }),
    waitForTabUrlFamily: async (...args) => {
      waitedTabs.push(args);
      return true;
    },
    DEFAULT_SUB2API_GROUP_NAME: 'codex',
    SUB2API_STEP1_RESPONSE_TIMEOUT_MS: 90000,
  });

  const result = await bridge.requestOAuthUrlFromPanel({
    panelMode: 'cpa',
    vpsUrl: 'http://127.0.0.1:8317/management.html#/',
    vpsPassword: 'secret',
  }, { logLabel: '步骤 7' });

  assert.equal(
    bridge.getCpaOauthManagementUrl('http://127.0.0.1:8317/management.html#/'),
    'http://127.0.0.1:8317/management.html#/oauth'
  );
  assert.deepStrictEqual(openedTabs, [[
    'vps-panel',
    'http://127.0.0.1:8317/management.html#/oauth',
    { forceRegularWindow: true },
  ]]);
  assert.deepStrictEqual(waitedTabs, [[
    'vps-panel',
    81,
    'http://127.0.0.1:8317/management.html#/oauth',
    {
      timeoutMs: 15000,
      retryDelayMs: 400,
    },
  ]]);
  assert.deepStrictEqual(result, {
    oauthUrl: 'https://auth.openai.com/authorize?state=demo-root',
  });
});
