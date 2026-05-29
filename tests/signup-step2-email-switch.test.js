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

test('waitForSignupEntryState switches from phone mode to email mode before step 2 fills the address', async () => {
  const api = new Function(`
const logs = [];
const clicks = [];
let phase = 'phone';
let now = 0;

const phoneInput = {
  kind: 'phone',
  getAttribute(name) {
    if (name === 'type') return 'tel';
    return '';
  },
};

const switchButton = {
  textContent: 'Continue using email address',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 200, height: 48 };
  },
};

const emailInput = {
  kind: 'email',
  getAttribute(name) {
    if (name === 'type') return 'email';
    return '';
  },
};

const document = {
  querySelector(selector) {
    if (selector === SIGNUP_EMAIL_INPUT_SELECTOR) {
      return phase === 'email' ? emailInput : null;
    }
    if (selector === SIGNUP_PHONE_INPUT_SELECTOR) {
      return phase === 'phone' ? phoneInput : null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'button, a, [role="button"], [role="link"]') {
      return phase === 'phone' ? [switchButton] : [];
    }
    if (selector === 'a, button, [role="button"], [role="link"]') {
      return [];
    }
    if (selector === 'input') {
      return phase === 'phone' ? [phoneInput] : [emailInput];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('SIGNUP_ENTRY_TRIGGER_PATTERN')}
${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}
${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}
${extractConst('SIGNUP_SWITCH_TO_EMAIL_PATTERN')}
${extractConst('SIGNUP_SWITCH_TO_PHONE_PATTERN')}
${extractConst('SIGNUP_SWITCH_ACTION_PATTERN')}
${extractConst('SIGNUP_EMAIL_ACTION_PATTERN')}
${extractConst('SIGNUP_PHONE_ACTION_PATTERN')}
${extractConst('SIGNUP_WORK_EMAIL_PATTERN')}

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function getSignupPasswordInput() {
  return null;
}

function isSignupPasswordPage() {
  return false;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function findSignupEntryTrigger() {
  return null;
}

function getSignupPasswordDisplayedEmail() {
  return '';
}

function throwIfStopped() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === switchButton) {
    phase = 'email';
  }
}

async function sleep(ms) {
  now += ms;
}

${extractFunction('getSignupEmailInput')}
${extractFunction('getSignupPhoneInput')}
${extractFunction('findSignupUseEmailTrigger')}
${extractFunction('findSignupUsePhoneTrigger')}
${extractFunction('getSignupEmailContinueButton')}
${extractFunction('inspectSignupEntryState')}
${extractFunction('waitForSignupEntryState')}

return {
  async run() {
    return waitForSignupEntryState({ timeout: 5000, autoOpenEntry: true });
  },
  getClicks() {
    return clicks.slice();
  },
  getLogs() {
    return logs.slice();
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.state, 'email_entry');
  assert.deepEqual(api.getClicks(), ['Continue using email address']);
  assert.equal(api.getLogs().length > 0, true);
});

test('waitForSignupEntryState also recognizes the Chinese switch-to-email button text', async () => {
  const api = new Function(`
const logs = [];
const clicks = [];
let phase = 'phone';
let now = 0;

const phoneInput = {
  kind: 'phone',
  getAttribute(name) {
    if (name === 'type') return 'tel';
    return '';
  },
};

const switchButton = {
  textContent: '\\u7ee7\\u7eed\\u4f7f\\u7528\\u7535\\u5b50\\u90ae\\u4ef6\\u5730\\u5740\\u767b\\u5f55',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 200, height: 48 };
  },
};

const workEmailButton = {
  textContent: '\\u7ee7\\u7eed\\u4f7f\\u7528\\u5de5\\u4f5c\\u7535\\u5b50\\u90ae\\u4ef6\\u5730\\u5740\\u767b\\u5f55',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 200, height: 48 };
  },
};

const emailInput = {
  kind: 'email',
  getAttribute(name) {
    if (name === 'type') return 'email';
    return '';
  },
};

const document = {
  querySelector(selector) {
    if (selector === SIGNUP_EMAIL_INPUT_SELECTOR) {
      return phase === 'email' ? emailInput : null;
    }
    if (selector === SIGNUP_PHONE_INPUT_SELECTOR) {
      return phase === 'phone' ? phoneInput : null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'button, a, [role="button"], [role="link"]') {
      return phase === 'phone' ? [switchButton, workEmailButton] : [];
    }
    if (selector === 'a, button, [role="button"], [role="link"]') {
      return [];
    }
    if (selector === 'input') {
      return phase === 'phone' ? [phoneInput] : [emailInput];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('SIGNUP_ENTRY_TRIGGER_PATTERN')}
${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}
${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}
${extractConst('SIGNUP_SWITCH_TO_EMAIL_PATTERN')}
${extractConst('SIGNUP_SWITCH_TO_PHONE_PATTERN')}
${extractConst('SIGNUP_SWITCH_ACTION_PATTERN')}
${extractConst('SIGNUP_EMAIL_ACTION_PATTERN')}
${extractConst('SIGNUP_PHONE_ACTION_PATTERN')}
${extractConst('SIGNUP_WORK_EMAIL_PATTERN')}

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function getSignupPasswordInput() {
  return null;
}

function isSignupPasswordPage() {
  return false;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function findSignupEntryTrigger() {
  return null;
}

function getSignupPasswordDisplayedEmail() {
  return '';
}

function throwIfStopped() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === switchButton) {
    phase = 'email';
  }
}

async function sleep(ms) {
  now += ms;
}

${extractFunction('getSignupEmailInput')}
${extractFunction('getSignupPhoneInput')}
${extractFunction('findSignupUseEmailTrigger')}
${extractFunction('findSignupUsePhoneTrigger')}
${extractFunction('getSignupEmailContinueButton')}
${extractFunction('inspectSignupEntryState')}
${extractFunction('waitForSignupEntryState')}

return {
  async run() {
    return waitForSignupEntryState({ timeout: 5000, autoOpenEntry: true });
  },
  getClicks() {
    return clicks.slice();
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.state, 'email_entry');
  assert.deepEqual(api.getClicks(), ['继续使用电子邮件地址登录']);
});

