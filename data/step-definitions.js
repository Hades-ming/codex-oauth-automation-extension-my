(function attachStepDefinitions(root, factory) {
  root.MultiPageStepDefinitions = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createStepDefinitionsModule() {
  const STEP_DEFINITIONS = [
    { id: 1, order: 10, key: 'open-chatgpt', title: '打开注册入口', displayNumber: '1' },
    { id: 2, order: 20, key: 'submit-signup-email', title: '提交注册手机号', displayNumber: '2' },
    { id: 3, order: 30, key: 'fill-password', title: '设置账号密码', displayNumber: '3' },
    { id: 4, order: 40, key: 'fetch-signup-code', title: '提交注册短信验证码', displayNumber: '4' },
    { id: 5, order: 50, key: 'fill-profile', title: '填写账号资料', displayNumber: '5' },
    { id: 11, order: 55, key: 'chat-after-signup', title: '注册完成后检查', displayNumber: '5+' },
    { id: 6, order: 60, key: 'clear-login-cookies', title: '清理登录会话', displayNumber: '6' },
    { id: 7, order: 70, key: 'oauth-login', title: '刷新 OAuth 并用手机号登录', displayNumber: '7' },
    { id: 8, order: 80, key: 'fetch-login-code', title: '提交登录邮箱验证码', displayNumber: '8' },
    { id: 9, order: 90, key: 'confirm-oauth', title: '确认 OAuth 授权', displayNumber: '9' },
    { id: 10, order: 100, key: 'platform-verify', title: '完成平台回调验证', displayNumber: '10' },
  ];

  function getSteps() {
    return STEP_DEFINITIONS.map((step) => ({ ...step }));
  }

  function getStepById(id) {
    const numericId = Number(id);
    const match = STEP_DEFINITIONS.find((step) => step.id === numericId);
    return match ? { ...match } : null;
  }

  return {
    STEP_DEFINITIONS,
    getStepById,
    getSteps,
  };
});
