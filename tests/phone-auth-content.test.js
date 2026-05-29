const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('content/phone-auth.js', 'utf8');
const api = new Function('self', `${source}; return self.MultiPagePhoneAuth;`)({});

function withDom(document, callback, options = {}) {
  const previousDocument = global.document;
  const previousLocation = global.location;
  const previousEvent = global.Event;
  const previousKeyboardEvent = global.KeyboardEvent;
  const href = String(options.href || 'https://auth.openai.com/phone-verification');
  const parsedUrl = new URL(href);

  global.document = document;
  global.location = {
    href: parsedUrl.toString(),
    pathname: parsedUrl.pathname,
  };
  global.Event = class Event {
    constructor(type) {
      this.type = type;
    }
  };
  global.KeyboardEvent = class KeyboardEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.key = init.key;
      this.code = init.code;
    }
  };

  return Promise.resolve()
    .then(callback)
    .finally(() => {
      global.document = previousDocument;
      global.location = previousLocation;
      global.Event = previousEvent;
      global.KeyboardEvent = previousKeyboardEvent;
    });
}

test('phone auth submits verification code through requestSubmit when no submit button is visible', async () => {
  let submitted = false;
  let consentReady = false;
  let codeValue = '';

  const codeInput = {
    name: 'code',
    value: '',
    parentElement: null,
    getAttribute(name) {
      if (name === 'name') return 'code';
      return '';
    },
    dispatchEvent() {},
    closest(selector) {
      return selector === 'form' ? form : null;
    },
  };

  const form = {
    querySelector(selector) {
      return /input\[name="code"\]|one-time-code|inputmode/.test(selector) ? codeInput : null;
    },
    querySelectorAll() {
      return [];
    },
    requestSubmit() {
      submitted = true;
      consentReady = true;
    },
  };
  codeInput.parentElement = form;

  const document = {
    querySelector(selector) {
      if (selector.includes('/phone-verification')) return null;
      if (/input\[name="code"\]|one-time-code|inputmode/.test(selector)) return codeInput;
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: (el, value) => {
        el.value = value;
        codeValue = value;
      },
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => '',
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => false,
      isConsentReady: () => consentReady,
      isPhoneVerificationPageReady: () => !submitted,
      isVisibleElement: () => true,
      simulateClick: () => {
        throw new Error('submit button should not be required');
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => codeInput,
    });

    const result = await helpers.submitPhoneVerificationCode({ code: '123456' });

    assert.equal(codeValue, '123456');
    assert.equal(submitted, true);
    assert.deepEqual(result, {
      success: true,
      consentReady: true,
      url: 'https://auth.openai.com/phone-verification',
    });
  });
});

test('phone auth treats step 4 post-signup ChatGPT home as a completed phone verification', async () => {
  let submitted = false;
  let codeValue = '';

  const codeInput = {
    name: 'code',
    value: '',
    getAttribute(name) {
      if (name === 'name') return 'code';
      return '';
    },
    dispatchEvent() {},
    closest(selector) {
      return selector === 'form' ? form : null;
    },
  };

  const form = {
    querySelector(selector) {
      return /input\[name="code"\]|one-time-code|inputmode/.test(selector) ? codeInput : null;
    },
    querySelectorAll() {
      return [];
    },
    requestSubmit() {
      submitted = true;
    },
  };

  const document = {
    querySelector(selector) {
      if (selector.includes('/phone-verification')) return form;
      if (/input\[name="code"\]|one-time-code|inputmode/.test(selector)) return codeInput;
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: (el, value) => {
        el.value = value;
        codeValue = value;
      },
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => '',
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => false,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => !submitted,
      isSignupPostVerificationReady: () => submitted
        ? {
            state: 'logged_in_home',
            skipProfileStep: true,
            url: 'https://chatgpt.com/',
          }
        : null,
      isVisibleElement: () => true,
      simulateClick: () => {
        submitted = true;
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => codeInput,
    });

    const result = await helpers.submitPhoneVerificationCode({ code: '246810', step: 4 });

    assert.equal(codeValue, '246810');
    assert.equal(submitted, true);
    assert.deepEqual(result, {
      success: true,
      skipProfileStep: true,
      state: 'logged_in_home',
      url: 'https://chatgpt.com/',
    });
  });
});