test('waitForSignupEntryState switches from email mode to phone mode for phone signup', async () => {
  const api = new Function(`
const logs = [];
const clicks = [];
let phase = 'email';
let now = 0;

const emailInput = {
  kind: 'email',
  getAttribute(name) {
    if (name === 'type') return 'email';
    return '';
  },
};

const phoneButton = {
  textContent: '\\u7ee7\\u7eed\\u4f7f\\u7528\\u624b\\u673a\\u767b\\u5f55',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 200, height: 48 };
  },
};

const phoneInput = {
  kind: 'phone',
  getAttribute(name) {
    if (name === 'type') return 'tel';
    return '';
  },
};

const document = {
  querySelector(selector) {
    if (selector === SIGNUP_EMAIL_INPUT_SELECTOR) {
      return phase === 'email' ? emailInput : null;
    }
    if (selector === SIGNUP_PHONE_INPUT_SELECTOR) {
      return phase === 'phone' ? phoneInput : null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'button, a, [role="button"], [role="link"]') {
      return phase === 'email' ? [phoneButton] : [];
    }
    if (selector === 'a, button, [role="button"], [role="link"]') {
      return [];
    }
    if (selector === 'input') {
      return phase === 'email' ? [emailInput] : [phoneInput];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('SIGNUP_ENTRY_TRIGGER_PATTERN')}
${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}
${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}
${extractConst('SIGNUP_SWITCH_TO_EMAIL_PATTERN')}
${extractConst('SIGNUP_SWITCH_TO_PHONE_PATTERN')}
${extractConst('SIGNUP_SWITCH_ACTION_PATTERN')}
${extractConst('SIGNUP_EMAIL_ACTION_PATTERN')}
${extractConst('SIGNUP_PHONE_ACTION_PATTERN')}
${extractConst('SIGNUP_WORK_EMAIL_PATTERN')}

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function getSignupPasswordInput() {
  return null;
}

function isSignupPasswordPage() {
  return false;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function findSignupEntryTrigger() {
  return null;
}

function getSignupPasswordDisplayedEmail() {
  return '';
}

function throwIfStopped() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === phoneButton) {
    phase = 'phone';
  }
}

async function sleep(ms) {
  now += ms;
}

${extractFunction('getSignupEmailInput')}
${extractFunction('getSignupPhoneInput')}
${extractFunction('findSignupUseEmailTrigger')}
${extractFunction('findSignupUsePhoneTrigger')}
${extractFunction('getSignupEmailContinueButton')}
${extractFunction('inspectSignupEntryState')}
${extractFunction('waitForSignupEntryState')}

return {
  async run() {
    return waitForSignupEntryState({ timeout: 5000, autoOpenEntry: true, preferPhone: true });
  },
  getClicks() {
    return clicks.slice();
  },
  getLogs() {
    return logs.slice();
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.state, 'phone_entry');
  assert.deepEqual(api.getClicks(), ['继续使用手机登录']);
  assert.equal(api.getLogs().some(({ message }) => /切换到手机号输入模式/.test(message)), true);
});

test('waitForSignupEntryState also recognizes the Chinese use-phone-continue button text', async () => {
  const api = new Function(`
const logs = [];
const clicks = [];
let phase = 'email';
let now = 0;

const emailInput = {
  kind: 'email',
  getAttribute(name) {
    if (name === 'type') return 'email';
    return '';
  },
};

const phoneButton = {
  textContent: '\\u4f7f\\u7528\\u7535\\u8bdd\\u53f7\\u7801\\u7ee7\\u7eed',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 200, height: 48 };
  },
};

const phoneInput = {
  kind: 'phone',
  getAttribute(name) {
    if (name === 'type') return 'tel';
    return '';
  },
};

const document = {
  querySelector(selector) {
    if (selector === SIGNUP_EMAIL_INPUT_SELECTOR) {
      return phase === 'email' ? emailInput : null;
    }
    if (selector === SIGNUP_PHONE_INPUT_SELECTOR) {
      return phase === 'phone' ? phoneInput : null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'button, a, [role="button"], [role="link"]') {
      return phase === 'email' ? [phoneButton] : [];
    }
    if (selector === 'input[type="button"], input[type="submit"]') {
      return [];
    }
    if (selector === '[tabindex]:not(body):not(html):not(input):not(select):not(textarea)') {
      return [];
    }
    if (selector === 'a, button, [role="button"], [role="link"]') {
      return [];
    }
    if (selector === 'input') {
      return phase === 'email' ? [emailInput] : [phoneInput];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('SIGNUP_ENTRY_TRIGGER_PATTERN')}
${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}
${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}
${extractConst('SIGNUP_SWITCH_TO_EMAIL_PATTERN')}
${extractConst('SIGNUP_SWITCH_TO_PHONE_PATTERN')}
${extractConst('SIGNUP_SWITCH_ACTION_PATTERN')}
${extractConst('SIGNUP_EMAIL_ACTION_PATTERN')}
${extractConst('SIGNUP_PHONE_ACTION_PATTERN')}
${extractConst('SIGNUP_WORK_EMAIL_PATTERN')}

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function getSignupPasswordInput() {
  return null;
}

function isSignupPasswordPage() {
  return false;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function findSignupEntryTrigger() {
  return null;
}

function getSignupPasswordDisplayedEmail() {
  return '';
}

function throwIfStopped() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === phoneButton) {
    phase = 'phone';
  }
}

async function sleep(ms) {
  now += ms;
}

${extractFunction('getSignupEmailInput')}
${extractFunction('getSignupPhoneInput')}
${extractFunction('findSignupUseEmailTrigger')}
${extractFunction('findSignupUsePhoneTrigger')}
${extractFunction('getSignupEmailContinueButton')}
${extractFunction('inspectSignupEntryState')}
${extractFunction('waitForSignupEntryState')}

return {
  async run() {
    return waitForSignupEntryState({ timeout: 5000, autoOpenEntry: true, preferPhone: true });
  },
  getClicks() {
    return clicks.slice();
  },
  getLogs() {
    return logs.slice();
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.state, 'phone_entry');
  assert.deepEqual(api.getClicks(), ['使用电话号码继续']);
  assert.equal(api.getLogs().some(({ message }) => /切换到手机号输入模式/.test(message)), true);
});

test('waitForSignupEntryState waits for the phone switch transition instead of clicking twice', async () => {
  const api = new Function(`
const logs = [];
const clicks = [];
let phase = 'email';
let switchReadyAt = 0;
let now = 0;

const emailInput = {
  kind: 'email',
  getAttribute(name) {
    if (name === 'type') return 'email';
    return '';
  },
};

const phoneButton = {
  textContent: '\\u7ee7\\u7eed\\u4f7f\\u7528\\u624b\\u673a\\u767b\\u5f55',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 200, height: 48 };
  },
};

const phoneInput = {
  kind: 'phone',
  getAttribute(name) {
    if (name === 'type') return 'tel';
    return '';
  },
};

const document = {
  querySelector(selector) {
    if (selector === SIGNUP_EMAIL_INPUT_SELECTOR) {
      return phase === 'email' ? emailInput : null;
    }
    if (selector === SIGNUP_PHONE_INPUT_SELECTOR) {
      return phase === 'phone' ? phoneInput : null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'button, a, [role="button"], [role="link"]') {
      return phase === 'email' ? [phoneButton] : [];
    }
    if (selector === 'a, button, [role="button"], [role="link"]') {
      return [];
    }
    if (selector === 'input') {
      return phase === 'email' ? [emailInput] : [phoneInput];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('SIGNUP_ENTRY_TRIGGER_PATTERN')}
${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}
${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}
${extractConst('SIGNUP_SWITCH_TO_EMAIL_PATTERN')}
${extractConst('SIGNUP_SWITCH_TO_PHONE_PATTERN')}
${extractConst('SIGNUP_SWITCH_ACTION_PATTERN')}
${extractConst('SIGNUP_EMAIL_ACTION_PATTERN')}
${extractConst('SIGNUP_PHONE_ACTION_PATTERN')}
${extractConst('SIGNUP_WORK_EMAIL_PATTERN')}

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function getSignupPasswordInput() {
  return null;
}

function isSignupPasswordPage() {
  return false;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function findSignupEntryTrigger() {
  return null;
}

function getSignupPasswordDisplayedEmail() {
  return '';
}

function throwIfStopped() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === phoneButton) {
    switchReadyAt = now + 1800;
  }
}

async function sleep(ms) {
  now += ms;
  if (phase === 'email' && switchReadyAt && now >= switchReadyAt) {
    phase = 'phone';
  }
}

${extractFunction('getSignupEmailInput')}
${extractFunction('getSignupPhoneInput')}
${extractFunction('findSignupUseEmailTrigger')}
${extractFunction('findSignupUsePhoneTrigger')}
${extractFunction('getSignupEmailContinueButton')}
${extractFunction('inspectSignupEntryState')}
${extractFunction('waitForSignupEntryState')}

return {
  async run() {
    return waitForSignupEntryState({ timeout: 7000, autoOpenEntry: true, preferPhone: true });
  },
  getClicks() {
    return clicks.slice();
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.state, 'phone_entry');
  assert.deepEqual(api.getClicks(), ['继续使用手机登录']);
});

test('waitForSignupEntryState prefers the topmost phone switch button instead of a covered duplicate', async () => {
  const api = new Function(`
const clicks = [];
let phase = 'email';
let now = 0;

const emailInput = {
  kind: 'email',
  getAttribute(name) {
    if (name === 'type') return 'email';
    return '';
  },
};

const coveredPhoneButton = {
  textContent: '\\u7ee7\\u7eed\\u4f7f\\u7528\\u624b\\u673a\\u767b\\u5f55',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { left: 1400, top: 8, width: 82, height: 36 };
  },
};

const dialogPhoneButton = {
  textContent: '\\u7ee7\\u7eed\\u4f7f\\u7528\\u624b\\u673a\\u767b\\u5f55',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { left: 620, top: 418, width: 340, height: 52 };
  },
};

const phoneInput = {
  kind: 'phone',
  getAttribute(name) {
    if (name === 'type') return 'tel';
    return '';
  },
};

const overlay = {
  textContent: 'overlay',
  getAttribute() {
    return '';
  },
  contains(target) {
    return target === dialogPhoneButton;
  },
  closest() {
    return null;
  },
};

const document = {
  documentElement: {
    clientWidth: 1920,
    clientHeight: 1080,
  },
  querySelector(selector) {
    if (selector === SIGNUP_EMAIL_INPUT_SELECTOR) {
      return phase === 'email' ? emailInput : null;
    }
    if (selector === SIGNUP_PHONE_INPUT_SELECTOR) {
      return phase === 'phone' ? phoneInput : null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'button, a, [role="button"], [role="link"]') {
      return phase === 'email' ? [coveredPhoneButton, dialogPhoneButton] : [];
    }
    if (selector === 'a, button, [role="button"], [role="link"]') {
      return [];
    }
    if (selector === 'input') {
      return phase === 'email' ? [emailInput] : [phoneInput];
    }
    return [];
  },
  elementFromPoint(x, y) {
    if (x >= 620 && x <= 960 && y >= 418 && y <= 470) {
      return dialogPhoneButton;
    }
    if (x >= 1400 && x <= 1482 && y >= 8 && y <= 44) {
      return overlay;
    }
    return null;
  },
};

const window = {
  innerWidth: 1920,
  innerHeight: 1080,
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('SIGNUP_ENTRY_TRIGGER_PATTERN')}
${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}
${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}
${extractConst('SIGNUP_SWITCH_TO_EMAIL_PATTERN')}
${extractConst('SIGNUP_SWITCH_TO_PHONE_PATTERN')}
${extractConst('SIGNUP_SWITCH_ACTION_PATTERN')}
${extractConst('SIGNUP_EMAIL_ACTION_PATTERN')}
${extractConst('SIGNUP_PHONE_ACTION_PATTERN')}
${extractConst('SIGNUP_WORK_EMAIL_PATTERN')}

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function getSignupPasswordInput() {
  return null;
}

function isSignupPasswordPage() {
  return false;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function findSignupEntryTrigger() {
  return null;
}

function getSignupPasswordDisplayedEmail() {
  return '';
}

function throwIfStopped() {}

function log() {}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(target === dialogPhoneButton ? 'dialog' : 'covered');
  if (target === dialogPhoneButton) {
    phase = 'phone';
  }
}

async function sleep(ms) {
  now += ms;
}

${extractFunction('isSignupActionHitTargetAvailable')}
${extractFunction('getSignupEmailInput')}
${extractFunction('getSignupPhoneInput')}
${extractFunction('findSignupUseEmailTrigger')}
${extractFunction('findSignupUsePhoneTrigger')}
${extractFunction('getSignupEmailContinueButton')}
${extractFunction('inspectSignupEntryState')}
${extractFunction('waitForSignupEntryState')}

return {
  async run() {
    return waitForSignupEntryState({ timeout: 5000, autoOpenEntry: true, preferPhone: true });
  },
  getClicks() {
    return clicks.slice();
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.state, 'phone_entry');
  assert.deepEqual(api.getClicks(), ['dialog']);
});

test('waitForSignupEntryState waits for the signup dialog to open before retrying the register button', async () => {
  const api = new Function(`
const clicks = [];
let phase = 'entry';
let dialogReadyAt = 0;
let switchReadyAt = 0;
let now = 0;

const signupButton = {
  textContent: '\\u514d\\u8d39\\u6ce8\\u518c',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 200, height: 48 };
  },
};

const emailInput = {
  kind: 'email',
  getAttribute(name) {
    if (name === 'type') return 'email';
    return '';
  },
};

const phoneButton = {
  textContent: '\\u7ee7\\u7eed\\u4f7f\\u7528\\u624b\\u673a\\u767b\\u5f55',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 200, height: 48 };
  },
};

const phoneInput = {
  kind: 'phone',
  getAttribute(name) {
    if (name === 'type') return 'tel';
    return '';
  },
};

const document = {
  querySelector(selector) {
    if (selector === SIGNUP_EMAIL_INPUT_SELECTOR) {
      return phase === 'email' ? emailInput : null;
    }
    if (selector === SIGNUP_PHONE_INPUT_SELECTOR) {
      return phase === 'phone' ? phoneInput : null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'button, a, [role="button"], [role="link"]') {
      return phase === 'email' ? [phoneButton] : [];
    }
    if (selector === 'a, button, [role="button"], [role="link"]') {
      return phase === 'entry' ? [signupButton] : [];
    }
    if (selector === 'input') {
      if (phase === 'email') return [emailInput];
      if (phase === 'phone') return [phoneInput];
      return [];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('SIGNUP_ENTRY_TRIGGER_PATTERN')}
${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}
${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}
${extractConst('SIGNUP_SWITCH_TO_EMAIL_PATTERN')}
${extractConst('SIGNUP_SWITCH_TO_PHONE_PATTERN')}
${extractConst('SIGNUP_SWITCH_ACTION_PATTERN')}
${extractConst('SIGNUP_EMAIL_ACTION_PATTERN')}
${extractConst('SIGNUP_PHONE_ACTION_PATTERN')}
${extractConst('SIGNUP_WORK_EMAIL_PATTERN')}

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function getSignupPasswordInput() {
  return null;
}

function isSignupPasswordPage() {
  return false;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function getSignupPasswordDisplayedEmail() {
  return '';
}

function throwIfStopped() {}

function log() {}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === signupButton) {
    dialogReadyAt = now + 2200;
    return;
  }
  if (target === phoneButton) {
    switchReadyAt = now + 1200;
  }
}

async function sleep(ms) {
  now += ms;
  if (phase === 'entry' && dialogReadyAt && now >= dialogReadyAt) {
    phase = 'email';
  }
  if (phase === 'email' && switchReadyAt && now >= switchReadyAt) {
    phase = 'phone';
  }
}

${extractFunction('getSignupEmailInput')}
${extractFunction('getSignupPhoneInput')}
${extractFunction('findSignupUseEmailTrigger')}
${extractFunction('findSignupUsePhoneTrigger')}
${extractFunction('getSignupEmailContinueButton')}
${extractFunction('findSignupEntryTrigger')}
${extractFunction('inspectSignupEntryState')}
${extractFunction('waitForSignupEntryState')}

return {
  async run() {
    return waitForSignupEntryState({ timeout: 9000, autoOpenEntry: true, preferPhone: true });
  },
  getClicks() {
    return clicks.slice();
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.state, 'phone_entry');
  assert.deepEqual(api.getClicks(), ['免费注册', '继续使用手机登录']);
});

test('ensureSignupPhoneCountrySelected chooses country by dial code before phone fill', async () => {
  const api = new Function(`
const logs = [];
const clicks = [];
let opened = false;
let now = 0;

const countryButton = {
  textContent: '美国 (+1)',
  disabled: false,
  getAttribute(name) {
    if (name === 'aria-haspopup') return 'listbox';
    return '';
  },
};

const thailandOption = {
  textContent: '泰国 (+66)',
  disabled: false,
  getAttribute() {
    return '';
  },
};

const usaOption = {
  textContent: '美国 (+1)',
  disabled: false,
  getAttribute() {
    return '';
  },
};

const document = {
  querySelectorAll(selector) {
    if (selector === 'select') {
      return [];
    }
    if (selector === 'button[aria-haspopup="listbox"], [role="combobox"], button[aria-expanded], button') {
      return [countryButton];
    }
    if (selector === '[role="option"], [role="menuitem"], li, button, [data-key], [data-value]') {
      return opened ? [usaOption, thailandOption] : [countryButton];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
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
  if (target === countryButton) {
    opened = true;
  }
  if (target === thailandOption) {
    countryButton.textContent = '泰国 (+66)';
    opened = false;
  }
}

async function sleep(ms) {
  now += ms;
}

${extractFunction('dispatchSignupInputEvents')}
${extractFunction('normalizeSignupPhoneDigits')}
${extractFunction('normalizeSignupCountryLabel')}
${extractFunction('getSignupRegionDisplayName')}
${extractFunction('getSignupCountryOptionSearchText')}
${extractFunction('extractSignupDialCodeFromText')}
${extractConst('SIGNUP_COUNTRY_DIAL_CODE_ALIASES')}
${extractConst('SIGNUP_COUNTRY_LABEL_ALIASES')}
${extractConst('SIGNUP_DIAL_CODE_PREFIXES')}
${extractFunction('getSignupExpectedDialCodes')}
${extractFunction('getSignupPhoneDialCodeCandidates')}
${extractFunction('getSignupCountryDialCodes')}
${extractFunction('getSignupPreferredPhoneDialCode')}
${extractConst('SIGNUP_DIAL_CODE_PRIMARY_COUNTRY_TERMS')}
${extractFunction('getSignupPrimaryCountrySearchTermsForDialCode')}
${extractFunction('doesSignupOptionMatchSearchTerms')}
${extractFunction('canSignupCountryLabelMatchDialCode')}
${extractFunction('toSignupNationalPhoneNumber')}
${extractFunction('getSignupPhoneCountrySelect')}
${extractFunction('getSignupPhoneCountryButton')}
${extractFunction('getSignupCountryOptionText')}
${extractFunction('findSignupPhoneCountryOption')}
${extractFunction('getSignupCountryLabelSearchTerms')}
${extractFunction('doesSignupCountryTextMatchLabel')}
${extractFunction('getSignupPhoneCountryOptionCandidates')}
${extractFunction('getSignupPhoneCountryListbox')}
${extractFunction('scrollSignupPhoneCountryListbox')}
${extractFunction('waitForSignupPhoneCountryOption')}
${extractFunction('ensureSignupPhoneCountrySelected')}

return {
  async run() {
    const selection = await ensureSignupPhoneCountrySelected({
      phoneNumber: '66950000001',
      countryLabel: 'Thailand',
    });
    return {
      selection,
      nationalNumber: toSignupNationalPhoneNumber('66950000001', selection.dialCode),
    };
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

  assert.equal(result.selection.dialCode, '66');
  assert.equal(result.nationalNumber, '950000001');
  assert.deepEqual(api.getClicks(), ['美国 (+1)', '泰国 (+66)']);
  assert.equal(api.getLogs().some(({ message }) => /泰国 \(\+66\)/.test(message)), true);
});

test('ensureSignupPhoneCountrySelected does not accept the current country when only a shared dial code matches', async () => {
  const api = new Function(`
let now = 0;
let opened = false;
const clicks = [];

const countryButton = {
  textContent: '美国 (+1)',
  disabled: false,
  getAttribute(name) {
    if (name === 'aria-haspopup') return 'listbox';
    return '';
  },
};

const usaOption = {
  textContent: '美国 (+1)',
  disabled: false,
  getAttribute() {
    return '';
  },
};

const canadaOption = {
  textContent: '加拿大 (+1)',
  disabled: false,
  getAttribute() {
    return '';
  },
};

const document = {
  querySelectorAll(selector) {
    if (selector === 'select') return [];
    if (selector === 'button[aria-haspopup="listbox"], [role="combobox"], button[aria-expanded], button') {
      return [countryButton];
    }
    if (selector === '[role="option"], [role="menuitem"], li, button, [data-key], [data-value]') {
      return opened ? [usaOption, canadaOption] : [countryButton];
    }
    return [];
  },
};

const location = { href: 'https://auth.openai.com/log-in?usernameKind=phone_number' };
const Date = { now: () => now };

function isVisibleElement(el) { return Boolean(el); }
function isActionEnabled(el) { return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true'; }
function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}
function throwIfStopped() {}
function log() {}
async function humanPause() {}
function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === countryButton) opened = true;
  if (target === canadaOption) {
    countryButton.textContent = '加拿大 (+1)';
    opened = false;
  }
}
async function sleep(ms) { now += ms; }

${extractFunction('dispatchSignupInputEvents')}
${extractFunction('normalizeSignupPhoneDigits')}
${extractFunction('normalizeSignupCountryLabel')}
${extractFunction('getSignupRegionDisplayName')}
${extractFunction('getSignupCountryOptionSearchText')}
${extractFunction('extractSignupDialCodeFromText')}
${extractConst('SIGNUP_COUNTRY_DIAL_CODE_ALIASES')}
${extractConst('SIGNUP_COUNTRY_LABEL_ALIASES')}
${extractConst('SIGNUP_DIAL_CODE_PREFIXES')}
${extractFunction('getSignupExpectedDialCodes')}
${extractFunction('getSignupPhoneDialCodeCandidates')}
${extractFunction('getSignupCountryDialCodes')}
${extractFunction('getSignupPreferredPhoneDialCode')}
${extractConst('SIGNUP_DIAL_CODE_PRIMARY_COUNTRY_TERMS')}
${extractFunction('getSignupPrimaryCountrySearchTermsForDialCode')}
${extractFunction('doesSignupOptionMatchSearchTerms')}
${extractFunction('canSignupCountryLabelMatchDialCode')}
${extractFunction('toSignupNationalPhoneNumber')}
${extractFunction('getSignupPhoneCountrySelect')}
${extractFunction('getSignupPhoneCountryButton')}
${extractFunction('getSignupCountryOptionText')}
${extractFunction('findSignupPhoneCountryOption')}
${extractFunction('getSignupCountryLabelSearchTerms')}
${extractFunction('doesSignupCountryTextMatchLabel')}
${extractFunction('getSignupPhoneCountryOptionCandidates')}
${extractFunction('getSignupPhoneCountryListbox')}
${extractFunction('scrollSignupPhoneCountryListbox')}
${extractFunction('waitForSignupPhoneCountryOption')}
${extractFunction('ensureSignupPhoneCountrySelected')}

return {
  async run() {
    return ensureSignupPhoneCountrySelected({
      phoneNumber: '14165550123',
      countryLabel: 'Canada',
      step: 7,
    });
  },
  clicks() {
    return clicks;
  },
};
`)();

  const selection = await api.run();

  assert.equal(selection.dialCode, '1');
  assert.equal(selection.countryText, '加拿大 (+1)');
  assert.deepEqual(api.clicks(), ['美国 (+1)', '加拿大 (+1)']);
});

test('ensureSignupPhoneCountrySelected trusts an international phone prefix when country label is stale', async () => {
  const api = new Function(`
let now = 0;
let opened = false;
const clicks = [];

const countryButton = {
  textContent: '乌克兰 (+380)',
  disabled: false,
  getAttribute(name) {
    if (name === 'aria-haspopup') return 'listbox';
    return '';
  },
};

const ukraineOption = {
  textContent: '乌克兰 (+380)',
  disabled: false,
  getAttribute() {
    return '';
  },
};

const ukOption = {
  textContent: '英国 (+44)',
  disabled: false,
  getAttribute() {
    return '';
  },
};

const document = {
  querySelectorAll(selector) {
    if (selector === 'select') return [];
    if (selector === 'button[aria-haspopup="listbox"], [role="combobox"], button[aria-expanded], button') {
      return [countryButton];
    }
    if (selector === '[role="option"], [role="menuitem"], li, button, [data-key], [data-value]') {
      return opened ? [ukraineOption, ukOption] : [countryButton];
    }
    return [];
  },
};

const location = { href: 'https://auth.openai.com/log-in?usernameKind=phone_number' };
const Date = { now: () => now };

function isVisibleElement(el) { return Boolean(el); }
function isActionEnabled(el) { return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true'; }
function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}
function throwIfStopped() {}
function log() {}
async function humanPause() {}
function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === countryButton) opened = true;
  if (target === ukOption) {
    countryButton.textContent = '英国 (+44)';
    opened = false;
  }
}
async function sleep(ms) { now += ms; }

${extractFunction('dispatchSignupInputEvents')}
${extractFunction('normalizeSignupPhoneDigits')}
${extractFunction('normalizeSignupCountryLabel')}
${extractFunction('getSignupRegionDisplayName')}
${extractFunction('getSignupCountryOptionSearchText')}
${extractFunction('extractSignupDialCodeFromText')}
${extractConst('SIGNUP_COUNTRY_DIAL_CODE_ALIASES')}
${extractConst('SIGNUP_COUNTRY_LABEL_ALIASES')}
${extractConst('SIGNUP_DIAL_CODE_PREFIXES')}
${extractFunction('getSignupExpectedDialCodes')}
${extractFunction('getSignupPhoneDialCodeCandidates')}
${extractFunction('getSignupCountryDialCodes')}
${extractFunction('getSignupPreferredPhoneDialCode')}
${extractConst('SIGNUP_DIAL_CODE_PRIMARY_COUNTRY_TERMS')}
${extractFunction('getSignupPrimaryCountrySearchTermsForDialCode')}
${extractFunction('doesSignupOptionMatchSearchTerms')}
${extractFunction('canSignupCountryLabelMatchDialCode')}
${extractFunction('toSignupNationalPhoneNumber')}
${extractFunction('getSignupPhoneCountrySelect')}
${extractFunction('getSignupPhoneCountryButton')}
${extractFunction('getSignupCountryOptionText')}
${extractFunction('findSignupPhoneCountryOption')}
${extractFunction('getSignupCountryLabelSearchTerms')}
${extractFunction('doesSignupCountryTextMatchLabel')}
${extractFunction('getSignupPhoneCountryOptionCandidates')}
${extractFunction('getSignupPhoneCountryListbox')}
${extractFunction('scrollSignupPhoneCountryListbox')}
${extractFunction('waitForSignupPhoneCountryOption')}
${extractFunction('ensureSignupPhoneCountrySelected')}

return {
  async run() {
    const selection = await ensureSignupPhoneCountrySelected({
      phoneNumber: '447911123456',
      countryLabel: 'Ukraine',
      step: 7,
    });
    return {
      selection,
      nationalNumber: toSignupNationalPhoneNumber('447911123456', selection.dialCode),
      clicks,
    };
  },
};
`)();

  const result = await api.run();

  assert.equal(result.selection.dialCode, '44');
  assert.equal(result.selection.countryText, '英国 (+44)');
  assert.equal(result.nationalNumber, '7911123456');
  assert.deepEqual(result.clicks, ['乌克兰 (+380)', '英国 (+44)']);
});

test('ensureSignupPhoneCountrySelected infers dial codes for localized native select options', async () => {
  const api = new Function(`
let now = 0;
let selectedValue = 'UA';
const changes = [];

function makeOption(text, value) {
  return {
    textContent: text,
    label: text,
    value,
    getAttribute(name) {
      if (name === 'data-value') return value;
      return '';
    },
  };
}

const select = {
  disabled: false,
  options: [
    makeOption('泽西岛', 'JE'),
    makeOption('乌克兰', 'UA'),
    makeOption('英国', 'GB'),
  ],
  get selectedIndex() {
    return this.options.findIndex((option) => option.value === selectedValue);
  },
  get value() {
    return selectedValue;
  },
  set value(nextValue) {
    selectedValue = nextValue;
  },
  dispatchEvent(event) {
    changes.push(event.type);
  },
};

const document = {
  querySelectorAll(selector) {
    if (selector === 'select') return [select];
    return [];
  },
};

const location = { href: 'https://auth.openai.com/log-in?usernameKind=phone_number' };
const Date = { now: () => now };

function isVisibleElement(el) { return Boolean(el); }
function isActionEnabled(el) { return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true'; }
function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}
function throwIfStopped() {}
function log() {}
async function humanPause() {}
function simulateClick() {}
async function sleep(ms) { now += ms; }

${extractFunction('dispatchSignupInputEvents')}
${extractFunction('normalizeSignupPhoneDigits')}
${extractFunction('normalizeSignupCountryLabel')}
${extractFunction('getSignupRegionDisplayName')}
${extractFunction('getSignupCountryOptionSearchText')}
${extractFunction('extractSignupDialCodeFromText')}
${extractConst('SIGNUP_COUNTRY_DIAL_CODE_ALIASES')}
${extractConst('SIGNUP_COUNTRY_LABEL_ALIASES')}
${extractConst('SIGNUP_DIAL_CODE_PREFIXES')}
${extractFunction('getSignupExpectedDialCodes')}
${extractFunction('getSignupPhoneDialCodeCandidates')}
${extractFunction('getSignupCountryDialCodes')}
${extractFunction('getSignupPreferredPhoneDialCode')}
${extractConst('SIGNUP_DIAL_CODE_PRIMARY_COUNTRY_TERMS')}
${extractFunction('getSignupPrimaryCountrySearchTermsForDialCode')}
${extractFunction('doesSignupOptionMatchSearchTerms')}
${extractFunction('canSignupCountryLabelMatchDialCode')}
${extractFunction('toSignupNationalPhoneNumber')}
${extractFunction('getSignupPhoneCountrySelect')}
${extractFunction('getSignupPhoneCountryButton')}
${extractFunction('getSignupCountryOptionText')}
${extractFunction('findSignupPhoneCountryOption')}
${extractFunction('getSignupCountryLabelSearchTerms')}
${extractFunction('doesSignupCountryTextMatchLabel')}
${extractFunction('getSignupPhoneCountryOptionCandidates')}
${extractFunction('getSignupPhoneCountryListbox')}
${extractFunction('scrollSignupPhoneCountryListbox')}
${extractFunction('waitForSignupPhoneCountryOption')}
${extractFunction('ensureSignupPhoneCountrySelected')}

return {
  async run() {
    const selection = await ensureSignupPhoneCountrySelected({
      phoneNumber: '447911123456',
      countryLabel: 'Ukraine',
      step: 7,
    });
    return {
      selection,
      nationalNumber: toSignupNationalPhoneNumber('447911123456', selection.dialCode),
      selectValue: select.value,
      changes,
    };
  },
};
`)();

  const result = await api.run();

  assert.equal(result.selection.dialCode, '44');
  assert.equal(result.selection.countryText, '英国');
  assert.equal(result.nationalNumber, '7911123456');
  assert.equal(result.selectValue, 'GB');
  assert.deepEqual(result.changes, ['input', 'change']);
});

test('ensureSignupPhoneCountrySelected scans the full virtualized country list before choosing', async () => {
  const api = new Function(`
let now = 0;
let opened = false;
let visiblePage = 0;
const clicks = [];

function makeOption(text, key) {
  return {
    textContent: text,
    disabled: false,
    getAttribute(name) {
      if (name === 'data-key') return key;
      return '';
    },
  };
}

const countryButton = {
  textContent: '乌克兰 (+380)',
  disabled: false,
  getAttribute(name) {
    if (name === 'aria-haspopup') return 'listbox';
    return '';
  },
};

const pages = [
  [makeOption('摩洛哥 +(212)', 'MA'), makeOption('美国 +(1)', 'US')],
  [makeOption('乌克兰 +(380)', 'UA'), makeOption('乌拉圭 +(598)', 'UY')],
  [makeOption('西撒哈拉 +(212)', 'EH')],
];

const listbox = {
  scrollHeight: 900,
  clientHeight: 300,
  _scrollTop: 0,
  get scrollTop() {
    return this._scrollTop;
  },
  set scrollTop(value) {
    this._scrollTop = value;
    visiblePage = Math.min(pages.length - 1, Math.floor(value / 255));
  },
  querySelectorAll(selector) {
    if (selector === '[role="option"], [role="menuitem"], li, button, [data-key], [data-value]') {
      return opened ? pages[visiblePage] : [];
    }
    return [];
  },
  dispatchEvent() {},
};

const document = {
  querySelectorAll(selector) {
    if (selector === 'select') return [];
    if (selector === '[role="listbox"]') return opened ? [listbox] : [];
    if (selector === 'button[aria-haspopup="listbox"], [role="combobox"], button[aria-expanded], button') {
      return [countryButton];
    }
    if (selector === '[role="option"], [role="menuitem"], li, button, [data-key], [data-value]') {
      return opened ? pages[visiblePage] : [countryButton];
    }
    return [];
  },
};

const location = { href: 'https://auth.openai.com/log-in?usernameKind=phone_number' };
const Date = { now: () => now };
class Event {
  constructor(type) {
    this.type = type;
  }
}

function isVisibleElement(el) { return Boolean(el); }
function isActionEnabled(el) { return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true'; }
function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}
function throwIfStopped() {}
function log() {}
async function humanPause() {}
function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === countryButton) opened = true;
  if (pages.flat().includes(target)) {
    countryButton.textContent = target.textContent;
    opened = false;
  }
}
async function sleep(ms) { now += ms; }

${extractFunction('dispatchSignupInputEvents')}
${extractFunction('normalizeSignupPhoneDigits')}
${extractFunction('normalizeSignupCountryLabel')}
${extractFunction('getSignupRegionDisplayName')}
${extractFunction('getSignupCountryOptionSearchText')}
${extractFunction('extractSignupDialCodeFromText')}
${extractConst('SIGNUP_COUNTRY_DIAL_CODE_ALIASES')}
${extractConst('SIGNUP_COUNTRY_LABEL_ALIASES')}
${extractConst('SIGNUP_DIAL_CODE_PREFIXES')}
${extractFunction('getSignupExpectedDialCodes')}
${extractFunction('getSignupPhoneDialCodeCandidates')}
${extractFunction('getSignupCountryDialCodes')}
${extractFunction('getSignupPreferredPhoneDialCode')}
${extractConst('SIGNUP_DIAL_CODE_PRIMARY_COUNTRY_TERMS')}
${extractFunction('getSignupPrimaryCountrySearchTermsForDialCode')}
${extractFunction('doesSignupOptionMatchSearchTerms')}
${extractFunction('canSignupCountryLabelMatchDialCode')}
${extractFunction('toSignupNationalPhoneNumber')}
${extractFunction('getSignupPhoneCountrySelect')}
${extractFunction('getSignupPhoneCountryButton')}
${extractFunction('getSignupCountryOptionText')}
${extractFunction('findSignupPhoneCountryOption')}
${extractFunction('getSignupCountryLabelSearchTerms')}
${extractFunction('doesSignupCountryTextMatchLabel')}
${extractFunction('getSignupPhoneCountryOptionCandidates')}
${extractFunction('getSignupPhoneCountryListbox')}
${extractFunction('scrollSignupPhoneCountryListbox')}
${extractFunction('waitForSignupPhoneCountryOption')}
${extractFunction('ensureSignupPhoneCountrySelected')}

return {
  async run() {
    const selection = await ensureSignupPhoneCountrySelected({
      phoneNumber: '212612345678',
      countryLabel: 'Western Sahara',
      step: 7,
    });
    return {
      selection,
      nationalNumber: toSignupNationalPhoneNumber('212612345678', selection.dialCode),
      clicks,
      scrollTop: listbox.scrollTop,
    };
  },
};
`)();

  const result = await api.run();

  assert.equal(result.selection.dialCode, '212');
  assert.equal(result.selection.countryText, '西撒哈拉 +(212)');
  assert.equal(result.nationalNumber, '612345678');
  assert.deepEqual(result.clicks, ['乌克兰 (+380)', '西撒哈拉 +(212)']);
  assert.equal(result.scrollTop > 0, true);
});

test('findSignupPhoneCountryOption prefers the requested country when countries share a dial code', () => {
  const api = new Function(`
function makeOption(text, value) {
  return {
    textContent: text,
    label: text,
    value,
    getAttribute(name) {
      if (name === 'data-value') return value;
      if (name === 'data-key') return value;
      return '';
    },
  };
}

${extractFunction('normalizeSignupPhoneDigits')}
${extractFunction('normalizeSignupCountryLabel')}
${extractFunction('getSignupRegionDisplayName')}
${extractFunction('getSignupCountryOptionSearchText')}
${extractFunction('extractSignupDialCodeFromText')}
${extractConst('SIGNUP_COUNTRY_DIAL_CODE_ALIASES')}
${extractConst('SIGNUP_COUNTRY_LABEL_ALIASES')}
${extractConst('SIGNUP_DIAL_CODE_PREFIXES')}
${extractFunction('getSignupExpectedDialCodes')}
${extractFunction('getSignupPhoneDialCodeCandidates')}
${extractFunction('getSignupCountryDialCodes')}
${extractFunction('getSignupPreferredPhoneDialCode')}
${extractConst('SIGNUP_DIAL_CODE_PRIMARY_COUNTRY_TERMS')}
${extractFunction('getSignupPrimaryCountrySearchTermsForDialCode')}
${extractFunction('doesSignupOptionMatchSearchTerms')}
${extractFunction('canSignupCountryLabelMatchDialCode')}
${extractFunction('getSignupCountryOptionText')}
${extractFunction('findSignupPhoneCountryOption')}
${extractFunction('getSignupCountryLabelSearchTerms')}

return {
  run() {
    return findSignupPhoneCountryOption([
      makeOption('摩洛哥 +(212)', 'MA'),
      makeOption('西撒哈拉 +(212)', 'EH'),
    ], {
      phoneNumber: '212612345678',
      countryLabel: 'Western Sahara',
    });
  },
};
`)();

  const result = api.run();

  assert.equal(result.text, '西撒哈拉 +(212)');
  assert.equal(result.dialCode, '212');
});

test('ensureSignupPhoneCountrySelected matches localized native select options by region code display name', async () => {
  const api = new Function(`
let now = 0;
const changes = [];

function makeOption(text, value) {
  return {
    textContent: text,
    label: text,
    value,
    getAttribute(name) {
      if (name === 'data-value') return value;
      return '';
    },
  };
}

const select = {
  value: 'US',
  disabled: false,
  options: [
    makeOption('美国 +(1)', 'US'),
    makeOption('英国 +(44)', 'GB'),
  ],
  dispatchEvent(event) {
    changes.push(event.type);
  },
};

const document = {
  querySelectorAll(selector) {
    if (selector === 'select') {
      return [select];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function throwIfStopped() {}
function log() {}
async function humanPause() {}
function simulateClick() {}
async function sleep(ms) {
  now += ms;
}

${extractFunction('dispatchSignupInputEvents')}
${extractFunction('normalizeSignupPhoneDigits')}
${extractFunction('normalizeSignupCountryLabel')}
${extractFunction('getSignupRegionDisplayName')}
${extractFunction('getSignupCountryOptionSearchText')}
${extractFunction('extractSignupDialCodeFromText')}
${extractConst('SIGNUP_COUNTRY_DIAL_CODE_ALIASES')}
${extractConst('SIGNUP_COUNTRY_LABEL_ALIASES')}
${extractConst('SIGNUP_DIAL_CODE_PREFIXES')}
${extractFunction('getSignupExpectedDialCodes')}
${extractFunction('getSignupPhoneDialCodeCandidates')}
${extractFunction('getSignupCountryDialCodes')}
${extractFunction('getSignupPreferredPhoneDialCode')}
${extractConst('SIGNUP_DIAL_CODE_PRIMARY_COUNTRY_TERMS')}
${extractFunction('getSignupPrimaryCountrySearchTermsForDialCode')}
${extractFunction('doesSignupOptionMatchSearchTerms')}
${extractFunction('canSignupCountryLabelMatchDialCode')}
${extractFunction('toSignupNationalPhoneNumber')}
${extractFunction('getSignupPhoneCountrySelect')}
${extractFunction('getSignupPhoneCountryButton')}
${extractFunction('getSignupCountryOptionText')}
${extractFunction('findSignupPhoneCountryOption')}
${extractFunction('getSignupCountryLabelSearchTerms')}
${extractFunction('doesSignupCountryTextMatchLabel')}
${extractFunction('getSignupPhoneCountryOptionCandidates')}
${extractFunction('getSignupPhoneCountryListbox')}
${extractFunction('scrollSignupPhoneCountryListbox')}
${extractFunction('waitForSignupPhoneCountryOption')}
${extractFunction('ensureSignupPhoneCountrySelected')}

return {
  async run() {
    const selection = await ensureSignupPhoneCountrySelected({
      phoneNumber: '7911123456',
      countryLabel: 'United Kingdom',
    });
    return {
      selection,
      selectValue: select.value,
      changes,
    };
  },
};
`)();

  const result = await api.run();

  assert.equal(result.selection.dialCode, '44');
  assert.equal(result.selection.countryText, '英国 +(44)');
  assert.equal(result.selectValue, 'GB');
  assert.deepEqual(result.changes, ['input', 'change']);
});

test('ensureSignupPhoneCountrySelected matches United Kingdom by dial code when the phone is national format', async () => {
  const api = new Function(`
let now = 0;
let opened = false;
const clicks = [];

const countryButton = {
  textContent: '美国 +(1)',
  disabled: false,
  getAttribute(name) {
    if (name === 'aria-haspopup') return 'listbox';
    return '';
  },
};

const ukOption = {
  textContent: '英国 +(44)',
  disabled: false,
  getAttribute() {
    return '';
  },
};

const document = {
  querySelectorAll(selector) {
    if (selector === 'select') {
      return [];
    }
    if (selector === 'button[aria-haspopup="listbox"], [role="combobox"], button[aria-expanded], button') {
      return [countryButton];
    }
    if (selector === '[role="option"], [role="menuitem"], li, button, [data-key], [data-value]') {
      return opened ? [ukOption] : [countryButton];
    }
    return [];
  },
};

const location = {
  href: 'https://auth.openai.com/log-in?usernameKind=phone_number',
};

const Date = {
  now() {
    return now;
  },
};

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function throwIfStopped() {}
function log() {}
async function humanPause() {}
function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === countryButton) opened = true;
  if (target === ukOption) countryButton.textContent = '英国 +(44)';
}
async function sleep(ms) {
  now += ms;
}

${extractFunction('dispatchSignupInputEvents')}
${extractFunction('normalizeSignupPhoneDigits')}
${extractFunction('normalizeSignupCountryLabel')}
${extractFunction('getSignupRegionDisplayName')}
${extractFunction('getSignupCountryOptionSearchText')}
${extractFunction('extractSignupDialCodeFromText')}
${extractConst('SIGNUP_COUNTRY_DIAL_CODE_ALIASES')}
${extractConst('SIGNUP_COUNTRY_LABEL_ALIASES')}
${extractConst('SIGNUP_DIAL_CODE_PREFIXES')}
${extractFunction('getSignupExpectedDialCodes')}
${extractFunction('getSignupPhoneDialCodeCandidates')}
${extractFunction('getSignupCountryDialCodes')}
${extractFunction('getSignupPreferredPhoneDialCode')}
${extractConst('SIGNUP_DIAL_CODE_PRIMARY_COUNTRY_TERMS')}
${extractFunction('getSignupPrimaryCountrySearchTermsForDialCode')}
${extractFunction('doesSignupOptionMatchSearchTerms')}
${extractFunction('canSignupCountryLabelMatchDialCode')}
${extractFunction('toSignupNationalPhoneNumber')}
${extractFunction('getSignupPhoneCountrySelect')}
${extractFunction('getSignupPhoneCountryButton')}
${extractFunction('getSignupCountryOptionText')}
${extractFunction('findSignupPhoneCountryOption')}
${extractFunction('getSignupCountryLabelSearchTerms')}
${extractFunction('doesSignupCountryTextMatchLabel')}
${extractFunction('getSignupPhoneCountryOptionCandidates')}
${extractFunction('getSignupPhoneCountryListbox')}
${extractFunction('scrollSignupPhoneCountryListbox')}
${extractFunction('waitForSignupPhoneCountryOption')}
${extractFunction('ensureSignupPhoneCountrySelected')}

return {
  async run() {
    const selection = await ensureSignupPhoneCountrySelected({
      phoneNumber: '7751491392',
      countryLabel: 'United Kingdom',
      step: 7,
    });
    return {
      selection,
      nationalNumber: toSignupNationalPhoneNumber('7751491392', selection.dialCode),
      clicks,
    };
  },
};
`)();

  const result = await api.run();

  assert.equal(result.selection.dialCode, '44');
  assert.equal(result.selection.countryText, '英国 +(44)');
  assert.equal(result.nationalNumber, '7751491392');
  assert.deepEqual(result.clicks, ['美国 +(1)', '英国 +(44)']);
});

test('getSignupEmailInput recognizes localized email placeholders in text inputs', () => {
  const api = new Function(`
const localizedEmailInput = {
  kind: 'localized-email',
  getAttribute(name) {
    if (name === 'placeholder') return '电子邮件地址';
    if (name === 'type') return 'text';
    return '';
  },
};

const document = {
  querySelector() {
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'input') {
      return [localizedEmailInput];
    }
    return [];
  },
};

${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}

function isVisibleElement(el) {
  return Boolean(el);
}

${extractFunction('getSignupEmailInput')}

return {
  run() {
    return getSignupEmailInput();
  },
};
`)();

  assert.equal(api.run()?.kind, 'localized-email');
});

test('getSignupPhoneInput recognizes English phone placeholders in text inputs', () => {
  const api = new Function(`
const localizedPhoneInput = {
  kind: 'localized-phone',
  getAttribute(name) {
    if (name === 'placeholder') return 'Phone number';
    if (name === 'type') return 'text';
    return '';
  },
};

const document = {
  querySelector() {
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'input') {
      return [localizedPhoneInput];
    }
    return [];
  },
};

${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}

function isVisibleElement(el) {
  return Boolean(el);
}

${extractFunction('getSignupPhoneInput')}

return {
  run() {
    return getSignupPhoneInput();
  },
};
`)();

  assert.equal(api.run()?.kind, 'localized-phone');
});

test('waitForSignupEntryState switches from signup options to phone mode when the page only exposes a phone button', async () => {
  const api = new Function(`
const clicks = [];
let phase = 'chooser';
let now = 0;

const phoneChoiceButton = {
  textContent: '',
  value: 'Phone number',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 220, height: 48 };
  },
};

const phoneInput = {
  kind: 'phone',
  getAttribute(name) {
    if (name === 'placeholder') return 'Phone number';
    if (name === 'type') return 'text';
    return '';
  },
};

const document = {
  querySelector(selector) {
    if (selector === SIGNUP_EMAIL_INPUT_SELECTOR) {
      return null;
    }
    if (selector === SIGNUP_PHONE_INPUT_SELECTOR) {
      return null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'button, a, [role="button"], [role="link"]') {
      return [];
    }
    if (selector === 'input[type="button"], input[type="submit"]') {
      return phase === 'chooser' ? [phoneChoiceButton] : [];
    }
    if (selector === '[tabindex]:not(body):not(html):not(input):not(select):not(textarea)') {
      return [];
    }
    if (selector === 'a, button, [role="button"], [role="link"]') {
      return [];
    }
    if (selector === 'input') {
      return phase === 'phone' ? [phoneInput] : [];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('SIGNUP_ENTRY_TRIGGER_PATTERN')}
${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}
${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}
${extractConst('SIGNUP_SWITCH_TO_EMAIL_PATTERN')}
${extractConst('SIGNUP_SWITCH_TO_PHONE_PATTERN')}
${extractConst('SIGNUP_SWITCH_ACTION_PATTERN')}
${extractConst('SIGNUP_EMAIL_ACTION_PATTERN')}
${extractConst('SIGNUP_PHONE_ACTION_PATTERN')}
${extractConst('SIGNUP_WORK_EMAIL_PATTERN')}

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function getSignupPasswordInput() {
  return null;
}

function isSignupPasswordPage() {
  return false;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function getSignupPasswordDisplayedEmail() {
  return '';
}

function throwIfStopped() {}

function log() {}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === phoneChoiceButton) {
    phase = 'phone';
  }
}

async function sleep(ms) {
  now += ms;
}

${extractFunction('getSignupEmailInput')}
${extractFunction('getSignupPhoneInput')}
${extractFunction('findSignupUseEmailTrigger')}
${extractFunction('findSignupUsePhoneTrigger')}
${extractFunction('getSignupEmailContinueButton')}
${extractFunction('findSignupEntryTrigger')}
${extractFunction('inspectSignupEntryState')}
${extractFunction('waitForSignupEntryState')}

return {
  async run() {
    return waitForSignupEntryState({ timeout: 5000, autoOpenEntry: true, preferPhone: true });
  },
  getClicks() {
    return clicks.slice();
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.state, 'phone_entry');
  assert.deepEqual(api.getClicks(), ['Phone number']);
});

test('waitForSignupEntryState recovers from ChatGPT home CTA before switching to phone mode', async () => {
  const api = new Function(`
const clicks = [];
let phase = 'home';
let now = 0;

const getStartedButton = {
  textContent: 'Get started',
  value: '',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 220, height: 48 };
  },
};

const phoneChoiceButton = {
  textContent: '',
  value: 'Phone number',
  disabled: false,
  getAttribute(name) {
    if (name === 'type') return 'button';
    return '';
  },
  getBoundingClientRect() {
    return { width: 220, height: 48 };
  },
};

const phoneInput = {
  kind: 'phone',
  getAttribute(name) {
    if (name === 'placeholder') return 'Phone number';
    if (name === 'type') return 'text';
    return '';
  },
};

const document = {
  querySelector(selector) {
    if (selector === SIGNUP_EMAIL_INPUT_SELECTOR) {
      return null;
    }
    if (selector === SIGNUP_PHONE_INPUT_SELECTOR) {
      return null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'button, a, [role="button"], [role="link"]') {
      return phase === 'home' ? [getStartedButton] : [];
    }
    if (selector === 'input[type="button"], input[type="submit"]') {
      return phase === 'chooser' ? [phoneChoiceButton] : [];
    }
    if (selector === '[tabindex]:not(body):not(html):not(input):not(select):not(textarea)') {
      return [];
    }
    if (selector === 'a, button, [role="button"], [role="link"]') {
      return phase === 'home' ? [getStartedButton] : [];
    }
    if (selector === 'input') {
      return phase === 'phone' ? [phoneInput] : [];
    }
    return [];
  },
};

const location = {
  href: 'https://chatgpt.com/',
};

const Date = {
  now() {
    return now;
  },
};

${extractConst('SIGNUP_ENTRY_TRIGGER_PATTERN')}
${extractConst('SIGNUP_EMAIL_INPUT_SELECTOR')}
${extractConst('SIGNUP_PHONE_INPUT_SELECTOR')}
${extractConst('SIGNUP_SWITCH_TO_EMAIL_PATTERN')}
${extractConst('SIGNUP_SWITCH_TO_PHONE_PATTERN')}
${extractConst('SIGNUP_SWITCH_ACTION_PATTERN')}
${extractConst('SIGNUP_EMAIL_ACTION_PATTERN')}
${extractConst('SIGNUP_PHONE_ACTION_PATTERN')}
${extractConst('SIGNUP_WORK_EMAIL_PATTERN')}

function isVisibleElement(el) {
  return Boolean(el);
}

function isActionEnabled(el) {
  return Boolean(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
}

function getActionText(el) {
  return [el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean)
    .join(' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

function getSignupPasswordInput() {
  return null;
}

function isSignupPasswordPage() {
  return false;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function getSignupPasswordDisplayedEmail() {
  return '';
}

function throwIfStopped() {}

function log() {}

function isLikelyLoggedInChatgptHomeUrl() {
  return true;
}

async function humanPause() {}

function simulateClick(target) {
  clicks.push(getActionText(target));
  if (target === getStartedButton) {
    phase = 'chooser';
  } else if (target === phoneChoiceButton) {
    phase = 'phone';
  }
}

async function sleep(ms) {
  now += ms;
}

async function dismissChatgptOnboardingPrompts() {
  if (phase === 'home') {
    simulateClick(getStartedButton);
    return { dismissedCount: 1 };
  }
  return { dismissedCount: 0 };
}

${extractFunction('getSignupEmailInput')}
${extractFunction('getSignupPhoneInput')}
${extractFunction('findSignupUseEmailTrigger')}
${extractFunction('findSignupUsePhoneTrigger')}
${extractFunction('getSignupEmailContinueButton')}
${extractFunction('findSignupEntryTrigger')}
${extractFunction('inspectSignupEntryState')}
${extractFunction('waitForSignupEntryState')}

return {
  async run() {
    return waitForSignupEntryState({ timeout: 5000, autoOpenEntry: true, preferPhone: true });
  },
  getClicks() {
    return clicks.slice();
  },
};
`)();

  const snapshot = await api.run();

  assert.equal(snapshot.state, 'phone_entry');
  assert.deepEqual(api.getClicks(), ['Get started', 'Phone number']);
});
