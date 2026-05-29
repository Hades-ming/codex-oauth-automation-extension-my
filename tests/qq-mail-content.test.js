const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('content/qq-mail.js', 'utf8');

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

test('extractVerificationCode matches the newer log-in mail body format', () => {
  const api = new Function(`
${extractFunction('extractVerificationCode')}
return { extractVerificationCode };
`)();

  const bodyText = 'ChatGPT Log-in Code\\nIf that was you, enter this code:\\n\\n982219';
  assert.equal(api.extractVerificationCode(bodyText), '982219');
});

test('handlePollEmail opens the QQ mail body when the list preview does not contain the code', async () => {
  const api = new Function(`
let openCalls = 0;
const logs = [];
const seenCodes = new Set();
const item = { id: 'mail-1' };

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function waitForElement() {
  return true;
}

async function sleep() {}

async function refreshInbox() {}

function normalizeText(value) {
  return String(value || '').replace(/\\s+/g, ' ').trim();
}

function normalizeMinuteTimestamp(timestamp) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
  const date = new Date(timestamp);
  date.setSeconds(0, 0);
  return date.getTime();
}

function findMailItems() {
  return [item];
}

function getCurrentMailIds() {
  return new Set(['mail-1']);
}

function getMailItemId() {
  return 'mail-1';
}

function getMailTimestamp() {
  return new Date('2026-05-18T10:05:00+08:00').getTime();
}

function getMailSenderText() {
  return 'OpenAI';
}

function getMailSubjectText() {
  return 'OpenAI verification email';
}

function getMailDigestText() {
  return 'Please open the message to continue';
}

function getMailRowText() {
  return 'OpenAI verification email Please open the message to continue';
}

async function openMailAndGetMessageText(_item, options = {}) {
  openCalls += 1;
  return 'Your verification code is 654321 for ' + (options.targetEmail || 'user@example.com');
}

async function persistSeenCodes() {}

${extractFunction('extractVerificationCode')}
${extractFunction('handlePollEmail')}

return {
  async run(payload) {
    return handlePollEmail(4, payload);
  },
  getOpenCalls() {
    return openCalls;
  },
  getLogs() {
    return logs.slice();
  },
};
`)();

  const result = await api.run({
    senderFilters: ['openai'],
    subjectFilters: ['verify', 'verification', 'code'],
    targetEmail: 'demo@qq.com',
    maxAttempts: 1,
    intervalMs: 3000,
    excludeCodes: [],
    filterAfterTimestamp: new Date('2026-05-18T10:00:00+08:00').getTime(),
  });

  assert.deepStrictEqual(result, {
    ok: true,
    code: '654321',
    emailTimestamp: result.emailTimestamp,
    mailId: 'mail-1',
  });
  assert.equal(typeof result.emailTimestamp, 'number');
  assert.equal(api.getOpenCalls(), 1);
  assert.equal(api.getLogs().some(({ message }) => /时间窗口命中邮件正文/.test(message)), true);
});

test('handlePollEmail skips an explicitly old QQ mail and keeps waiting', async () => {
  const api = new Function(`
let refreshCalls = 0;
const logs = [];
const seenCodes = new Set();
const oldItem = { id: 'old-mail' };

function log(message, level = 'info') {
  logs.push({ message, level });
}

async function waitForElement() {
  return true;
}

async function sleep() {}

async function refreshInbox() {
  refreshCalls += 1;
}

function normalizeText(value) {
  return String(value || '').replace(/\\s+/g, ' ').trim();
}

function normalizeMinuteTimestamp(timestamp) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
  const date = new Date(timestamp);
  date.setSeconds(0, 0);
  return date.getTime();
}

function findMailItems() {
  return [oldItem];
}

function getCurrentMailIds() {
  return new Set();
}

function getMailItemId() {
  return 'old-mail';
}

function getMailTimestamp() {
  return new Date('2026-05-18T09:30:00+08:00').getTime();
}

function getMailSenderText() {
  return 'OpenAI';
}

function getMailSubjectText() {
  return 'OpenAI verification code 111111';
}

function getMailDigestText() {
  return 'Your verification code is 111111';
}

function getMailRowText() {
  return 'OpenAI verification code 111111';
}

async function openMailAndGetMessageText() {
  throw new Error('should not open explicitly old mail');
}

async function persistSeenCodes() {}

${extractFunction('extractVerificationCode')}
${extractFunction('handlePollEmail')}

return {
  async run(payload) {
    try {
      return await handlePollEmail(8, payload);
    } catch (error) {
      return { error: error.message };
    }
  },
  getRefreshCalls() {
    return refreshCalls;
  },
};
`)();

  const result = await api.run({
    senderFilters: ['openai'],
    subjectFilters: ['verify', 'verification', 'code'],
    maxAttempts: 2,
    intervalMs: 3000,
    excludeCodes: [],
    filterAfterTimestamp: new Date('2026-05-18T10:00:00+08:00').getTime(),
  });

  assert.match(result.error, /仍未找到新的匹配邮件/);
  assert.equal(api.getRefreshCalls(), 1);
});