test('phone auth asks to replace the number when resend text message shows a blocked-number error', async () => {
  let clicked = false;
  let pageText = 'Verify your phone number';

  const resendButton = {
    textContent: 'Resend text message',
    getAttribute(name) {
      if (name === 'value') return 'resend';
      return '';
    },
  };

  const form = {
    querySelectorAll(selector) {
      return selector === 'button, input[type="submit"], input[type="button"]'
        ? [resendButton]
        : [];
    },
  };

  const document = {
    querySelector(selector) {
      if (selector.includes('/phone-verification')) return form;
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: () => {},
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => pageText,
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => false,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => true,
      isVisibleElement: () => true,
      simulateClick: () => {
        clicked = true;
        pageText = '无法向此电话号码发送文本消息';
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => null,
    });

    const result = await helpers.resendPhoneVerificationCode();

    assert.equal(clicked, true);
    assert.deepEqual(result, {
      replacePhoneNumber: true,
      errorText: '无法向此电话号码发送文本消息',
      url: 'https://auth.openai.com/phone-verification',
    });
  });
});

test('phone auth recognizes the English blocked-number error after clicking resend', async () => {
  let clicked = false;
  let pageText = 'Verify your phone number';

  const resendButton = {
    textContent: 'Resend text message',
    getAttribute(name) {
      if (name === 'value') return 'resend';
      return '';
    },
  };

  const form = {
    querySelectorAll(selector) {
      return selector === 'button, input[type="submit"], input[type="button"]'
        ? [resendButton]
        : [];
    },
  };

  const document = {
    querySelector(selector) {
      if (selector.includes('/phone-verification')) return form;
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: () => {},
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => pageText,
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => false,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => true,
      isVisibleElement: () => true,
      simulateClick: () => {
        clicked = true;
        pageText = 'Unable to send a text message to this phone number';
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => null,
    });

    const result = await helpers.resendPhoneVerificationCode();

    assert.equal(clicked, true);
    assert.deepEqual(result, {
      replacePhoneNumber: true,
      errorText: 'Unable to send a text message to this phone number',
      url: 'https://auth.openai.com/phone-verification',
    });
  });
});

test('phone auth clicks the localized resend button on contact-verification pages', async () => {
  let clicked = false;
  let pageText = '查看你的手机 输入我们刚刚向 +44 07361 169442 发送的验证码';

  const resendButton = {
    textContent: '重新发送文本消息',
    getAttribute() {
      return '';
    },
  };

  const form = {
    querySelectorAll(selector) {
      return selector === 'button, input[type="submit"], input[type="button"]'
        ? [resendButton]
        : [];
    },
  };

  const document = {
    querySelector(selector) {
      if (selector.includes('/contact-verification')) return form;
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: () => {},
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => pageText,
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => false,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => true,
      isVisibleElement: () => true,
      simulateClick: () => {
        clicked = true;
        pageText = '无法向此电话号码发送文本消息';
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => null,
    });

    const result = await helpers.resendPhoneVerificationCode();

    assert.equal(clicked, true);
    assert.deepEqual(result, {
      replacePhoneNumber: true,
      errorText: '无法向此电话号码发送文本消息',
      url: 'https://auth.openai.com/contact-verification',
    });
  }, {
    href: 'https://auth.openai.com/contact-verification',
  });
});

