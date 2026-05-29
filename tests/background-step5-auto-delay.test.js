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

function extractConst(name) {
  const pattern = new RegExp(`const\\s+${name}\\s*=\\s*[\\s\\S]*?;`);
  const match = source.match(pattern);
  if (!match) {
    throw new Error(`missing const ${name}`);
  }
  return match[0];
}

test('executeStepAndWait waits 5 seconds after step 5 completes before continuing', async () => {
  const api = new Function(`
const calls = [];

${extractConst('STEP5_POST_COMPLETE_DELAY_MS')}

const AUTO_RUN_BACKGROUND_COMPLETED_STEPS = new Set();

function throwIfStopped() {}

function normalizeAutoStepDelaySeconds() {
  return 0;
}

async function getState() {
  return {};
}

async function addLog(message, level = 'info') {
  calls.push({ type: 'log', message, level });
}

async function executeStep(step) {
  calls.push({ type: 'execute', step });
}

function doesStepUseCompletionSignal() {
  return false;
}

async function getTabId(tabKey) {
  calls.push({ type: 'getTabId', tabKey });
  return 321;
}

async function waitForTabStableComplete(tabId, options) {
  calls.push({ type: 'waitForTabStableComplete', tabId, options });
}

async function sleepWithStop(ms) {
  calls.push({ type: 'sleepWithStop', ms });
}

${extractFunction('executeStepAndWait')}

return {
  async run() {
    await executeStepAndWait(5, 0);
  },
  getCalls() {
    return calls.slice();
  },
};
`)();

  await api.run();

  const calls = api.getCalls();
  assert.equal(calls.some((entry) => entry.type === 'execute' && entry.step === 5), true);
  assert.equal(calls.some((entry) => entry.type === 'waitForTabStableComplete' && entry.tabId === 321), true);
  assert.equal(calls.some((entry) => entry.type === 'sleepWithStop' && entry.ms === 5000), true);

  const stableIndex = calls.findIndex((entry) => entry.type === 'waitForTabStableComplete');
  const delayIndex = calls.findIndex((entry) => entry.type === 'sleepWithStop' && entry.ms === 5000);
  assert.notEqual(stableIndex, -1);
  assert.notEqual(delayIndex, -1);
  assert.ok(delayIndex > stableIndex);
});
