const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('content/signup-page.js', 'utf8');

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

test('verification visibility text fallback should not treat password retry page as verification page', () => {
  const api = new Function(`
const VERIFICATION_PAGE_PATTERN = /check\\s+your\\s+inbox|we\\s+emailed|resend/i;
const document = {
  querySelector() {
    return null;
  },
};

function getCurrentAuthRetryPageState(flow) {
  if (flow === 'signup_password') {
    return { retryEnabled: true };
  }
  return null;
}

function getVerificationCodeTarget() {
  return null;
}

function findResendVerificationCodeTrigger() {
  return null;
}

function isEmailVerificationPage() {
  return false;
}

function getPageTextSnapshot() {
  return 'Check your inbox and resend email if needed';
}

${extractFunction('isVerificationPageStillVisible')}

return {
  run() {
    return isVerificationPageStillVisible();
  },
};
`)();

  assert.equal(api.run(), false);
});

test('signup verification state should prioritize retry error page over verification visibility', () => {
  const api = new Function(`
const location = {
  href: 'https://auth.openai.com/email-verification',
};

function isStep5Ready() {
  return false;
}

function isVerificationPageStillVisible() {
  return true;
}

function isSignupPasswordErrorPage() {
  return true;
}

function getSignupPasswordTimeoutErrorPageState() {
  return { retryButton: { textContent: 'Try again' } };
}

function isSignupEmailAlreadyExistsPage() {
  return false;
}

function getSignupPasswordInput() {
  return null;
}

function getSignupPasswordSubmitButton() {
  return null;
}

${extractFunction('isSignupProfilePageUrl')}
${extractFunction('isLikelyLoggedInChatgptHomeUrl')}
${extractFunction('getStep4PostVerificationState')}
${extractFunction('inspectSignupVerificationState')}

return {
  run() {
    return inspectSignupVerificationState();
  },
};
`)();

  assert.deepStrictEqual(api.run(), {
    state: 'error',
    retryButton: { textContent: 'Try again' },
    userAlreadyExistsBlocked: false,
  });
});

test('signup verification state treats email-verification retry page as error instead of verification', () => {
  const api = new Function(`
const location = {
  pathname: '/email-verification',
};

function getAuthTimeoutErrorPageState(options) {
  return options.pathPatterns.some((pattern) => pattern.test(location.pathname))
    ? { retryButton: { textContent: 'Try again' } }
    : null;
}

function isStep5Ready() {
  return false;
}

function isVerificationPageStillVisible() {
  return true;
}

function isSignupEmailAlreadyExistsPage() {
  return false;
}

function getSignupPasswordInput() {
  return null;
}

function getSignupPasswordSubmitButton() {
  return null;
}

${extractFunction('getSignupAuthRetryPathPatterns')}
${extractFunction('getSignupPasswordTimeoutErrorPageState')}
${extractFunction('isSignupPasswordErrorPage')}
${extractFunction('isSignupProfilePageUrl')}
${extractFunction('isLikelyLoggedInChatgptHomeUrl')}
${extractFunction('getStep4PostVerificationState')}
${extractFunction('inspectSignupVerificationState')}

return {
  run() {
    return inspectSignupVerificationState();
  },
};
`)();

  assert.deepStrictEqual(api.run(), {
    state: 'error',
    retryButton: { textContent: 'Try again' },
    userAlreadyExistsBlocked: false,
  });
});

test('signup verification state treats profile url as step5 before fields finish rendering', () => {
  const api = new Function(`
const location = {
  href: 'https://auth.openai.com/create-account/profile',
};

function isStep5Ready() {
  return false;
}

function isVerificationPageStillVisible() {
  return false;
}

function isSignupPasswordErrorPage() {
  return false;
}

function getSignupPasswordTimeoutErrorPageState() {
  return null;
}

function isSignupEmailAlreadyExistsPage() {
  return false;
}

function getSignupPasswordInput() {
  return null;
}

function getSignupPasswordSubmitButton() {
  return null;
}

${extractFunction('isSignupProfilePageUrl')}
${extractFunction('isLikelyLoggedInChatgptHomeUrl')}
${extractFunction('getStep4PostVerificationState')}
${extractFunction('inspectSignupVerificationState')}

return {
  run() {
    return inspectSignupVerificationState();
  },
};
`)();

  assert.deepStrictEqual(api.run(), {
    state: 'step5',
  });
});