test('phone auth selects United Kingdom by +44 when page country text is localized', async () => {
  let selectedValue = 'US';
  let submitted = false;
  const events = [];

  const ukOption = {
    textContent: '英国 +(44)',
    label: '英国 +(44)',
    value: 'GB',
    getAttribute(name) {
      if (name === 'data-value') return 'GB';
      return '';
    },
  };
  const usOption = {
    textContent: '美国 +(1)',
    label: '美国 +(1)',
    value: 'US',
    getAttribute(name) {
      if (name === 'data-value') return 'US';
      return '';
    },
  };
  const select = {
    options: [usOption, ukOption],
    get selectedIndex() {
      return this.options.findIndex((option) => option.value === selectedValue);
    },
    get value() {
      return selectedValue;
    },
    set value(nextValue) {
      selectedValue = nextValue;
    },
    dispatchEvent(event) {
      events.push(event.type);
      countryButton.textContent = selectedValue === 'GB' ? '英国 +(44)' : '美国 +(1)';
    },
  };
  const phoneInput = {
    name: '__reservedForPhoneNumberInput_tel',
    value: '',
    getAttribute(name) {
      if (name === 'type') return 'tel';
      return '';
    },
    dispatchEvent() {},
  };
  const hiddenPhoneNumberInput = {
    name: 'phoneNumber',
    value: '',
    dispatchEvent(event) {
      events.push(`hidden:${event.type}`);
    },
  };
  const submitButton = {
    type: 'submit',
    textContent: '继续',
    getAttribute(name) {
      if (name === 'type') return 'submit';
      return '';
    },
  };
  const countryButton = {
    textContent: '美国 +(1)',
    querySelector() {
      return null;
    },
    getAttribute(name) {
      if (name === 'aria-haspopup') return 'listbox';
      return '';
    },
  };
  const form = {
    querySelector(selector) {
      if (selector === 'select') return select;
      if (selector === 'button[aria-haspopup="listbox"]') return countryButton;
      if (/phoneNumber/.test(selector)) return hiddenPhoneNumberInput;
      if (/tel|autocomplete="tel"/.test(selector)) return phoneInput;
      return null;
    },
    querySelectorAll(selector) {
      if (/button\[type="submit"\]|input\[type="submit"\]/.test(selector)) {
        return [submitButton];
      }
      if (selector === 'span') {
        return [];
      }
      return [];
    },
  };
  const document = {
    querySelector(selector) {
      if (selector === 'form[action*="/add-phone" i]') return form;
      return null;
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: (el, value) => {
        el.value = value;
      },
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => '+44 7751491392',
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => !submitted,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => submitted,
      isVisibleElement: () => true,
      simulateClick: (el) => {
        if (el === submitButton) submitted = true;
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => phoneInput,
    });

    const result = await helpers.submitPhoneNumber({
      phoneNumber: '7751491392',
      countryLabel: 'United Kingdom',
    });

    assert.equal(selectedValue, 'GB');
    assert.equal(phoneInput.value, '7751491392');
    assert.equal(hiddenPhoneNumberInput.value, '+447751491392');
    assert.deepEqual(result, {
      phoneVerificationPage: true,
      displayedPhone: '+44 7751491392',
      url: 'https://auth.openai.com/phone-verification',
    });
  });
});

