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

function createHarness(initialState) {
  return new Function(`
const AUTO_STEP_DELAYS = { 1: 0, 2: 0, 3: 0, 4: 0 };
const STEP_IDS = [1, 2, 3, 4];
const LAST_STEP_ID = 4;
const chrome = {
  tabs: {
    update: async () => {},
  },
};
let currentState = ${JSON.stringify(initialState)};
const events = {
  emailReadyCalls: 0,
  steps: [],
};

async function addLog() {}
async function broadcastAutoRunStatus() {}

async function ensureAutoEmailReady() {
  events.emailReadyCalls += 1;
  return currentState.email || 'alias@example.com';
}

async function getState() {
  return currentState;
}

async function setState(updates) {
  currentState = {
    ...currentState,
    ...updates,
    stepStatuses: updates.stepStatuses ? { ...updates.stepStatuses } : currentState.stepStatuses,
  };
}

function isStopError(error) {
  return (error?.message || String(error || '')) === '流程已被用户停止。';
}

function isStepDoneStatus(status) {
  return status === 'completed' || status === 'manual_completed' || status === 'skipped';
}

async function executeStepAndWait(step) {
  events.steps.push(step);
  currentState = {
    ...currentState,
    stepStatuses: {
      ...(currentState.stepStatuses || {}),
      [step]: 'completed',
    },
  };
}

async function getTabId() {
  return null;
}

function getErrorMessage(error) {
  return error?.message || String(error || '');
}

${extractFunction('runAutoSequenceFromStep')}

return {
  async run() {
    await runAutoSequenceFromStep(1, {
      targetRun: 1,
      totalRuns: 1,
      attemptRuns: 1,
    });
    return events;
  },
};
`)();
}

test('auto-run skips DuckDuckGo email preparation before step 2 when phone verification is enabled', async () => {
  const harness = createHarness({
    phoneVerificationEnabled: true,
    signupIdentifierType: null,
    stepStatuses: {},
  });

  const events = await harness.run();

  assert.equal(events.emailReadyCalls, 0);
  assert.deepEqual(events.steps, [1, 2, 3, 4]);
});

test('auto-run still prepares email before step 2 for the normal email signup flow', async () => {
  const harness = createHarness({
    phoneVerificationEnabled: false,
    signupIdentifierType: null,
    stepStatuses: {},
  });

  const events = await harness.run();

  assert.equal(events.emailReadyCalls, 1);
  assert.deepEqual(events.steps, [1, 2, 3, 4]);
});
