const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('background/auto-run-controller.js', 'utf8');
const globalScope = {};
const api = new Function('self', `${source}; return self.MultiPageBackgroundAutoRunController;`)(globalScope);

function createHarness(stateOverrides = {}) {
  const events = {
    logs: [],
    persistedPlans: [],
  };

  let currentState = {
    autoRunDelayEnabled: false,
    autoRunDelayMinutes: 30,
    autoRunFallbackThreadIntervalMinutes: 0,
    ...stateOverrides,
  };

  const runtime = {
    state: {
      autoRunActive: true,
      autoRunCurrentRun: 1,
      autoRunTotalRuns: 3,
      autoRunAttemptRun: 1,
      autoRunSessionId: 77,
    },
    get() {
      return { ...this.state };
    },
    set(updates = {}) {
      this.state = { ...this.state, ...updates };
    },
  };

  const controller = api.createAutoRunController({
    addLog: async (message, level = 'info') => {
      events.logs.push({ message, level });
    },
    AUTO_RUN_MAX_RETRIES_PER_ROUND: 3,
    AUTO_RUN_RETRY_DELAY_MS: 3000,
    AUTO_RUN_TIMER_KIND_BEFORE_RETRY: 'before_retry',
    AUTO_RUN_TIMER_KIND_BETWEEN_ROUNDS: 'between_rounds',
    broadcastAutoRunStatus: async () => {},
    broadcastStopToContentScripts: async () => {},
    cancelPendingCommands: () => {},
    clearStopRequest: () => {},
    createAutoRunSessionId: () => 1,
    getAutoRunStatusPayload: () => ({}),
    getErrorMessage: (error) => error?.message || String(error || ''),
    getFirstUnfinishedStep: () => 1,
    getPendingAutoRunTimerPlan: () => null,
    getRunningSteps: () => [],
    getState: async () => ({ ...currentState }),
    getStopRequested: () => false,
    hasSavedProgress: () => false,
    isAddPhoneAuthFailure: () => false,
    isRestartCurrentAttemptError: () => false,
    isSignupUserAlreadyExistsFailure: () => false,
    isStopError: () => false,
    launchAutoRunTimerPlan: async () => false,
    normalizeAutoRunDelayMinutes: (value) => {
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) {
        return 30;
      }
      return Math.max(1, Math.floor(numeric));
    },
    normalizeAutoRunFallbackThreadIntervalMinutes: (value) => Math.max(0, Math.floor(Number(value) || 0)),
    persistAutoRunTimerPlan: async (plan, extraState = {}) => {
      events.persistedPlans.push({ plan, extraState });
      currentState = {
        ...currentState,
        autoRunTimerPlan: plan,
        ...extraState,
      };
      return plan;
    },
    resetState: async () => {},
    runAutoSequenceFromStep: async () => {},
    runtime,
    setState: async (updates = {}) => {
      currentState = {
        ...currentState,
        ...updates,
      };
    },
    sleepWithStop: async () => {},
    throwIfAutoRunSessionStopped: () => {},
    waitForRunningStepsToFinish: async () => currentState,
    throwIfStopped: () => {},
    chrome: {
      runtime: {
        sendMessage() {
          return Promise.resolve();
        },
      },
    },
  });

  return { controller, events, runtime };
}

test('waitBetweenAutoRunRounds 在开启自动延迟时，每轮之间优先使用自动延迟配置', async () => {
  const harness = createHarness({
    autoRunDelayEnabled: true,
    autoRunDelayMinutes: 7,
    autoRunFallbackThreadIntervalMinutes: 0,
  });
  const originalNow = Date.now;
  Date.now = () => 1_000_000;

  try {
    const parked = await harness.controller.waitBetweenAutoRunRounds(1, 3, { status: 'success' }, {
      autoRunSkipFailures: false,
      roundSummaries: [{ round: 1, status: 'success', attempts: 1, failureReasons: [], finalFailureReason: '' }],
    });

    assert.equal(parked, true);
    assert.equal(harness.events.persistedPlans.length, 1);
    assert.equal(harness.events.persistedPlans[0].plan.fireAt, 1_420_000);
    assert.equal(harness.events.persistedPlans[0].plan.countdownTitle, '自动延迟中');
    assert.equal(harness.events.persistedPlans[0].plan.countdownNote, '第 2/3 轮即将开始');
    assert.match(harness.events.logs[0].message, /自动延迟：第 1\/3 轮已完成，等待 7 分钟后开始下一轮。/);
    assert.equal(harness.runtime.state.autoRunActive, false);
  } finally {
    Date.now = originalNow;
  }
});

test('waitBetweenAutoRunRounds 在未开启自动延迟时，继续回退到线程间隔配置', async () => {
  const harness = createHarness({
    autoRunDelayEnabled: false,
    autoRunDelayMinutes: 12,
    autoRunFallbackThreadIntervalMinutes: 9,
  });
  const originalNow = Date.now;
  Date.now = () => 2_000_000;

  try {
    const parked = await harness.controller.waitBetweenAutoRunRounds(2, 4, { status: 'failed' }, {
      autoRunSkipFailures: true,
      roundSummaries: [{ round: 2, status: 'failed', attempts: 2, failureReasons: ['x'], finalFailureReason: 'x' }],
    });

    assert.equal(parked, true);
    assert.equal(harness.events.persistedPlans.length, 1);
    assert.equal(harness.events.persistedPlans[0].plan.fireAt, 2_540_000);
    assert.equal(harness.events.persistedPlans[0].plan.countdownTitle, '线程间隔中');
    assert.match(harness.events.logs[0].message, /线程间隔：第 2\/4 轮已失败，等待 9 分钟后开始下一轮。/);
    assert.equal(harness.runtime.state.autoRunActive, false);
  } finally {
    Date.now = originalNow;
  }
});