test('phone auth selects by international phone prefix when country label is stale', async () => {
  let selectedValue = 'UA';
  let submitted = false;

  const makeOption = (text, value) => ({
    textContent: text,
    label: text,
    value,
    getAttribute(name) {
      if (name === 'data-value') return value;
      return '';
    },
  });
  const jerseyOption = makeOption('泽西岛 +(44)', 'JE');
  const ukraineOption = makeOption('乌克兰 +(380)', 'UA');
  const ukOption = makeOption('英国 +(44)', 'GB');
  const select = {
    options: [jerseyOption, ukraineOption, ukOption],
    get selectedIndex() {
      return this.options.findIndex((option) => option.value === selectedValue);
    },
    get value() {
      return selectedValue;
    },
    set value(nextValue) {
      selectedValue = nextValue;
    },
    dispatchEvent() {
      countryButton.textContent = selectedValue === 'GB' ? '英国 +(44)' : '乌克兰 +(380)';
    },
  };
  const phoneInput = {
    name: '__reservedForPhoneNumberInput_tel',
    value: '',
    getAttribute(name) {
      if (name === 'type') return 'tel';
      return '';
    },
    dispatchEvent() {},
  };
  const hiddenPhoneNumberInput = {
    name: 'phoneNumber',
    value: '',
    dispatchEvent() {},
  };
  const submitButton = {
    type: 'submit',
    textContent: '继续',
    getAttribute(name) {
      if (name === 'type') return 'submit';
      return '';
    },
  };
  const countryButton = {
    textContent: '乌克兰 +(380)',
    querySelector() {
      return null;
    },
    getAttribute(name) {
      if (name === 'aria-haspopup') return 'listbox';
      return '';
    },
  };
  const form = {
    querySelector(selector) {
      if (selector === 'select') return select;
      if (selector === 'button[aria-haspopup="listbox"]') return countryButton;
      if (/phoneNumber/.test(selector)) return hiddenPhoneNumberInput;
      if (/tel|autocomplete="tel"/.test(selector)) return phoneInput;
      return null;
    },
    querySelectorAll(selector) {
      if (/button\[type="submit"\]|input\[type="submit"\]/.test(selector)) {
        return [submitButton];
      }
      return [];
    },
  };
  const document = {
    querySelector(selector) {
      if (selector === 'form[action*="/add-phone" i]') return form;
      return null;
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: (el, value) => {
        el.value = value;
      },
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => '+44 7911 123456',
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => !submitted,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => submitted,
      isVisibleElement: () => true,
      simulateClick: (el) => {
        if (el === submitButton) submitted = true;
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => phoneInput,
    });

    const result = await helpers.submitPhoneNumber({
      phoneNumber: '447911123456',
      countryLabel: 'Ukraine',
    });

    assert.equal(selectedValue, 'GB');
    assert.equal(phoneInput.value, '7911123456');
    assert.equal(hiddenPhoneNumberInput.value, '+447911123456');
    assert.deepEqual(result, {
      phoneVerificationPage: true,
      displayedPhone: '+44 7911 123456',
      url: 'https://auth.openai.com/phone-verification',
    });
  });
});

test('phone auth infers dial codes for localized native select options', async () => {
  let selectedValue = 'UA';
  let submitted = false;

  const makeOption = (text, value) => ({
    textContent: text,
    label: text,
    value,
    getAttribute(name) {
      if (name === 'data-value') return value;
      return '';
    },
  });
  const jerseyOption = makeOption('泽西岛', 'JE');
  const ukraineOption = makeOption('乌克兰', 'UA');
  const ukOption = makeOption('英国', 'GB');
  const select = {
    options: [jerseyOption, ukraineOption, ukOption],
    get selectedIndex() {
      return this.options.findIndex((option) => option.value === selectedValue);
    },
    get value() {
      return selectedValue;
    },
    set value(nextValue) {
      selectedValue = nextValue;
    },
    dispatchEvent() {
      countryButton.textContent = selectedValue === 'GB' ? '英国 (+44)' : '乌克兰 (+380)';
    },
  };
  const phoneInput = {
    name: '__reservedForPhoneNumberInput_tel',
    value: '',
    getAttribute(name) {
      if (name === 'type') return 'tel';
      return '';
    },
    dispatchEvent() {},
  };
  const hiddenPhoneNumberInput = {
    name: 'phoneNumber',
    value: '',
    dispatchEvent() {},
  };
  const submitButton = {
    type: 'submit',
    textContent: '继续',
    getAttribute(name) {
      if (name === 'type') return 'submit';
      return '';
    },
  };
  const countryButton = {
    textContent: '乌克兰 (+380)',
    querySelector() {
      return null;
    },
    getAttribute(name) {
      if (name === 'aria-haspopup') return 'listbox';
      return '';
    },
  };
  const form = {
    querySelector(selector) {
      if (selector === 'select') return select;
      if (selector === 'button[aria-haspopup="listbox"]') return countryButton;
      if (/phoneNumber/.test(selector)) return hiddenPhoneNumberInput;
      if (/tel|autocomplete="tel"/.test(selector)) return phoneInput;
      return null;
    },
    querySelectorAll(selector) {
      if (/button\[type="submit"\]|input\[type="submit"\]/.test(selector)) {
        return [submitButton];
      }
      return [];
    },
  };
  const document = {
    querySelector(selector) {
      if (selector === 'form[action*="/add-phone" i]') return form;
      return null;
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: (el, value) => {
        el.value = value;
      },
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => '+44 7911 123456',
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => !submitted,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => submitted,
      isVisibleElement: () => true,
      simulateClick: (el) => {
        if (el === submitButton) submitted = true;
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => phoneInput,
    });

    const result = await helpers.submitPhoneNumber({
      phoneNumber: '447911123456',
      countryLabel: 'Ukraine',
    });

    assert.equal(selectedValue, 'GB');
    assert.equal(phoneInput.value, '7911123456');
    assert.equal(hiddenPhoneNumberInput.value, '+447911123456');
    assert.deepEqual(result, {
      phoneVerificationPage: true,
      displayedPhone: '+44 7911 123456',
      url: 'https://auth.openai.com/phone-verification',
    });
  });
});

