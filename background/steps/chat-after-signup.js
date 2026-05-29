(function attachBackgroundStepChatAfterSignup(root, factory) {
  root.MultiPageBackgroundStepChatAfterSignup = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createBackgroundStepChatAfterSignupModule() {
  const SANDBOX_CHAT_MESSAGE_SETS = [
    [
      '请用一句话给我一个今天适合做的小练习。',
      '把这个练习改得更轻松一点。',
      '再给我一个 10 字以内的标题。',
    ],
    [
      '推荐一个适合午后休息时思考的小问题。',
      '请换一种更口语化的表达。',
      '用一句话总结重点。',
    ],
    [
      '给我一个简单的英文短句，并附中文意思。',
      '把这个短句改成更自然的日常说法。',
      '再给一个类似例句。',
    ],
    [
      '请提出一个适合测试聊天功能的轻量问题。',
      '继续追问一个相关但不同的问题。',
      '最后用一句话收束。',
    ],
  ];

  function pickSandboxChatMessages() {
    const index = Math.floor(Math.random() * SANDBOX_CHAT_MESSAGE_SETS.length);
    return [...SANDBOX_CHAT_MESSAGE_SETS[index]];
  }

  function createStepChatAfterSignupExecutor(deps = {}) {
    const {
      addLog,
      completeStepFromBackground,
      ensureContentScriptReadyOnTab,
      reuseOrCreateTab,
      sendToContentScriptResilient,
      SIGNUP_ENTRY_URL,
      SIGNUP_PAGE_INJECT_FILES,
    } = deps;

    async function executeStepChatAfterSignup() {
      await addLog('步骤 11：正在打开注册后的网页端聊天页面...', 'info');
      const tabId = await reuseOrCreateTab('signup-page', SIGNUP_ENTRY_URL, {
        inject: SIGNUP_PAGE_INJECT_FILES,
        injectSource: 'signup-page',
      });
      await ensureContentScriptReadyOnTab('signup-page', tabId, {
        inject: SIGNUP_PAGE_INJECT_FILES,
        injectSource: 'signup-page',
        timeoutMs: 45000,
        retryDelayMs: 900,
        logMessage: '步骤 11：聊天页内容脚本未就绪，正在等待页面恢复...',
      });

      // 这里的消息只用于本地沙箱暖流程，避免把发送内容散落在内容脚本里。
      const messages = pickSandboxChatMessages();
      const result = await sendToContentScriptResilient('signup-page', {
        type: 'RUN_SANDBOX_CHAT_MESSAGES',
        step: 11,
        source: 'background',
        payload: {
          messages,
          minResponseWaitMs: 10000,
          responseTimeoutMs: 120000,
        },
      }, {
        timeoutMs: 300000,
        responseTimeoutMs: 300000,
        retryDelayMs: 800,
        logMessage: '步骤 11：网页端聊天页面正在切换，等待输入框可用...',
      });

      if (result?.error) {
        throw new Error(result.error);
      }

      await completeStepFromBackground(11, {
        chatMessageCount: result?.sentCount || messages.length,
      });
    }

    return { executeStepChatAfterSignup };
  }

  return { createStepChatAfterSignupExecutor };
});
