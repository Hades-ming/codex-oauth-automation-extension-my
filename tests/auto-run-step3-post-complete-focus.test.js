const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('background.js', 'utf8');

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

test('runAutoSequenceFromStep keeps going when the post-step3 tab activation fails', async () => {
  const api = new Function(`
const STEP_IDS = [3, 4];
const LAST_STEP_ID = 4;
const FINAL_OAUTH_CHAIN_START_STEP = 7;
const AUTO_STEP_DELAYS = { 3: 0, 4: 0 };
const chrome = {
  tabs: {
    async update() {
      throw new Error('Tabs cannot be edited right now (user may be dragging a tab).');
    },
  },
};

const events = {
  logs: [],
  steps: [],
};

async function addLog(message, level = 'info') {
  events.logs.push({ message, level });
}

async function ensureAutoEmailReady() {}
async function broadcastAutoRunStatus() {}
async function executeStepAndWait(step) {
  events.steps.push(step);
}
async function getTabId() {
  return 321;
}
async function getState() {
  return {
    stepStatuses: {},
  };
}
function isStepDoneStatus(status) {
  return status === 'completed' || status === 'manual_completed' || status === 'skipped';
}
function isStopError() {
  return false;
}
async function invalidateDownstreamAfterStepRestart() {}
function getLoginAuthStateLabel(state) {
  return state || 'unknown';
}
function getErrorMessage(error) {
  return error?.message || String(error || '');
}
async function getLoginAuthStateFromContent() {
  return { state: 'unknown', url: '' };
}

${extractFunction('isAddPhoneAuthFailure')}
${extractFunction('isAddPhoneAuthUrl')}
${extractFunction('isAddPhoneAuthState')}
${extractFunction('getPostStep6AutoRestartDecision')}
${extractFunction('runAutoSequenceFromStep')}

return {
  async run() {
    await runAutoSequenceFromStep(3, {
      targetRun: 1,
      totalRuns: 1,
      attemptRuns: 1,
      continued: false,
    });
    return events;
  },
};
`)();

  const events = await api.run();

  assert.deepEqual(events.steps, [3, 4]);
  assert.equal(
    events.logs.some(({ message }) => /步骤 3 完成后尝试激活认证页失败/.test(message)),
    true
  );
});