test('phone auth prefers configured country when several countries share a dial code', async () => {
  let selectedValue = 'MA';
  let submitted = false;

  const makeOption = (text, value) => ({
    textContent: text,
    label: text,
    value,
    getAttribute(name) {
      if (name === 'data-value') return value;
      return '';
    },
  });
  const moroccoOption = makeOption('摩洛哥 +(212)', 'MA');
  const westernSaharaOption = makeOption('西撒哈拉 +(212)', 'EH');
  const select = {
    options: [moroccoOption, westernSaharaOption],
    get selectedIndex() {
      return this.options.findIndex((option) => option.value === selectedValue);
    },
    get value() {
      return selectedValue;
    },
    set value(nextValue) {
      selectedValue = nextValue;
    },
    dispatchEvent() {
      countryButton.textContent = selectedValue === 'EH' ? '西撒哈拉 +(212)' : '摩洛哥 +(212)';
    },
  };
  const phoneInput = {
    name: '__reservedForPhoneNumberInput_tel',
    value: '',
    getAttribute(name) {
      if (name === 'type') return 'tel';
      return '';
    },
    dispatchEvent() {},
  };
  const hiddenPhoneNumberInput = {
    name: 'phoneNumber',
    value: '',
    dispatchEvent() {},
  };
  const submitButton = {
    type: 'submit',
    textContent: '继续',
    getAttribute(name) {
      if (name === 'type') return 'submit';
      return '';
    },
  };
  const countryButton = {
    textContent: '摩洛哥 +(212)',
    querySelector() {
      return null;
    },
    getAttribute(name) {
      if (name === 'aria-haspopup') return 'listbox';
      return '';
    },
  };
  const form = {
    querySelector(selector) {
      if (selector === 'select') return select;
      if (selector === 'button[aria-haspopup="listbox"]') return countryButton;
      if (/phoneNumber/.test(selector)) return hiddenPhoneNumberInput;
      if (/tel|autocomplete="tel"/.test(selector)) return phoneInput;
      return null;
    },
    querySelectorAll(selector) {
      if (/button\[type="submit"\]|input\[type="submit"\]/.test(selector)) {
        return [submitButton];
      }
      return [];
    },
  };
  const document = {
    querySelector(selector) {
      if (selector === 'form[action*="/add-phone" i]') return form;
      return null;
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: (el, value) => {
        el.value = value;
      },
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => '+212 612345678',
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => !submitted,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => submitted,
      isVisibleElement: () => true,
      simulateClick: (el) => {
        if (el === submitButton) submitted = true;
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => phoneInput,
    });

    const result = await helpers.submitPhoneNumber({
      phoneNumber: '212612345678',
      countryLabel: 'Western Sahara',
    });

    assert.equal(selectedValue, 'EH');
    assert.equal(phoneInput.value, '612345678');
    assert.equal(hiddenPhoneNumberInput.value, '+212612345678');
    assert.deepEqual(result, {
      phoneVerificationPage: true,
      displayedPhone: '+212 612345678',
      url: 'https://auth.openai.com/phone-verification',
    });
  });
});

