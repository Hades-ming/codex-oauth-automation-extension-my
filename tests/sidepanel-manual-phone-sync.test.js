const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('sidepanel/sidepanel.js', 'utf8');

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

test('syncRuntimePhoneStateForManualPhoneFlow persists the unsaved phone before manual step 7', async () => {
  const api = new Function(`
let latestState = {
  signupIdentifierType: null,
  phoneNumber: null,
};
const inputPhoneVerificationEnabled = { checked: false };
const inputCurrentPhone = { value: ' +66 950-000-001 ' };
const savedPhones = [];

async function setRuntimePhoneState(phoneNumber) {
  const normalized = String(phoneNumber || '').replace(/[^\\d+]/g, '').trim() || null;
  savedPhones.push(normalized);
  latestState = {
    ...latestState,
    phoneNumber: normalized,
    signupIdentifierType: normalized ? 'phone' : null,
  };
  return normalized;
}

${extractFunction('isPhoneSignupFlowActive')}
${extractFunction('syncRuntimePhoneStateForManualPhoneFlow')}

return {
  async run() {
    return syncRuntimePhoneStateForManualPhoneFlow(7, latestState);
  },
  getLatestState() {
    return latestState;
  },
  getSavedPhones() {
    return savedPhones.slice();
  },
};
`)();

  const phoneNumber = await api.run();

  assert.equal(phoneNumber, '+66950000001');
  assert.deepStrictEqual(api.getSavedPhones(), ['+66950000001']);
  assert.deepStrictEqual(api.getLatestState(), {
    signupIdentifierType: 'phone',
    phoneNumber: '+66950000001',
  });
});
