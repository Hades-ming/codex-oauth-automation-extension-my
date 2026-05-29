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
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (char === '(') {
      parenDepth += 1;
    } else if (char === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) {
        signatureEnded = true;
      }
    } else if (char === '{' && signatureEnded) {
      braceStart = index;
      break;
    }
  }
  if (braceStart < 0) {
    throw new Error(`missing body for function ${name}`);
  }

  let depth = 0;
  let end = braceStart;
  for (; end < source.length; end += 1) {
    const char = source[end];
    if (char === '{') depth += 1;
    if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        end += 1;
        break;
      }
    }
  }

  return source.slice(start, end);
}

test('step 7 timeout recoverable result clicks retry before asking background to rerun', async () => {
  const api = new Function(`
const logs = [];
let recoverCalls = 0;

const location = {
  href: 'https://auth.openai.com/log-in',
};

function inspectLoginAuthState() {
  return {
    state: 'login_timeout_error_page',
    url: location.href,
  };
}

async function recoverCurrentAuthRetryPage() {
  recoverCalls += 1;
  return { recovered: true };
}

function throwIfStopped() {}
async function sleep() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

${extractFunction('createStep6SuccessResult')}
${extractFunction('createStep6RecoverableResult')}
${extractFunction('normalizeStep6Snapshot')}
${extractFunction('waitForKnownLoginAuthState')}
${extractFunction('createStep6LoginTimeoutRecoveryTransition')}
${extractFunction('createStep6LoginTimeoutRecoverableResult')}

return {
  async run() {
    return createStep6LoginTimeoutRecoverableResult(
      'login_timeout_error_page',
      { state: 'login_timeout_error_page', url: location.href },
      '当前页面处于登录超时报错页。'
    );
  },
  snapshot() {
    return { logs, recoverCalls };
  },
};
`)();

  const result = await api.run();
  const snapshot = api.snapshot();

  assert.equal(snapshot.recoverCalls, 1);
  assert.equal(result.step6Outcome, 'recoverable');
  assert.equal(result.reason, 'login_timeout_error_page');
  assert.equal(result.state, 'login_timeout_error_page');
  assert.equal(result.message, '当前页面处于登录超时报错页。');
});

test('step 7 timeout recovery transition continues from password page after retry succeeds', async () => {
  const api = new Function(`
const logs = [];
let recoverCalls = 0;
let currentState = 'login_timeout_error_page';

const location = {
  href: 'https://auth.openai.com/log-in',
};

function inspectLoginAuthState() {
  return {
    state: currentState,
    url: location.href,
  };
}

async function recoverCurrentAuthRetryPage() {
  recoverCalls += 1;
  currentState = 'password_page';
  return { recovered: true };
}

function throwIfStopped() {}
async function sleep() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

${extractFunction('createStep6SuccessResult')}
${extractFunction('createStep6RecoverableResult')}
${extractFunction('normalizeStep6Snapshot')}
${extractFunction('waitForKnownLoginAuthState')}
${extractFunction('createStep6LoginTimeoutRecoveryTransition')}

return {
  async run() {
    return createStep6LoginTimeoutRecoveryTransition(
      'login_timeout_error_page',
      { state: 'login_timeout_error_page', url: location.href },
      '当前页面处于登录超时报错页。',
      {
        via: 'login_timeout_initial_recovered',
      }
    );
  },
  snapshot() {
    return { logs, recoverCalls };
  },
};
`)();

  const result = await api.run();
  const snapshot = api.snapshot();

  assert.equal(snapshot.recoverCalls, 1);
  assert.equal(result.action, 'password');
  assert.equal(result.snapshot.state, 'password_page');
  assert.equal(snapshot.logs.some(({ message }) => /密码页/.test(message)), true);
});

test('step 7 entry resumes password flow after retry page recovery reaches password page', async () => {
  const api = new Function(`
const logs = [];
let recoverCalls = 0;
let currentState = 'login_timeout_error_page';

const location = {
  href: 'https://auth.openai.com/log-in',
};

function inspectLoginAuthState() {
  return {
    state: currentState,
    url: location.href,
  };
}

async function recoverCurrentAuthRetryPage() {
  recoverCalls += 1;
  currentState = 'password_page';
  return { recovered: true };
}

function throwIfStopped() {}
async function sleep() {}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function step6LoginFromPasswordPage(payload, snapshot) {
  return { branch: 'password', payload, snapshot };
}

async function step6LoginFromEmailPage(payload, snapshot) {
  return { branch: 'email', payload, snapshot };
}

async function finalizeStep6VerificationReady(options) {
  return { branch: 'verification', options };
}

function throwForStep6FatalState() {}

${extractFunction('createStep6SuccessResult')}
${extractFunction('createStep6RecoverableResult')}
${extractFunction('normalizeStep6Snapshot')}
${extractFunction('waitForKnownLoginAuthState')}
${extractFunction('createStep6LoginTimeoutRecoveryTransition')}
${extractFunction('step6_login')}

return {
  async run() {
    return step6_login({
      email: 'user@example.com',
      password: 'secret',
    });
  },
  snapshot() {
    return { logs, recoverCalls };
  },
};
`)();

  const result = await api.run();
  const snapshot = api.snapshot();

  assert.equal(snapshot.recoverCalls, 1);
  assert.equal(result.branch, 'password');
  assert.equal(result.snapshot.state, 'password_page');
  assert.equal(snapshot.logs.some(({ message }) => /密码页/.test(message)), true);
});

