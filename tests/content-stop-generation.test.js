const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const utilsSource = fs.readFileSync('content/utils.js', 'utf8');
const signupPageSource = fs.readFileSync('content/signup-page.js', 'utf8');

function extractFunction(source, name) {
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

test('content utils sleep aborts when a newer command generation starts', async () => {
  const api = new Function(`
let flowStopped = false;
let flowStopGeneration = 0;
const STOP_ERROR_MESSAGE = '流程已被用户停止。';
${extractFunction(utilsSource, 'resetStopState')}
${extractFunction(utilsSource, 'captureStopGeneration')}
${extractFunction(utilsSource, 'throwIfStopped')}
${extractFunction(utilsSource, 'sleep')}
return {
  resetStopState,
  sleep,
};
`)();

  api.resetStopState();
  const pendingSleep = api.sleep(80);
  await new Promise((resolve) => setTimeout(resolve, 10));
  api.resetStopState();

  await assert.rejects(
    pendingSleep,
    /流程已被用户停止。/
  );
});

test('signup deferred action ignores stale work from an older command generation', async () => {
  const api = new Function(`
let currentGeneration = 1;
const STOP_ERROR_MESSAGE = '流程已被用户停止。';
const executed = [];
const window = { setTimeout };
const console = { error() {} };
function captureStopGeneration() {
  return currentGeneration;
}
function isStopError(error) {
  return (error?.message || String(error || '')) === STOP_ERROR_MESSAGE;
}
function throwIfStopped(expectedGeneration = null) {
  if (Number.isInteger(expectedGeneration) && expectedGeneration !== currentGeneration) {
    throw new Error(STOP_ERROR_MESSAGE);
  }
}
${extractFunction(signupPageSource, 'scheduleSignupDeferredAction')}
return {
  scheduleSignupDeferredAction,
  setGeneration(value) {
    currentGeneration = value;
  },
  snapshot() {
    return [...executed];
  },
  markExecuted(value) {
    executed.push(value);
  },
};
`)();

  api.scheduleSignupDeferredAction(() => {
    api.markExecuted('ran');
  }, 5, 'test');

  api.setGeneration(2);
  await new Promise((resolve) => setTimeout(resolve, 30));

  assert.deepStrictEqual(api.snapshot(), []);
});
