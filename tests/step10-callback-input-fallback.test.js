const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('content/vps-panel.js', 'utf8');

function extractFunction(name) {
  const markers = [`async function ${name}(`, `function ${name}(`];
  const start = markers
    .map((marker) => source.indexOf(marker))
    .find((index) => index >= 0);
  if (start < 0) {
    throw new Error(`missing function ${name}`);
  }

  let parenDepth = 0;
  let signatureEnded = false;
  let braceStart = -1;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) {
        signatureEnded = true;
      }
    } else if (ch === '{' && signatureEnded) {
      braceStart = i;
      break;
    }
  }

  if (braceStart < 0) {
    throw new Error(`missing body for function ${name}`);
  }

  let depth = 0;
  let end = braceStart;
  for (; end < source.length; end += 1) {
    const ch = source[end];
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        end += 1;
        break;
      }
    }
  }

  return source.slice(start, end);
}

function createApi(stubs = {}) {
  return new Function(
    'waitForElement',
    'findCodexOAuthHeader',
    'findOAuthCardLoginButton',
    'humanPause',
    'simulateClick',
    'sleep',
    'log',
    'location',
    `
${extractFunction('waitForStep10CallbackUrlInput')}
return { waitForStep10CallbackUrlInput };
`
  )(
    stubs.waitForElement,
    stubs.findCodexOAuthHeader,
    stubs.findOAuthCardLoginButton,
    stubs.humanPause,
    stubs.simulateClick,
    stubs.sleep,
    stubs.log,
    stubs.location || { href: 'https://panel.example/oauth' },
  );
}

test('step 10 clicks Codex login and retries when the callback input is initially hidden', async () => {
  const waitCalls = [];
  const clicks = [];
  const logs = [];
  const input = { tagName: 'INPUT' };
  const header = { tagName: 'DIV' };
  const loginBtn = { disabled: false, textContent: '开始Codex登录' };

  const api = createApi({
    waitForElement: async (selector, timeoutMs) => {
      waitCalls.push({ selector, timeoutMs });
      if (waitCalls.length <= 2) {
        throw new Error('missing');
      }
      return input;
    },
    findCodexOAuthHeader: () => header,
    findOAuthCardLoginButton: (arg) => {
      assert.equal(arg, header);
      return loginBtn;
    },
    humanPause: async () => {},
    simulateClick: (element) => {
      clicks.push(element);
    },
    sleep: async () => {},
    log: (message, level) => {
      logs.push({ message, level: level || 'info' });
    },
  });

  const result = await api.waitForStep10CallbackUrlInput();

  assert.equal(result, input);
  assert.deepStrictEqual(clicks, [loginBtn]);
  assert.deepStrictEqual(waitCalls, [
    { selector: '[class*="callbackSection"] input.input', timeoutMs: 10000 },
    { selector: 'input[placeholder*="localhost"]', timeoutMs: 5000 },
    { selector: '[class*="callbackSection"] input.input', timeoutMs: 8000 },
  ]);
  assert.deepStrictEqual(logs, [
    { message: '步骤 10：未找到回调地址输入框，正在点击“开始 Codex 登录”后重试...', level: 'warn' },
  ]);
});

test('step 10 still throws a clear error when callback input stays missing', async () => {
  const api = createApi({
    waitForElement: async () => {
      throw new Error('missing');
    },
    findCodexOAuthHeader: () => null,
    findOAuthCardLoginButton: () => null,
    humanPause: async () => {},
    simulateClick: () => {},
    sleep: async () => {},
    log: () => {},
    location: { href: 'https://panel.example/oauth' },
  });

  await assert.rejects(
    () => api.waitForStep10CallbackUrlInput(),
    /在 CPA 面板中未找到回调地址输入框。URL: https:\/\/panel\.example\/oauth/
  );
});