test('step 7 entry routes phone signup accounts through phone login on the OAuth page', async () => {
  const api = new Function(`
const logs = [];
let phoneLoginCalls = 0;

const location = {
  href: 'https://auth.openai.com/log-in',
};

async function waitForKnownLoginAuthState() {
  return {
    state: 'email_page',
    url: location.href,
  };
}

function normalizeStep6Snapshot(snapshot) {
  return snapshot;
}

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function step6LoginFromPhonePage(payload, snapshot) {
  phoneLoginCalls += 1;
  return { branch: 'phone', payload, snapshot };
}

async function step6LoginFromPasswordPage(payload, snapshot) {
  return { branch: 'password', payload, snapshot };
}

async function step6LoginFromEmailPage(payload, snapshot) {
  return { branch: 'email', payload, snapshot };
}

async function finalizeStep6VerificationReady(options) {
  return { branch: 'verification', options };
}

function throwForStep6FatalState() {}
function getLoginPhoneInput() { return null; }
function findSignupUsePhoneTrigger() { return { id: 'use-phone' }; }
function isActionEnabled() { return true; }

async function createStep6LoginTimeoutRecoveryTransition() {
  return { action: 'recoverable', result: { step6Outcome: 'recoverable' } };
}

${extractFunction('isPhoneOAuthLoginPayload')}
${extractFunction('step6RoutePhoneOAuthEmailPage')}
${extractFunction('step6_login')}

return {
  async run() {
    return step6_login({
      loginIdentifierType: 'phone',
      phoneNumber: '66950000001',
      password: 'secret',
      duckEmail: 'alias@duck.com',
    });
  },
  snapshot() {
    return { logs, phoneLoginCalls };
  },
};
`)();

  const result = await api.run();
  const snapshot = api.snapshot();

  assert.equal(result.branch, 'phone');
  assert.equal(result.payload.email, 'alias@duck.com');
  assert.equal(result.payload.phoneNumber, '66950000001');
  assert.equal(result.snapshot.state, 'email_page');
  assert.equal(snapshot.phoneLoginCalls, 1);
  assert.equal(snapshot.logs.some(({ message }) => /手机号.*登录 Codex/.test(message)), true);
});

test('step 7 generates Duck email only after phone password login reaches email setup page', async () => {
  const api = new Function(`
const logs = [];
let generatedEmailCalls = 0;

const location = {
  href: 'https://auth.openai.com/log-in/email',
};

async function waitForKnownLoginAuthState() {
  return {
    state: 'email_page',
    url: location.href,
  };
}

function normalizeStep6Snapshot(snapshot) {
  return snapshot;
}

function log(message, level = 'info') {
  logs.push({ message, level });
}

function getLoginPhoneInput() { return null; }
function findSignupUsePhoneTrigger() { return null; }
function isActionEnabled() { return true; }
function throwForStep6FatalState() {}

const chrome = {
  runtime: {
    async sendMessage(message) {
      if (message.type === 'FETCH_PHONE_OAUTH_DUCK_EMAIL') {
        generatedEmailCalls += 1;
        return { ok: true, email: 'late@duck.com', duckEmail: 'late@duck.com' };
      }
      throw new Error('unexpected message ' + message.type);
    },
  },
};

const SCRIPT_SOURCE = 'signup-page';

async function step6LoginFromPhonePage() {
  throw new Error('phone entry should not be used on the email setup page');
}

async function step6LoginFromPasswordPage() {
  throw new Error('password page should not be used');
}

async function step6LoginFromEmailPage(payload, snapshot) {
  return {
    step6Outcome: 'success',
    via: 'email_submit',
    email: payload.email,
    duckEmail: payload.duckEmail,
    snapshot,
  };
}

async function finalizeStep6VerificationReady() {
  throw new Error('finalize should not be called in this unit path');
}

async function createStep6LoginTimeoutRecoveryTransition() {
  return { action: 'recoverable', result: { step6Outcome: 'recoverable' } };
}

${extractFunction('fetchDeferredDuckEmailForPhoneOAuthLogin')}
${extractFunction('step6BindEmailAfterPhonePasswordLogin')}
${extractFunction('isPhoneOAuthLoginPayload')}
${extractFunction('step6HandleEmailPageAfterPhonePasswordLogin')}
${extractFunction('step6RoutePhoneOAuthEmailPage')}
${extractFunction('step6_login')}

return {
  async run() {
    return step6_login({
      loginIdentifierType: 'phone',
      phoneNumber: '66950000001',
      password: 'secret',
      deferDuckEmailGeneration: true,
    });
  },
  snapshot() {
    return { logs, generatedEmailCalls };
  },
};
`)();

  const result = await api.run();
  const snapshot = api.snapshot();

  assert.equal(result.email, 'late@duck.com');
  assert.equal(result.duckEmail, 'late@duck.com');
  assert.equal(snapshot.generatedEmailCalls, 1);
  assert.equal(snapshot.logs.some(({ message }) => /现在开始生成 Duck 邮箱/.test(message)), true);
});

