(function attachBackgroundStep5(root, factory) {
  root.MultiPageBackgroundStep5 = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createBackgroundStep5Module() {
  function createStep5Executor(deps = {}) {
    const {
      addLog,
      generateRandomBirthday,
      generateRandomName,
      sendToContentScript,
      sendToContentScriptResilient,
    } = deps;

    async function executeStep5() {
      const { firstName, lastName } = generateRandomName();
      const { year, month, day } = generateRandomBirthday();

      await addLog(`步骤 5：已生成姓名 ${firstName} ${lastName}，生日 ${year}-${month}-${day}`);

      const sendProfileCommand = typeof sendToContentScriptResilient === 'function'
        ? sendToContentScriptResilient
        : sendToContentScript;
      const result = await sendProfileCommand('signup-page', {
        type: 'EXECUTE_STEP',
        step: 5,
        source: 'background',
        payload: { firstName, lastName, year, month, day },
      }, {
        timeoutMs: 90000,
        responseTimeoutMs: 60000,
        retryDelayMs: 700,
        logMessage: '步骤 5：资料页内容脚本未就绪，正在等待页面恢复后继续填写...',
      });

      if (result?.error) {
        throw new Error(result.error);
      }
    }

    return { executeStep5 };
  }

  return { createStep5Executor };
});