test('phone auth scans a virtualized country list before selecting add-phone country', async () => {
  let opened = false;
  let submitted = false;
  let visiblePage = 0;
  const clicks = [];

  const makeOption = (text, value) => ({
    textContent: text,
    value,
    getAttribute(name) {
      if (name === 'data-key' || name === 'data-value') return value;
      return '';
    },
  });
  const pages = [
    [makeOption('摩洛哥 +(212)', 'MA'), makeOption('美国 +(1)', 'US')],
    [makeOption('乌克兰 +(380)', 'UA'), makeOption('乌拉圭 +(598)', 'UY')],
    [makeOption('西撒哈拉 +(212)', 'EH')],
  ];
  const listbox = {
    scrollHeight: 900,
    clientHeight: 300,
    _scrollTop: 0,
    get scrollTop() {
      return this._scrollTop;
    },
    set scrollTop(value) {
      this._scrollTop = value;
      visiblePage = Math.min(pages.length - 1, Math.floor(value / 255));
    },
    querySelectorAll(selector) {
      if (selector === '[role="option"], [role="menuitem"], li, button, [data-key], [data-value]') {
        return opened ? pages[visiblePage] : [];
      }
      return [];
    },
    dispatchEvent() {},
  };
  const phoneInput = {
    name: '__reservedForPhoneNumberInput_tel',
    value: '',
    getAttribute(name) {
      if (name === 'type') return 'tel';
      return '';
    },
    dispatchEvent() {},
  };
  const hiddenPhoneNumberInput = {
    name: 'phoneNumber',
    value: '',
    dispatchEvent() {},
  };
  const submitButton = {
    type: 'submit',
    textContent: '继续',
    getAttribute(name) {
      if (name === 'type') return 'submit';
      return '';
    },
  };
  const countryButton = {
    textContent: '摩洛哥 +(212)',
    querySelector() {
      return null;
    },
    getAttribute(name) {
      if (name === 'aria-haspopup') return 'listbox';
      return '';
    },
  };
  const form = {
    querySelector(selector) {
      if (selector === 'select') return null;
      if (selector === 'button[aria-haspopup="listbox"]' || selector === 'button[aria-haspopup="listbox"], [role="combobox"], button[aria-expanded]') return countryButton;
      if (/phoneNumber/.test(selector)) return hiddenPhoneNumberInput;
      if (/tel|autocomplete="tel"/.test(selector)) return phoneInput;
      return null;
    },
    querySelectorAll(selector) {
      if (/button\[type="submit"\]|input\[type="submit"\]/.test(selector)) {
        return [submitButton];
      }
      return [];
    },
  };
  const document = {
    querySelector(selector) {
      if (selector === 'form[action*="/add-phone" i]') return form;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '[role="listbox"]') return opened ? [listbox] : [];
      if (selector === '[role="option"], [role="menuitem"], li, button, [data-key], [data-value]') {
        return opened ? pages[visiblePage] : [];
      }
      return [];
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: (el, value) => {
        el.value = value;
      },
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => '+212 612345678',
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => !submitted,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => submitted,
      isVisibleElement: () => true,
      simulateClick: (el) => {
        clicks.push(String(el?.textContent || ''));
        if (el === countryButton) {
          opened = true;
        } else if (pages.flat().includes(el)) {
          countryButton.textContent = el.textContent;
          opened = false;
        } else if (el === submitButton) {
          submitted = true;
        }
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => phoneInput,
    });

    const result = await helpers.submitPhoneNumber({
      phoneNumber: '212612345678',
      countryLabel: 'Western Sahara',
    });

    assert.equal(countryButton.textContent, '西撒哈拉 +(212)');
    assert.equal(phoneInput.value, '612345678');
    assert.equal(hiddenPhoneNumberInput.value, '+212612345678');
    assert.deepEqual(clicks.slice(0, 2), ['摩洛哥 +(212)', '西撒哈拉 +(212)']);
    assert.deepEqual(result, {
      phoneVerificationPage: true,
      displayedPhone: '+212 612345678',
      url: 'https://auth.openai.com/phone-verification',
    });
  });
});