test('signup verification state detects the password-page phone-exists error before waiting for verification', () => {
  const api = new Function(`
const SIGNUP_PHONE_EXISTS_PATTERN = /与此电话号码相关联的帐户已存在|与此手机号相关联的帐户已存在|account\\s+associated\\s+with\\s+this\\s+phone(?:\\s+number)?\\s+already\\s+exists|phone(?:\\s+number)?.*already\\s+exists/i;
const location = {
  href: 'https://auth.openai.com/create-account/password',
};
const document = {
  querySelector() {
    return null;
  },
  querySelectorAll(selector) {
    if (selector === '.react-aria-FieldError') {
      return [{
        textContent: '与此电话号码相关联的帐户已存在',
      }];
    }
    return [];
  },
};

function isStep5Ready() {
  return false;
}

function isVerificationPageStillVisible() {
  return false;
}

function isSignupPasswordErrorPage() {
  return false;
}

function isSignupPasswordPage() {
  return true;
}

function isPhoneVerificationPageReady() {
  return false;
}

function getSignupPasswordInput() {
  return null;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function getPageTextSnapshot() {
  return '创建密码 与此电话号码相关联的帐户已存在';
}

function isSignupEmailAlreadyExistsPage() {
  return false;
}

${extractFunction('isSignupProfilePageUrl')}
${extractFunction('isLikelyLoggedInChatgptHomeUrl')}
${extractFunction('getStep4PostVerificationState')}
${extractFunction('collectAuthErrorMessages')}
${extractFunction('getSignupPhoneAlreadyExistsText')}
${extractFunction('isSignupPhoneAlreadyExistsPage')}
${extractFunction('inspectSignupVerificationState')}

return {
  run() {
    return inspectSignupVerificationState();
  },
};
`)();

  assert.deepStrictEqual(api.run(), {
    state: 'phone_exists',
    errorText: '与此电话号码相关联的帐户已存在',
    url: 'https://auth.openai.com/create-account/password',
  });
});

test('signup verification state detects the password-page create-account-failed error before waiting for verification', () => {
  const api = new Function(`
const SIGNUP_CREATE_ACCOUNT_FAILED_PATTERN = /创建帐户失败，请重试|创建账户失败，请重试|failed\\s+to\\s+create\\s+(?:an?\\s+)?account|unable\\s+to\\s+create\\s+(?:your\\s+)?account|couldn'?t\\s+create\\s+(?:your\\s+)?account|we\\s+couldn'?t\\s+create\\s+(?:your\\s+)?account/i;
const location = {
  href: 'https://auth.openai.com/create-account/password',
};
const document = {
  querySelector() {
    return null;
  },
  querySelectorAll(selector) {
    if (selector === '.react-aria-FieldError') {
      return [{
        textContent: '创建帐户失败，请重试',
      }];
    }
    return [];
  },
};

function isStep5Ready() {
  return false;
}

function isVerificationPageStillVisible() {
  return false;
}

function isSignupPasswordErrorPage() {
  return false;
}

function isSignupPasswordPage() {
  return true;
}

function isPhoneVerificationPageReady() {
  return false;
}

function getSignupPasswordInput() {
  return null;
}

function getSignupPasswordSubmitButton() {
  return null;
}

function getPageTextSnapshot() {
  return '创建密码 创建帐户失败，请重试';
}

function isSignupEmailAlreadyExistsPage() {
  return false;
}

${extractFunction('isSignupProfilePageUrl')}
${extractFunction('isLikelyLoggedInChatgptHomeUrl')}
${extractFunction('getStep4PostVerificationState')}
${extractFunction('collectAuthErrorMessages')}
function isSignupPhoneAlreadyExistsPage() {
  return false;
}
${extractFunction('getSignupCreateAccountFailedText')}
${extractFunction('isSignupCreateAccountFailedPage')}
${extractFunction('inspectSignupVerificationState')}

return {
  run() {
    return inspectSignupVerificationState();
  },
};
`)();

  assert.deepStrictEqual(api.run(), {
    state: 'create_account_failed',
    errorText: '创建帐户失败，请重试',
    url: 'https://auth.openai.com/create-account/password',
  });
});
