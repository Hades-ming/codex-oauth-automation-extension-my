const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('background imports tab runtime module', () => {
  const source = fs.readFileSync('background.js', 'utf8');
  assert.match(source, /background\/tab-runtime\.js/);
});

test('tab runtime module exposes a factory', () => {
  const source = fs.readFileSync('background/tab-runtime.js', 'utf8');
  const globalScope = {};

  const api = new Function('self', `${source}; return self.MultiPageBackgroundTabRuntime;`)(globalScope);

  assert.equal(typeof api?.createTabRuntime, 'function');
});

test('tab runtime caps per-attempt response timeout to the remaining resilient timeout budget', () => {
  const source = fs.readFileSync('background/tab-runtime.js', 'utf8');
  const globalScope = {};
  const api = new Function('self', `${source}; return self.MultiPageBackgroundTabRuntime;`)(globalScope);

  const runtime = api.createTabRuntime({
    LOG_PREFIX: '[test]',
    addLog: async () => {},
    chrome: {
      tabs: {
        get: async () => ({ id: 1, url: 'https://example.com', status: 'complete' }),
        query: async () => [],
      },
    },
    getSourceLabel: (source) => source || 'unknown',
    getState: async () => ({ tabRegistry: {}, sourceLastUrls: {} }),
    matchesSourceUrlFamily: () => false,
    normalizeLocalCpaStep9Mode: () => 'submit',
    parseUrlSafely: () => null,
    registerTab: async () => {},
    setState: async () => {},
    shouldBypassStep9ForLocalCpa: () => false,
    throwIfStopped: () => {},
  });

  assert.equal(
    runtime.resolveResponseTimeoutMs({ type: 'PREPARE_SIGNUP_VERIFICATION' }, undefined, 30000),
    30000
  );
  assert.equal(
    runtime.resolveResponseTimeoutMs({ type: 'PREPARE_SIGNUP_VERIFICATION' }, 12000, 5000),
    5000
  );
});

test('tab runtime waitForTabComplete waits until tab status becomes complete', async () => {
  const source = fs.readFileSync('background/tab-runtime.js', 'utf8');
  const globalScope = {};
  const api = new Function('self', `${source}; return self.MultiPageBackgroundTabRuntime;`)(globalScope);

  let getCalls = 0;
  const runtime = api.createTabRuntime({
    LOG_PREFIX: '[test]',
    addLog: async () => {},
    buildLocalhostCleanupPrefix: () => '',
    chrome: {
      tabs: {
        get: async () => {
          getCalls += 1;
          return {
            id: 9,
            url: 'https://example.com',
            status: getCalls >= 3 ? 'complete' : 'loading',
          };
        },
        query: async () => [],
      },
    },
    getSourceLabel: (source) => source || 'unknown',
    getState: async () => ({ tabRegistry: {}, sourceLastUrls: {} }),
    matchesSourceUrlFamily: () => false,
    normalizeLocalCpaStep9Mode: () => 'submit',
    parseUrlSafely: () => null,
    registerTab: async () => {},
    setState: async () => {},
    shouldBypassStep9ForLocalCpa: () => false,
    throwIfStopped: () => {},
  });

  const result = await runtime.waitForTabComplete(9, {
    timeoutMs: 2000,
    retryDelayMs: 1,
  });

  assert.equal(result?.status, 'complete');
  assert.equal(getCalls, 3);
});

test('tab runtime waitForTabComplete aborts promptly when stop is requested', async () => {
  const source = fs.readFileSync('background/tab-runtime.js', 'utf8');
  const globalScope = {};
  const api = new Function('self', `${source}; return self.MultiPageBackgroundTabRuntime;`)(globalScope);

  let throwCalls = 0;
  const runtime = api.createTabRuntime({
    LOG_PREFIX: '[test]',
    addLog: async () => {},
    chrome: {
      tabs: {
        get: async () => ({
          id: 9,
          url: 'https://example.com',
          status: 'loading',
        }),
        query: async () => [],
      },
    },
    getSourceLabel: (sourceName) => sourceName || 'unknown',
    getState: async () => ({ tabRegistry: {}, sourceLastUrls: {} }),
    matchesSourceUrlFamily: () => false,
    setState: async () => {},
    throwIfStopped: () => {
      throwCalls += 1;
      if (throwCalls >= 2) {
        throw new Error('Flow stopped.');
      }
    },
  });

  await assert.rejects(
    runtime.waitForTabComplete(9, {
      timeoutMs: 2000,
      retryDelayMs: 1,
    }),
    /Flow stopped\./
  );
});