test('step 7 phone login switches away from one-time code page instead of completing step 7', async () => {
  const api = new Function(`
const location = {
  href: 'https://auth.openai.com/email-verification',
};

async function waitForKnownLoginAuthState() {
  return {
    state: 'verification_page',
    url: location.href,
    passwordSwitchTrigger: { id: 'password-instead' },
  };
}

function normalizeStep6Snapshot(snapshot) {
  return snapshot;
}

function log() {}

async function step6SwitchPhoneVerificationToPasswordLogin(payload, snapshot) {
  return { branch: 'password_switch', payload, snapshot };
}

async function step6LoginFromPhonePage() {
  throw new Error('phone page should not be used when already on verification page');
}

async function step6LoginFromPasswordPage() {
  throw new Error('password page should be reached through switch helper');
}

async function step6LoginFromEmailPage() {
  throw new Error('email page should not be used');
}

async function finalizeStep6VerificationReady() {
  throw new Error('phone login verification page must not complete step 7');
}

function throwForStep6FatalState() {}

async function createStep6LoginTimeoutRecoveryTransition() {
  return { action: 'recoverable', result: { step6Outcome: 'recoverable' } };
}

${extractFunction('isPhoneOAuthLoginPayload')}
${extractFunction('step6RoutePhoneOAuthEmailPage')}
${extractFunction('step6_login')}

return {
  run() {
    return step6_login({
      loginIdentifierType: 'phone',
      phoneNumber: '66950000001',
      password: 'secret',
      duckEmail: 'alias@duck.com',
    });
  },
};
`)();

  const result = await api.run();

  assert.equal(result.branch, 'password_switch');
  assert.equal(result.payload.phoneNumber, '66950000001');
  assert.equal(result.payload.email, 'alias@duck.com');
  assert.equal(result.snapshot.passwordSwitchTrigger.id, 'password-instead');
});

test('step 7 finalize converts verification page that falls into retry page into recoverable result', async () => {
  const api = new Function(`
const logs = [];
let recoverCalls = 0;
let currentState = 'verification_page';

const location = {
  href: 'https://auth.openai.com/email-verification',
};

function inspectLoginAuthState() {
  return {
    state: currentState,
    url: location.href,
  };
}

async function recoverCurrentAuthRetryPage() {
  recoverCalls += 1;
  return { recovered: true };
}

async function sleep() {
  currentState = 'login_timeout_error_page';
}

function log(message, level = 'info') {
  logs.push({ message, level });
}

function throwIfStopped() {}

function getLoginAuthStateLabel(snapshot) {
  switch (snapshot?.state) {
    case 'verification_page':
      return '登录验证码页';
    case 'login_timeout_error_page':
      return '登录超时报错页';
    default:
      return '未知页面';
  }
}

${extractFunction('createStep6SuccessResult')}
${extractFunction('createStep6RecoverableResult')}
${extractFunction('normalizeStep6Snapshot')}
${extractFunction('waitForKnownLoginAuthState')}
${extractFunction('createStep6LoginTimeoutRecoveryTransition')}
${extractFunction('createStep6LoginTimeoutRecoverableResult')}
${extractFunction('finalizeStep6VerificationReady')}

return {
  async run() {
    return finalizeStep6VerificationReady({
      logLabel: '步骤 7 收尾',
      loginVerificationRequestedAt: 123,
      via: 'password_submit',
    });
  },
  snapshot() {
    return { logs, recoverCalls };
  },
};
`)();

  const result = await api.run();
  const snapshot = api.snapshot();

  assert.equal(snapshot.recoverCalls, 1);
  assert.equal(result.step6Outcome, 'recoverable');
  assert.equal(result.reason, 'login_timeout_error_page');
  assert.equal(result.state, 'login_timeout_error_page');
  assert.equal(result.message, '登录验证码页面准备就绪前进入登录超时报错页。');
});

test('waitForLoginVerificationPageReady reports login timeout page without step8 restart prefix', async () => {
  const api = new Function(`
const location = {
  href: 'https://auth.openai.com/email-verification',
};

function inspectLoginAuthState() {
  return {
    state: 'login_timeout_error_page',
    url: location.href,
  };
}

function throwIfStopped() {}
async function sleep() {}

function getLoginAuthStateLabel(snapshot) {
  return snapshot?.state === 'login_timeout_error_page' ? '登录超时报错页' : '未知页面';
}

${extractFunction('waitForLoginVerificationPageReady')}

return {
  run() {
    return waitForLoginVerificationPageReady(10);
  },
};
`)();

  await assert.rejects(
    () => api.run(),
    /当前未进入登录验证码页面，请先重新完成步骤 7。当前状态：登录超时报错页。URL: https:\/\/auth\.openai\.com\/email-verification/
  );
});
