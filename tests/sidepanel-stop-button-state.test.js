const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const sidepanelSource = fs.readFileSync('sidepanel/sidepanel.js', 'utf8');

function extractFunction(name) {
  const markers = [`async function ${name}(`, `function ${name}(`];
  const start = markers
    .map((marker) => sidepanelSource.indexOf(marker))
    .find((index) => index >= 0);
  if (start < 0) {
    throw new Error(`missing function ${name}`);
  }

  let parenDepth = 0;
  let signatureEnded = false;
  let braceStart = -1;
  for (let i = start; i < sidepanelSource.length; i += 1) {
    const ch = sidepanelSource[i];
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
  for (; end < sidepanelSource.length; end += 1) {
    const ch = sidepanelSource[end];
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        end += 1;
        break;
      }
    }
  }

  return sidepanelSource.slice(start, end);
}

test('sidepanel stop button keeps emergency-stop availability for unfinished progress', () => {
  const api = new Function(`
const STEP_IDS = [1, 2, 3, 4];
const STEP_DEFAULT_STATUSES = Object.fromEntries(STEP_IDS.map((step) => [step, 'pending']));
let latestState = { stepStatuses: {} };

${extractFunction('isDoneStatus')}
${extractFunction('hasInterruptibleProgress')}

return {
  run(state) {
    latestState = state;
    return hasInterruptibleProgress();
  },
};
`)();

  assert.equal(api.run({ stepStatuses: {} }), false);
  assert.equal(api.run({ stepStatuses: { 1: 'completed', 2: 'completed', 3: 'completed', 4: 'completed' } }), false);
  assert.equal(api.run({ stepStatuses: { 1: 'completed', 2: 'failed' } }), true);
  assert.equal(api.run({ stepStatuses: { 1: 'completed', 2: 'stopped' } }), true);
});

test('updateButtonStates uses unfinished progress to keep stop button available', () => {
  assert.match(
    sidepanelSource,
    /updateStopButtonState\(\s*[\s\S]*hasInterruptibleProgress\(\)\s*\);/
  );
});