test('tab runtime waitForTabStableComplete waits through a late navigation after an initial complete state', async () => {
  const source = fs.readFileSync('background/tab-runtime.js', 'utf8');
  const globalScope = {};
  const api = new Function('self', `${source}; return self.MultiPageBackgroundTabRuntime;`)(globalScope);

  let getCalls = 0;
  const runtime = api.createTabRuntime({
    LOG_PREFIX: '[test]',
    addLog: async () => {},
    chrome: {
      tabs: {
        get: async () => {
          getCalls += 1;
          if (getCalls === 1) {
            return {
              id: 9,
              url: 'https://auth.openai.com/u/signup/profile',
              status: 'complete',
            };
          }
          if (getCalls === 2) {
            return {
              id: 9,
              url: 'https://chatgpt.com/',
              status: 'loading',
            };
          }
          return {
            id: 9,
            url: 'https://chatgpt.com/',
            status: 'complete',
          };
        },
        query: async () => [],
      },
    },
    getSourceLabel: (sourceName) => sourceName || 'unknown',
    getState: async () => ({ tabRegistry: {}, sourceLastUrls: {} }),
    matchesSourceUrlFamily: () => false,
    setState: async () => {},
    throwIfStopped: () => {},
  });

  const result = await runtime.waitForTabStableComplete(9, {
    timeoutMs: 2000,
    retryDelayMs: 5,
    stableMs: 5,
    initialDelayMs: 1,
  });

  assert.equal(result?.url, 'https://chatgpt.com/');
  assert.equal(result?.status, 'complete');
  assert.ok(getCalls >= 4);
});

test('tab runtime reuseOrCreateTab opens a fresh incognito window when requested', async () => {
  const source = fs.readFileSync('background/tab-runtime.js', 'utf8');
  const globalScope = {};
  const api = new Function('self', `${source}; return self.MultiPageBackgroundTabRuntime;`)(globalScope);

  const state = { tabRegistry: {}, sourceLastUrls: {} };
  const windowCreates = [];
  const runtime = api.createTabRuntime({
    LOG_PREFIX: '[test]',
    addLog: async () => {},
    chrome: {
      extension: {
        isAllowedIncognitoAccess: (callback) => callback(true),
      },
      tabs: {
        query: async () => [],
      },
      windows: {
        create: async (details) => {
          windowCreates.push(details);
          return {
            id: 88,
            tabs: [{ id: 99, url: 'https://chatgpt.com/' }],
          };
        },
      },
    },
    getSourceLabel: (sourceName) => sourceName || 'unknown',
    getState: async () => state,
    matchesSourceUrlFamily: () => false,
    setState: async (updates) => {
      if (updates.tabRegistry) state.tabRegistry = updates.tabRegistry;
      if (updates.sourceLastUrls) state.sourceLastUrls = updates.sourceLastUrls;
    },
    throwIfStopped: () => {},
  });

  const tabId = await runtime.reuseOrCreateTab('signup-page', 'https://chatgpt.com/', {
    preferIncognitoWindow: true,
  });

  assert.equal(tabId, 99);
  assert.deepStrictEqual(windowCreates, [
    {
      url: 'https://chatgpt.com/',
      focused: true,
      incognito: true,
    },
  ]);
});

test('tab runtime reuseOrCreateTab explains when incognito access is not enabled', async () => {
  const source = fs.readFileSync('background/tab-runtime.js', 'utf8');
  const globalScope = {};
  const api = new Function('self', `${source}; return self.MultiPageBackgroundTabRuntime;`)(globalScope);

  const runtime = api.createTabRuntime({
    LOG_PREFIX: '[test]',
    addLog: async () => {},
    chrome: {
      extension: {
        isAllowedIncognitoAccess: (callback) => callback(false),
      },
      tabs: {
        query: async () => [],
      },
      windows: {
        create: async () => {
          throw new Error('should not create window');
        },
      },
    },
    getSourceLabel: (sourceName) => sourceName || 'unknown',
    getState: async () => ({ tabRegistry: {}, sourceLastUrls: {} }),
    matchesSourceUrlFamily: () => false,
    setState: async () => {},
    throwIfStopped: () => {},
  });

  await assert.rejects(
    () => runtime.reuseOrCreateTab('signup-page', 'https://chatgpt.com/', {
      preferIncognitoWindow: true,
    }),
    /无痕模式/
  );
});

