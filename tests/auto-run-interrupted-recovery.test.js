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

test('restoreInterruptedAutoRunIfNeeded 从第一个未完成步骤恢复自动运行', async () => {
  const api = new Function(`
const STEP_IDS = [1, 2, 3, 4, 5];
const DEFAULT_STATE = {
  stepStatuses: {
    1: 'pending',
    2: 'pending',
    3: 'pending',
    4: 'pending',
    5: 'pending',
  },
};
let autoRunActive = false;
let autoRunRecoveryLaunching = false;
const events = {
  logs: [],
  starts: [],
};

async function addLog(message, level = 'info') {
  events.logs.push({ message, level });
}

async function getState() {
  return {
    autoRunning: true,
    autoRunPhase: 'running',
    stepStatuses: {
      1: 'completed',
      2: 'completed',
      3: 'completed',
      4: 'pending',
      5: 'pending',
    },
    autoRunTotalRuns: 3,
    autoRunCurrentRun: 2,
    autoRunAttemptRun: 1,
    autoRunSessionId: 77,
    autoRunSkipFailures: true,
    autoRunRoundSummaries: [{ round: 1, status: 'success' }],
  };
}

function normalizeAutoRunSessionId(value) {
  const normalized = Math.floor(Number(value) || 0);
  return normalized > 0 ? normalized : 0;
}

function startAutoRunLoop(totalRuns, options = {}) {
  events.starts.push({ totalRuns, options });
}

${extractFunction('isStepDoneStatus')}
${extractFunction('getFirstUnfinishedStep')}
${extractFunction('isRecoverableInterruptedAutoRunPhase')}
${extractFunction('restoreInterruptedAutoRunIfNeeded')}

return {
  async run() {
    const resumed = await restoreInterruptedAutoRunIfNeeded();
    return { resumed, events };
  },
};
`)();

  const { resumed, events } = await api.run();

  assert.equal(resumed, true);
  assert.deepEqual(events.starts, [{
    totalRuns: 3,
    options: {
      autoRunSessionId: 77,
      autoRunSkipFailures: true,
      mode: 'continue',
      resumeCurrentRun: 2,
      resumeAttemptRun: 1,
      resumeRoundSummaries: [{ round: 1, status: 'success' }],
    },
  }]);
  assert.equal(
    events.logs.some(({ message, level }) => level === 'warn' && /从步骤 4 恢复第 2\/3 轮/.test(message)),
    true
  );
});

test('notifyStepComplete 在后台上下文丢失时会触发自动恢复', async () => {
  const api = new Function(`
const stepWaiters = new Map();
let autoRunActive = false;
const LOG_PREFIX = '[test]';
const recoverCalls = [];

function doesStepUseCompletionSignal(step) {
  return step === 3;
}

async function addLog() {}

function restoreInterruptedAutoRunIfNeeded(options = {}) {
  recoverCalls.push(options);
  return Promise.resolve(true);
}

${extractFunction('notifyStepComplete')}

return {
  run() {
    notifyStepComplete(3, { ok: true });
    return recoverCalls;
  },
};
`)();

  const recoverCalls = api.run();
  assert.deepEqual(recoverCalls, [{
    logMessage: '自动运行：步骤 3 已完成，但后台自动流程上下文已丢失，正在按最新进度恢复后续步骤。',
  }]);
});
