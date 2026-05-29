const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('content/signup-page.js', 'utf8');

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

function extractConst(name) {
  const pattern = new RegExp(`const\\s+${name}\\s*=\\s*[\\s\\S]*?;`);
  const match = source.match(pattern);
  if (!match) {
    throw new Error(`missing const ${name}`);
  }
  return match[0];
}

test('runSandboxChatMessages waits for the previous assistant reply before sending the next message', async () => {
  const api = new Function(`
let now = 0;
let activeResponse = false;
let responseEndsAt = 0;
let assistantMessageCount = 0;
const responseDurationMs = 6000;
const logs = [];
const sent = [];

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

const input = {
  value: '',
  disabled: false,
  isContentEditable: false,
  getAttribute(name) {
    if (name === 'aria-disabled') return 'false';
    return '';
  },
  focus() {},
  dispatchEvent() {},
};

const sendButton = {
  textContent: 'Send',
  disabled: false,
  getAttribute(name) {
    if (name === 'aria-label') return 'Send prompt';
    if (name === 'aria-disabled') return 'false';
    return '';
  },
};

const stopButton = {
  textContent: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'aria-label') return 'Stop generating';
    if (name === 'aria-disabled') return 'false';
    return '';
  },
};

function createAssistantMessage() {
  return {
    getAttribute(name) {
      if (name === 'data-message-author-role') return 'assistant';
      return '';
    },
    closest() {
      return this;
    },
  };
}

const document = {
  querySelector(selector) {
    if (selector === 'button[data-testid="send-button"], button[aria-label*="send" i], button[aria-label*="发送"]') {
      return sendButton;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === CHAT_INPUT_SELECTOR) {
      return [input];
    }
    if (selector === CHAT_RESPONSE_IN_PROGRESS_SELECTOR) {
      return activeResponse ? [stopButton] : [];
    }
    if (selector === CHAT_ASSISTANT_MESSAGE_SELECTOR) {
      return Array.from({ length: assistantMessageCount }, () => createAssistantMessage());
    }
    if (selector === 'button, [role="button"], input[type="submit"]') {
      return [sendButton];
    }
    return [];
  },
};

${extractConst('CHAT_INPUT_SELECTOR')}
${extractConst('CHAT_ASSISTANT_MESSAGE_SELECTOR')}
${extractConst('CHAT_RESPONSE_IN_PROGRESS_SELECTOR')}

function isVisibleElement(element) {
  return Boolean(element);
}

function isActionEnabled(element) {
  return Boolean(element) && !element.disabled && element.getAttribute?.('aria-disabled') !== 'true';
}

function getActionText(element) {
  return [element?.textContent, element?.value, element?.getAttribute?.('aria-label'), element?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function throwIfStopped() {}

function log(message, level = 'info') {
  logs.push({ message, level, at: now });
}

async function humanPause() {}

async function sleep(ms) {
  now += ms;
  if (activeResponse && now >= responseEndsAt) {
    activeResponse = false;
    assistantMessageCount += 1;
  }
}

function fillInput(target, value) {
  target.value = value;
}

function simulateClick(target) {
  if (target !== sendButton) return;
  sent.push({ message: input.value, at: now });
  input.value = '';
  activeResponse = true;
  responseEndsAt = now + responseDurationMs;
}

async function dismissChatgptOnboardingPrompts() {
  return { dismissedCount: 0 };
}

${extractFunction('getSandboxChatInput')}
${extractFunction('getSandboxChatSendButton')}
${extractFunction('getSandboxAssistantMessageCount')}
${extractFunction('isSandboxChatResponseInProgress')}
${extractFunction('waitForSandboxChatInput')}
${extractFunction('fillEditableText')}
${extractFunction('waitForSandboxChatResponseAfterSend')}
${extractFunction('runSandboxChatMessages')}

return {
  async run() {
    const result = await runSandboxChatMessages({
      messages: ['第一句', '第二句'],
      responseTimeoutMs: 30000,
    });
    return { result, sent, logs };
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.result.sentCount, 2);
  assert.deepEqual(snapshot.sent.map((entry) => entry.message), ['第一句', '第二句']);
  assert.ok(
    snapshot.sent[1].at - snapshot.sent[0].at >= 6000,
    '第二条消息必须等第一条回复完成后再发送'
  );
  assert.ok(
    snapshot.logs.some(({ message }) => /正在等待回复完成/.test(message)),
    '等待较慢回复时应记录可读日志'
  );
});

test('dismissChatgptOnboardingPrompts recognizes skip-tour onboarding dialogs', async () => {
  const api = new Function(`
let now = 0;
const logs = [];
const clicks = [];
let dismissed = false;

const skipButton = {
  textContent: '跳过导览',
  disabled: false,
  getAttribute(name) {
    if (name === 'role') return 'button';
    if (name === 'aria-disabled') return 'false';
    return '';
  },
};

const dialog = {
  innerText: '欢迎使用 ChatGPT 导览 新功能',
  textContent: '欢迎使用 ChatGPT 导览 新功能',
  getAttribute(name) {
    if (name === 'role') return 'dialog';
    if (name === 'aria-modal') return 'true';
    return '';
  },
  querySelectorAll(selector) {
    if (selector === 'button, [role="button"], input[type="button"], input[type="submit"]') {
      return [skipButton];
    }
    return [];
  },
};

const document = {
  querySelectorAll(selector) {
    if (selector === '[role="dialog"], [aria-modal="true"], [data-radix-portal], [class*="modal" i], [class*="dialog" i], [class*="popover" i]') {
      return dismissed ? [] : [dialog];
    }
    if (selector === 'button, [role="button"], input[type="button"], input[type="submit"]') {
      return dismissed ? [] : [skipButton];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
  pathname: '/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('CHATGPT_ONBOARDING_TEXT_PATTERN')}
${extractConst('CHATGPT_ONBOARDING_ACTION_PATTERN')}

function isLikelyLoggedInChatgptHomeUrl() {
  return true;
}

function normalizeInlineText(text) {
  return (text || '').replace(/\\s+/g, ' ').trim();
}

function isVisibleElement(element) {
  return Boolean(element) && !dismissed;
}

function isActionEnabled(element) {
  return Boolean(element) && !element.disabled && element.getAttribute?.('aria-disabled') !== 'true';
}

function getActionText(element) {
  return [element?.textContent, element?.value, element?.getAttribute?.('aria-label'), element?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function throwIfStopped() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === skipButton) {
    dismissed = true;
  }
}

async function sleep(ms) {
  now += ms;
}

  ${extractFunction('getChatgptOnboardingRoots')}
  ${extractFunction('getChatgptDialogLikeRoot')}
  ${extractFunction('isLikelyChatgptOnboardingRoot')}
  ${extractFunction('findChatgptOnboardingActionButton')}
  ${extractFunction('dismissChatgptOnboardingPrompts')}

return {
  async run() {
    return dismissChatgptOnboardingPrompts({ timeoutMs: 2000, maxClicks: 2 });
  },
  getClicks() {
    return clicks.slice();
  },
  getLogs() {
    return logs.slice();
  },
};
`)();

  const result = await api.run();

  assert.equal(result.dismissedCount, 1);
  assert.deepStrictEqual(api.getClicks(), ['跳过导览']);
  assert.equal(api.getLogs().some(({ message }) => /跳过导览/.test(message)), true);
});

test('dismissChatgptOnboardingPrompts recognizes the ready modal and follow-up tips dialog', async () => {
  const api = new Function(`
let now = 0;
const logs = [];
const clicks = [];
let stage = 0;

const continueButton = {
  textContent: '继续',
  disabled: false,
  getAttribute(name) {
    if (name === 'role') return 'button';
    if (name === 'aria-disabled') return 'false';
    return '';
  },
};

const startButton = {
  textContent: '好的，开始吧',
  disabled: false,
  getAttribute(name) {
    if (name === 'role') return 'button';
    if (name === 'aria-disabled') return 'false';
    return '';
  },
};

const readyDialog = {
  innerText: '你已准备就绪 ChatGPT 可能会犯错。聊天可能会被审查并用于训练。 继续操作即表示你同意我们的条款，并已阅读我们的隐私政策。 继续',
  textContent: '你已准备就绪 ChatGPT 可能会犯错。聊天可能会被审查并用于训练。 继续操作即表示你同意我们的条款，并已阅读我们的隐私政策。 继续',
  getAttribute(name) {
    if (name === 'role') return 'dialog';
    if (name === 'aria-modal') return 'true';
    return '';
  },
  querySelectorAll(selector) {
    if (selector === 'button, [role="button"], input[type="button"], input[type="submit"]') {
      return [continueButton];
    }
    return [];
  },
};

const tipsDialog = {
  innerText: '入门技巧 尽管问 请勿共享敏感信息 请核实你的信息 好的，开始吧',
  textContent: '入门技巧 尽管问 请勿共享敏感信息 请核实你的信息 好的，开始吧',
  getAttribute(name) {
    if (name === 'role') return 'dialog';
    if (name === 'aria-modal') return 'true';
    return '';
  },
  querySelectorAll(selector) {
    if (selector === 'button, [role="button"], input[type="button"], input[type="submit"]') {
      return [startButton];
    }
    return [];
  },
};

const document = {
  querySelectorAll(selector) {
    if (selector === '[role="dialog"], [aria-modal="true"], [data-radix-portal], [class*="modal" i], [class*="dialog" i], [class*="popover" i]') {
      if (stage === 0) return [readyDialog];
      if (stage === 1) return [tipsDialog];
      return [];
    }
    if (selector === 'button, [role="button"], input[type="button"], input[type="submit"]') {
      if (stage === 0) return [continueButton];
      if (stage === 1) return [startButton];
      return [];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
  pathname: '/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('CHATGPT_ONBOARDING_TEXT_PATTERN')}
${extractConst('CHATGPT_ONBOARDING_ACTION_PATTERN')}

function isLikelyLoggedInChatgptHomeUrl() {
  return true;
}

function normalizeInlineText(text) {
  return (text || '').replace(/\\s+/g, ' ').trim();
}

function isVisibleElement(element) {
  return Boolean(element);
}

function isActionEnabled(element) {
  return Boolean(element) && !element.disabled && element.getAttribute?.('aria-disabled') !== 'true';
}

function getActionText(element) {
  return [element?.textContent, element?.value, element?.getAttribute?.('aria-label'), element?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function throwIfStopped() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === continueButton) {
    stage = 1;
  } else if (target === startButton) {
    stage = 2;
  }
}

async function sleep(ms) {
  now += ms;
}

${extractFunction('getChatgptOnboardingRoots')}
${extractFunction('getChatgptDialogLikeRoot')}
${extractFunction('isLikelyChatgptOnboardingRoot')}
${extractFunction('findChatgptOnboardingActionButton')}
${extractFunction('dismissChatgptOnboardingPrompts')}

return {
  async run() {
    return dismissChatgptOnboardingPrompts({ timeoutMs: 4000, maxClicks: 4 });
  },
  getClicks() {
    return clicks.slice();
  },
  getLogs() {
    return logs.slice();
  },
};
`)();

  const result = await api.run();

  assert.equal(result.dismissedCount, 2);
  assert.deepStrictEqual(api.getClicks(), ['继续', '好的，开始吧']);
  assert.equal(api.getLogs().some(({ message }) => /继续/.test(message)), true);
  assert.equal(api.getLogs().some(({ message }) => /开始吧/.test(message)), true);
});

test('dismissChatgptOnboardingPrompts recognizes full-page ready screen without dialog semantics', async () => {
  const api = new Function(`
let now = 0;
const logs = [];
const clicks = [];
let dismissed = false;

const continueButton = {
  textContent: '继续',
  disabled: false,
  getAttribute(name) {
    if (name === 'role') return 'button';
    if (name === 'aria-disabled') return 'false';
    return '';
  },
};

const pageRoot = {
  innerText: '你已准备就绪 ChatGPT 可能会犯错。聊天可能会被审查并用于训练。 继续操作即表示你同意我们的条款，并已阅读我们的隐私政策。 继续',
  textContent: '你已准备就绪 ChatGPT 可能会犯错。聊天可能会被审查并用于训练。 继续操作即表示你同意我们的条款，并已阅读我们的隐私政策。 继续',
  getAttribute() {
    return '';
  },
  querySelectorAll(selector) {
    if (selector === 'button, [role="button"], input[type="button"], input[type="submit"]') {
      return dismissed ? [] : [continueButton];
    }
    return [];
  },
};

const document = {
  body: pageRoot,
  querySelectorAll(selector) {
    if (selector === '[role="dialog"], [aria-modal="true"], [data-radix-portal], [class*="modal" i], [class*="dialog" i], [class*="popover" i]') {
      return [];
    }
    if (selector === 'button, [role="button"], input[type="button"], input[type="submit"]') {
      return dismissed ? [] : [continueButton];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
  pathname: '/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('CHATGPT_ONBOARDING_TEXT_PATTERN')}
${extractConst('CHATGPT_ONBOARDING_ACTION_PATTERN')}

function isLikelyLoggedInChatgptHomeUrl() {
  return true;
}

function normalizeInlineText(text) {
  return (text || '').replace(/\\s+/g, ' ').trim();
}

function isVisibleElement(element) {
  return Boolean(element) && !dismissed;
}

function isActionEnabled(element) {
  return Boolean(element) && !element.disabled && element.getAttribute?.('aria-disabled') !== 'true';
}

function getActionText(element) {
  return [element?.textContent, element?.value, element?.getAttribute?.('aria-label'), element?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function throwIfStopped() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === continueButton) {
    dismissed = true;
  }
}

async function sleep(ms) {
  now += ms;
}

${extractFunction('getChatgptOnboardingRoots')}
${extractFunction('getChatgptDialogLikeRoot')}
${extractFunction('isLikelyChatgptOnboardingRoot')}
${extractFunction('findChatgptOnboardingActionButton')}
${extractFunction('dismissChatgptOnboardingPrompts')}

return {
  async run() {
    return dismissChatgptOnboardingPrompts({ timeoutMs: 3000, maxClicks: 2 });
  },
  getClicks() {
    return clicks.slice();
  },
  getLogs() {
    return logs.slice();
  },
};
`)();

  const result = await api.run();

  assert.equal(result.dismissedCount, 1);
  assert.deepStrictEqual(api.getClicks(), ['继续']);
  assert.equal(api.getLogs().some(({ message }) => /继续/.test(message)), true);
});