test('tab runtime reuseOrCreateTab recreates QQ mail in a regular window instead of reusing an incognito tab', async () => {
  const source = fs.readFileSync('background/tab-runtime.js', 'utf8');
  const globalScope = {};
  const api = new Function('self', `${source}; return self.MultiPageBackgroundTabRuntime;`)(globalScope);

  const state = {
    tabRegistry: {
      'qq-mail': { tabId: 17, ready: true },
    },
    sourceLastUrls: {},
  };
  const createdTabs = [];
  const updatedTabs = [];
  const runtime = api.createTabRuntime({
    LOG_PREFIX: '[test]',
    addLog: async () => {},
    chrome: {
      tabs: {
        get: async (tabId) => ({
          id: tabId,
          url: 'https://wx.mail.qq.com/',
          incognito: true,
        }),
        query: async () => [],
        create: async (details) => {
          createdTabs.push(details);
          return { id: 28, url: details.url, incognito: false };
        },
        update: async (tabId, details) => {
          updatedTabs.push({ tabId, details });
        },
      },
      windows: {
        getAll: async () => ([
          { id: 1, incognito: true },
          { id: 2, incognito: false },
        ]),
      },
    },
    getSourceLabel: (sourceName) => sourceName || 'unknown',
    getState: async () => state,
    matchesSourceUrlFamily: () => false,
    setState: async (updates) => {
      if (updates.tabRegistry) state.tabRegistry = updates.tabRegistry;
      if (updates.sourceLastUrls) state.sourceLastUrls = updates.sourceLastUrls;
    },
    throwIfStopped: () => {},
  });

  const tabId = await runtime.reuseOrCreateTab('qq-mail', 'https://wx.mail.qq.com/', {
    forceRegularWindow: true,
  });

  assert.equal(tabId, 28);
  assert.deepStrictEqual(createdTabs, [
    {
      url: 'https://wx.mail.qq.com/',
      active: true,
      windowId: 2,
    },
  ]);
  assert.deepStrictEqual(updatedTabs, []);
});

test('tab runtime reuseOrCreateTab reuses an existing CPA tab from the same url family when the registry is empty', async () => {
  const source = fs.readFileSync('background/tab-runtime.js', 'utf8');
  const globalScope = {};
  const api = new Function('self', `${source}; return self.MultiPageBackgroundTabRuntime;`)(globalScope);

  const targetUrl = 'http://127.0.0.1:8317/management.html#/oauth';
  const state = {
    tabRegistry: {},
    sourceLastUrls: {},
  };
  const updatedTabs = [];
  const createdTabs = [];
  let onUpdatedListener = null;
  let completedUpdateTabId = 0;

  const runtime = api.createTabRuntime({
    LOG_PREFIX: '[test]',
    addLog: async () => {},
    chrome: {
      tabs: {
        onUpdated: {
          addListener: (listener) => {
            onUpdatedListener = listener;
            if (completedUpdateTabId) {
              listener(completedUpdateTabId, { status: 'complete' });
            }
          },
          removeListener: (listener) => {
            if (onUpdatedListener === listener) {
              onUpdatedListener = null;
            }
          },
        },
        get: async (tabId) => ({
          id: tabId,
          url: targetUrl,
          incognito: false,
        }),
        query: async () => ([
          { id: 45, url: targetUrl, incognito: false },
        ]),
        update: async (tabId, details) => {
          updatedTabs.push({ tabId, details });
          return { id: tabId, url: targetUrl, incognito: false };
        },
        create: async (details) => {
          createdTabs.push(details);
          return { id: 99, url: details.url, incognito: false };
        },
        sendMessage: async (tabId, message) => ({
          ok: true,
          source: message.source === 'background' ? 'vps-panel' : 'unknown',
          tabId,
        }),
        remove: async () => {},
      },
    },
    getSourceLabel: (sourceName) => sourceName || 'unknown',
    getState: async () => state,
    matchesSourceUrlFamily: (sourceName, candidateUrl, referenceUrl) => (
      sourceName === 'vps-panel'
      && new URL(candidateUrl).origin === new URL(referenceUrl).origin
      && new URL(candidateUrl).pathname === new URL(referenceUrl).pathname
    ),
    setState: async (updates) => {
      if (updates.tabRegistry) state.tabRegistry = updates.tabRegistry;
      if (updates.sourceLastUrls) state.sourceLastUrls = updates.sourceLastUrls;
    },
    throwIfStopped: () => {},
  });

  const tabId = await runtime.reuseOrCreateTab('vps-panel', targetUrl, {
    forceRegularWindow: true,
  });

  assert.equal(tabId, 45);
  assert.deepStrictEqual(updatedTabs, [
    {
      tabId: 45,
      details: { active: true },
    },
  ]);
  assert.deepStrictEqual(createdTabs, []);
  assert.deepStrictEqual(state.tabRegistry['vps-panel'], { tabId: 45, ready: true });
  assert.equal(state.sourceLastUrls['vps-panel'], targetUrl);
});
