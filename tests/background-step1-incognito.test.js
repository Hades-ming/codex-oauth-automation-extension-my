const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('background/steps/open-chatgpt.js', 'utf8');
const globalScope = {};
const api = new Function('self', `${source}; return self.MultiPageBackgroundStep1;`)(globalScope);

test('step 1 opens ChatGPT inside an incognito window', async () => {
  const openCalls = [];
  const completed = [];
  const logs = [];

  const executor = api.createStep1Executor({
    addLog: async (message, level = 'info') => {
      logs.push({ message, level });
    },
    chrome: {},
    completeStepFromBackground: async (step, payload) => {
      completed.push({ step, payload });
    },
    openSignupEntryTab: async (...args) => {
      openCalls.push(args);
    },
  });

  await executor.executeStep1();

  assert.deepStrictEqual(openCalls, [
    [1, { preferIncognitoWindow: true }],
  ]);
  assert.deepStrictEqual(completed, [
    { step: 1, payload: {} },
  ]);
  assert.equal(logs.some(({ message }) => /无痕窗口/.test(message)), true);
});