test('phone auth selects non-UK localized country options by dial code alias', async () => {
  let selectedValue = 'US';
  let submitted = false;

  const makeOption = (text, value) => ({
    textContent: text,
    label: text,
    value,
    getAttribute(name) {
      if (name === 'data-value') return value;
      return '';
    },
  });
  const usOption = makeOption('美国 +(1)', 'US');
  const germanyOption = makeOption('德国 +(49)', 'DE');
  const select = {
    options: [usOption, germanyOption],
    get selectedIndex() {
      return this.options.findIndex((option) => option.value === selectedValue);
    },
    get value() {
      return selectedValue;
    },
    set value(nextValue) {
      selectedValue = nextValue;
    },
    dispatchEvent() {
      countryButton.textContent = selectedValue === 'DE' ? '德国 +(49)' : '美国 +(1)';
    },
  };
  const phoneInput = {
    name: '__reservedForPhoneNumberInput_tel',
    value: '',
    getAttribute(name) {
      if (name === 'type') return 'tel';
      return '';
    },
    dispatchEvent() {},
  };
  const hiddenPhoneNumberInput = {
    name: 'phoneNumber',
    value: '',
    dispatchEvent() {},
  };
  const submitButton = {
    type: 'submit',
    textContent: '继续',
    getAttribute(name) {
      if (name === 'type') return 'submit';
      return '';
    },
  };
  const countryButton = {
    textContent: '美国 +(1)',
    querySelector() {
      return null;
    },
    getAttribute(name) {
      if (name === 'aria-haspopup') return 'listbox';
      return '';
    },
  };
  const form = {
    querySelector(selector) {
      if (selector === 'select') return select;
      if (selector === 'button[aria-haspopup="listbox"]') return countryButton;
      if (/phoneNumber/.test(selector)) return hiddenPhoneNumberInput;
      if (/tel|autocomplete="tel"/.test(selector)) return phoneInput;
      return null;
    },
    querySelectorAll(selector) {
      if (/button\[type="submit"\]|input\[type="submit"\]/.test(selector)) {
        return [submitButton];
      }
      return [];
    },
  };
  const document = {
    querySelector(selector) {
      if (selector === 'form[action*="/add-phone" i]') return form;
      return null;
    },
  };

  await withDom(document, async () => {
    const helpers = api.createPhoneAuthHelpers({
      fillInput: (el, value) => {
        el.value = value;
      },
      getActionText: (el) => String(el?.textContent || ''),
      getPageTextSnapshot: () => '+49 15123456789',
      getVerificationErrorText: () => '',
      humanPause: async () => {},
      isActionEnabled: () => true,
      isAddPhonePageReady: () => !submitted,
      isConsentReady: () => false,
      isPhoneVerificationPageReady: () => submitted,
      isVisibleElement: () => true,
      simulateClick: (el) => {
        if (el === submitButton) submitted = true;
      },
      sleep: async () => {},
      throwIfStopped: () => {},
      waitForElement: async () => phoneInput,
    });

    const result = await helpers.submitPhoneNumber({
      phoneNumber: '15123456789',
      countryLabel: 'Germany',
    });

    assert.equal(selectedValue, 'DE');
    assert.equal(phoneInput.value, '15123456789');
    assert.equal(hiddenPhoneNumberInput.value, '+4915123456789');
    assert.deepEqual(result, {
      phoneVerificationPage: true,
      displayedPhone: '+49 15123456789',
      url: 'https://auth.openai.com/phone-verification',
    });
  });
});
