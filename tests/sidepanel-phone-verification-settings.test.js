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

test('sidepanel html exposes phone verification toggle and dedicated HeroSMS rows', () => {
  const html = fs.readFileSync('sidepanel/sidepanel.html', 'utf8');

  assert.match(html, /id="row-step5-plus-enabled"/);
  assert.match(html, /id="input-step5-plus-enabled"/);
  assert.match(html, /步骤5\+/);
  assert.match(html, /注册完成后检查/);
  assert.match(html, /id="row-phone-verification-enabled"/);
  assert.match(html, /id="input-phone-verification-enabled"/);
  assert.match(html, /id="row-hero-sms-platform"/);
  assert.match(html, /id="row-hero-sms-country"/);
  assert.match(html, /id="input-hero-sms-country-search"/);
  assert.match(html, /id="row-hero-sms-max-price"/);
  assert.match(html, /id="input-hero-sms-max-price"/);
  assert.match(html, /id="row-hero-sms-api-key"/);
  assert.match(html, /id="row-hero-sms-base-url"/);
  assert.match(html, /HeroSMS \/ OpenAI \/ 泰国 \+66/);
  assert.match(html, /data-country-label="Thailand"/);
  assert.match(html, /data-country-display-label="泰国 \+66"/);
  assert.match(html, /data-country-dial-code="66"/);
  assert.doesNotMatch(html, /id="input-account-run-history-text-enabled"/);
});

test('updatePhoneVerificationSettingsUI toggles HeroSMS rows from the sms switch', () => {
  const api = new Function(`
const inputPhoneVerificationEnabled = { checked: false };
const rowHeroSmsPlatform = { style: { display: 'none' } };
const rowHeroSmsCountry = { style: { display: 'none' } };
const rowHeroSmsMaxPrice = { style: { display: 'none' } };
const rowCurrentPhone = { style: { display: 'none' } };
const rowHeroSmsApiKey = { style: { display: 'none' } };
const rowHeroSmsBaseUrl = { style: { display: 'none' } };

${extractFunction('updatePhoneVerificationSettingsUI')}

return {
  inputPhoneVerificationEnabled,
  rowHeroSmsPlatform,
  rowHeroSmsCountry,
  rowHeroSmsMaxPrice,
  rowCurrentPhone,
  rowHeroSmsApiKey,
  rowHeroSmsBaseUrl,
  updatePhoneVerificationSettingsUI,
};
`)();

  api.updatePhoneVerificationSettingsUI();
  assert.equal(api.rowHeroSmsPlatform.style.display, 'none');
  assert.equal(api.rowHeroSmsCountry.style.display, 'none');
  assert.equal(api.rowHeroSmsMaxPrice.style.display, 'none');
  assert.equal(api.rowCurrentPhone.style.display, 'none');
  assert.equal(api.rowHeroSmsApiKey.style.display, 'none');
  assert.equal(api.rowHeroSmsBaseUrl.style.display, 'none');

  api.inputPhoneVerificationEnabled.checked = true;
  api.updatePhoneVerificationSettingsUI();
  assert.equal(api.rowHeroSmsPlatform.style.display, '');
  assert.equal(api.rowHeroSmsCountry.style.display, '');
  assert.equal(api.rowHeroSmsMaxPrice.style.display, '');
  assert.equal(api.rowCurrentPhone.style.display, '');
  assert.equal(api.rowHeroSmsApiKey.style.display, '');
  assert.equal(api.rowHeroSmsBaseUrl.style.display, '');
});

test('collectSettingsPayload keeps local helper sync enabled while persisting sms toggle state', () => {
  const api = new Function(`
let latestState = {
  contributionMode: false,
  mail2925UseAccountPool: false,
  currentMail2925AccountId: '',
};
let cloudflareDomainEditMode = false;
let cloudflareTempEmailDomainEditMode = false;
const selectCfDomain = { value: '' };
const selectTempEmailDomain = { value: '' };
const selectPanelMode = { value: 'cpa' };
const inputVpsUrl = { value: '' };
const inputVpsPassword = { value: '' };
const inputSub2ApiUrl = { value: '' };
const inputSub2ApiEmail = { value: '' };
const inputSub2ApiPassword = { value: '' };
const inputSub2ApiGroup = { value: '' };
const inputSub2ApiDefaultProxy = { value: '' };
const inputCodex2ApiUrl = { value: '' };
const inputCodex2ApiAdminKey = { value: '' };
const inputPassword = { value: '' };
const selectMailProvider = { value: '163' };
const selectEmailGenerator = { value: 'duck' };
const checkboxAutoDeleteIcloud = { checked: false };
const selectIcloudHostPreference = { value: 'auto' };
const inputMail2925UseAccountPool = { checked: false };
const inputInbucketHost = { value: '' };
const inputInbucketMailbox = { value: '' };
const inputHotmailRemoteBaseUrl = { value: '' };
const inputHotmailLocalBaseUrl = { value: '' };
const inputLuckmailApiKey = { value: '' };
const inputLuckmailBaseUrl = { value: '' };
const selectLuckmailEmailType = { value: 'ms_graph' };
const inputLuckmailDomain = { value: '' };
const inputTempEmailBaseUrl = { value: '' };
const inputTempEmailAdminAuth = { value: '' };
const inputTempEmailCustomAuth = { value: '' };
const inputTempEmailReceiveMailbox = { value: '' };
const inputTempEmailUseRandomSubdomain = { checked: false };
const inputAutoSkipFailures = { checked: false };
const inputAutoSkipFailuresThreadIntervalMinutes = { value: '0' };
const inputAutoDelayEnabled = { checked: false };
const inputAutoDelayMinutes = { value: '30' };
const inputAutoStepDelaySeconds = { value: '' };
const inputStep5PlusEnabled = { checked: false };
const inputPhoneVerificationEnabled = { checked: true };
const inputVerificationResendCount = { value: '4' };
const inputHeroSmsApiKey = { value: 'demo-key' };
const inputHeroSmsBaseUrl = { value: 'http://127.0.0.1:17373/stubs/handler_api.php' };
const inputHeroSmsMaxPrice = { value: '0.25' };
const inputAccountRunHistoryHelperBaseUrl = { value: 'http://127.0.0.1:17373' };
const DEFAULT_VERIFICATION_RESEND_COUNT = 4;
const DEFAULT_HERO_SMS_COUNTRY_ID = 52;
const DEFAULT_HERO_SMS_COUNTRY_LABEL = 'Thailand';
const DEFAULT_HERO_SMS_COUNTRY_DISPLAY_LABEL = '泰国 +66';
const DEFAULT_HERO_SMS_MAX_PRICE = 0;
const HERO_SMS_MAX_PRICE_MAX = 1000;
const selectHeroSmsCountry = {
  value: '52',
  selectedIndex: 0,
  options: [{ textContent: '泰国 +66', dataset: { countryLabel: 'Thailand', countryDisplayLabel: '泰国 +66' } }],
};
function getCloudflareDomainsFromState() { return { domains: [], activeDomain: '' }; }
function normalizeCloudflareDomainValue(value) { return String(value || '').trim(); }
function getCloudflareTempEmailDomainsFromState() { return { domains: [], activeDomain: '' }; }
function normalizeCloudflareTempEmailDomainValue(value) { return String(value || '').trim(); }
function getSelectedLocalCpaStep9Mode() { return 'submit'; }
function getSelectedMail2925Mode() { return 'provide'; }
function getSelectedHotmailServiceMode() { return 'local'; }
function buildManagedAliasBaseEmailPayload() { return { gmailBaseEmail: '', mail2925BaseEmail: '', emailPrefix: '' }; }
function normalizeLuckmailBaseUrl(value) { return String(value || '').trim(); }
function normalizeLuckmailEmailType(value) { return String(value || '').trim() || 'ms_graph'; }
function normalizeCloudflareTempEmailBaseUrlValue(value) { return String(value || '').trim(); }
function normalizeCloudflareTempEmailReceiveMailboxValue(value) { return String(value || '').trim(); }
function normalizeAccountRunHistoryHelperBaseUrlValue(value) { return String(value || '').trim(); }
function normalizeAutoRunThreadIntervalMinutes(value) { return Number(value) || 0; }
function normalizeAutoDelayMinutes(value) { return Number(value) || 30; }
function normalizeAutoStepDelaySeconds(value) { return value === '' ? null : Number(value); }
function normalizeVerificationResendCount(value, fallback) { return Number(value) || fallback; }
${extractFunction('normalizeHeroSmsCountryId')}
${extractFunction('normalizeHeroSmsCountryLabel')}
${extractFunction('getHeroSmsCountryOptionStoredLabel')}
${extractFunction('normalizeHeroSmsMaxPrice')}
${extractFunction('getSelectedHeroSmsCountryOption')}
${extractFunction('collectSettingsPayload')}
return { collectSettingsPayload };
`)();

  const payload = api.collectSettingsPayload();

  assert.equal(payload.step5PlusEnabled, false);
  assert.equal(payload.phoneVerificationEnabled, true);
  assert.equal(payload.accountRunHistoryTextEnabled, true);
  assert.equal(payload.accountRunHistoryHelperBaseUrl, 'http://127.0.0.1:17373');
  assert.equal(payload.heroSmsApiKey, 'demo-key');
  assert.equal(payload.heroSmsBaseUrl, 'http://127.0.0.1:17373/stubs/handler_api.php');
  assert.equal(payload.heroSmsCountryId, 52);
  assert.equal(payload.heroSmsCountryLabel, 'Thailand');
  assert.equal(payload.heroSmsMaxPrice, 0.25);
});

test('getSelectedHeroSmsCountryOption keeps English state label while the dropdown shows Chinese plus dial code', () => {
  const api = new Function(`
const DEFAULT_HERO_SMS_COUNTRY_ID = 52;
const DEFAULT_HERO_SMS_COUNTRY_LABEL = 'Thailand';
const selectHeroSmsCountry = {
  value: '52',
  selectedIndex: 0,
  options: [{ textContent: '泰国 +66', dataset: { countryLabel: 'Thailand', countryDisplayLabel: '泰国 +66' } }],
};
${extractFunction('normalizeHeroSmsCountryId')}
${extractFunction('normalizeHeroSmsCountryLabel')}
${extractFunction('getHeroSmsCountryOptionStoredLabel')}
${extractFunction('getSelectedHeroSmsCountryOption')}
return { getSelectedHeroSmsCountryOption };
`)();

  assert.deepStrictEqual(api.getSelectedHeroSmsCountryOption(), {
    id: 52,
    label: 'Thailand',
  });
});

test('updateHeroSmsPlatformDisplay prefers the selected Chinese display label', () => {
  const api = new Function(`
const DEFAULT_HERO_SMS_COUNTRY_ID = 52;
const DEFAULT_HERO_SMS_COUNTRY_LABEL = 'Thailand';
const DEFAULT_HERO_SMS_COUNTRY_DISPLAY_LABEL = '泰国 +66';
const HERO_SMS_COUNTRY_DIAL_CODE_ALIASES = {
  thailand: '66',
  'united kingdom': '44',
};
const HERO_SMS_COUNTRY_NAME_OVERRIDES = {
  thailand: '泰国',
  'united kingdom': '英国',
};
const HERO_SMS_COUNTRY_ZH_HANT_PHRASE_REPLACEMENTS = {};
const HERO_SMS_COUNTRY_ZH_HANT_CHAR_MAP = { 國: '国' };
const selectHeroSmsCountry = {
  selectedIndex: 0,
  options: [{ textContent: '英国 +44', dataset: { countryLabel: 'United Kingdom', countryDisplayLabel: '英国 +44' } }],
};
const displayHeroSmsPlatform = { textContent: '' };
${extractFunction('normalizeHeroSmsCountryLookupKey')}
${extractFunction('normalizeHeroSmsCountryLabel')}
${extractFunction('getHeroSmsCountryDialCode')}
${extractFunction('normalizeHeroSmsCountryChineseLabel')}
${extractFunction('getHeroSmsCountryChineseName')}
${extractFunction('formatHeroSmsCountryDisplayLabel')}
${extractFunction('getHeroSmsCountryOptionStoredLabel')}
${extractFunction('getHeroSmsCountryOptionDisplayLabel')}
${extractFunction('updateHeroSmsPlatformDisplay')}
return { displayHeroSmsPlatform, updateHeroSmsPlatformDisplay };
`)();

  api.updateHeroSmsPlatformDisplay('United Kingdom');
  assert.equal(api.displayHeroSmsPlatform.textContent, 'HeroSMS / OpenAI / 英国 +44');
});

test('resolveHeroSmsDisplayCountryLabel prefers the selected dropdown option over stale stored labels', () => {
  const api = new Function(`
const DEFAULT_HERO_SMS_COUNTRY_ID = 52;
const DEFAULT_HERO_SMS_COUNTRY_LABEL = 'Thailand';
const selectHeroSmsCountry = {
  value: '57',
  selectedIndex: 0,
  options: [{
    value: '57',
    textContent: '哥伦比亚 +57',
    dataset: {
      countryLabel: 'Colombia',
      countryDisplayLabel: '哥伦比亚 +57',
    },
  }],
};
${extractFunction('normalizeHeroSmsCountryId')}
${extractFunction('normalizeHeroSmsCountryLabel')}
${extractFunction('getHeroSmsCountryOptionStoredLabel')}
${extractFunction('getSelectedHeroSmsCountryOption')}
${extractFunction('resolveHeroSmsDisplayCountryLabel')}
return { resolveHeroSmsDisplayCountryLabel };
`)();

  assert.equal(api.resolveHeroSmsDisplayCountryLabel('Iran'), 'Colombia');
});

test('formatHeroSmsCountryDisplayLabel normalizes HeroSMS traditional Chinese labels to simplified Chinese', () => {
  const api = new Function(`
const DEFAULT_HERO_SMS_COUNTRY_LABEL = 'Thailand';
const DEFAULT_HERO_SMS_COUNTRY_DISPLAY_LABEL = '泰国 +66';
const HERO_SMS_COUNTRY_DIAL_CODE_ALIASES = {
  thailand: '66',
  myanmar: '95',
};
const HERO_SMS_COUNTRY_NAME_OVERRIDES = {
  thailand: '泰国',
};
const HERO_SMS_COUNTRY_ZH_HANT_PHRASE_REPLACEMENTS = {
  寮國: '老挝',
};
const HERO_SMS_COUNTRY_ZH_HANT_CHAR_MAP = {
  國: '国',
  緬: '缅',
};
${extractFunction('normalizeHeroSmsCountryLookupKey')}
${extractFunction('normalizeHeroSmsCountryLabel')}
${extractFunction('normalizeHeroSmsCountryChineseLabel')}
${extractFunction('getHeroSmsCountryChineseName')}
${extractFunction('formatHeroSmsCountryDisplayLabel')}
return { formatHeroSmsCountryDisplayLabel };
`)();

  assert.equal(
    api.formatHeroSmsCountryDisplayLabel({ englishLabel: 'Thailand', chineseLabel: '泰國', dialCode: '66' }),
    '泰国 +66'
  );
  assert.equal(
    api.formatHeroSmsCountryDisplayLabel({ englishLabel: 'Myanmar', chineseLabel: '緬甸', dialCode: '95' }),
    '缅甸 +95'
  );
});

test('getHeroSmsCountryDialCode does not mistake country id for phone dial code', () => {
  const api = new Function(`
const DEFAULT_HERO_SMS_COUNTRY_ID = 52;
const DEFAULT_HERO_SMS_COUNTRY_LABEL = 'Thailand';
const HERO_SMS_COUNTRY_DIAL_CODE_ALIASES = {
  thailand: '66',
  'united kingdom': '44',
};
${extractFunction('normalizeHeroSmsCountryLookupKey')}
${extractFunction('getHeroSmsCountryDialCode')}
return { getHeroSmsCountryDialCode };
`)();

  assert.equal(
    api.getHeroSmsCountryDialCode({
      label: 'Thailand',
      item: { id: 52, eng: 'Thailand' },
      sourceKey: '52',
    }),
    '66'
  );
  assert.equal(
    api.getHeroSmsCountryDialCode({
      label: 'United Kingdom',
      item: { id: 16, eng: 'United Kingdom', code: '44' },
      sourceKey: '16',
    }),
    '44'
  );
});

test('renderHeroSmsCountryOptions supports searching by Chinese, English, and dial code', () => {
  const api = new Function(`
const DEFAULT_HERO_SMS_COUNTRY_ID = 52;
const DEFAULT_HERO_SMS_COUNTRY_LABEL = 'Thailand';
const DEFAULT_HERO_SMS_COUNTRY_DISPLAY_LABEL = '泰国 +66';
const HERO_SMS_COUNTRY_DIAL_CODE_ALIASES = {
  thailand: '66',
  'united kingdom': '44',
  germany: '49',
};
let heroSmsCountryCatalog = [
  { id: 52, label: 'Thailand', displayLabel: '泰国 +66', dialCode: '66' },
  { id: 16, label: 'United Kingdom', displayLabel: '英国 +44', dialCode: '44' },
  { id: 43, label: 'Germany', displayLabel: '德国 +49', dialCode: '49' },
];
const inputHeroSmsCountrySearch = { value: '' };
const selectHeroSmsCountry = {
  value: '52',
  disabled: false,
  _options: [],
  _html: '',
  get options() {
    return this._options;
  },
  get selectedIndex() {
    return Math.max(0, this._options.findIndex((option) => option.value === this.value));
  },
  set innerHTML(html) {
    this._html = html;
    this._options = Array.from(html.matchAll(/<option\\s+([^>]*)>(.*?)<\\/option>/g)).map((match) => {
      const attrs = match[1] || '';
      const textContent = match[2] || '';
      const readAttr = (name) => {
        const attrMatch = attrs.match(new RegExp(name + '="([^"]*)"', 'i'));
        return attrMatch ? attrMatch[1] : '';
      };
      return {
        value: readAttr('value'),
        textContent,
        dataset: {
          countryLabel: readAttr('data-country-label'),
          countryDisplayLabel: readAttr('data-country-display-label'),
          countryDialCode: readAttr('data-country-dial-code'),
        },
        getAttribute(name) {
          return this.dataset[
            name === 'data-country-label'
              ? 'countryLabel'
              : (name === 'data-country-display-label'
                ? 'countryDisplayLabel'
                : (name === 'data-country-dial-code' ? 'countryDialCode' : ''))
          ] || '';
        },
      };
    });
    if (!this._options.some((option) => option.value === this.value)) {
      this.value = this._options[0]?.value || '';
    }
  },
};
function escapeHtml(value) { return String(value || ''); }
${extractFunction('normalizeHeroSmsCountryLookupKey')}
${extractFunction('normalizeHeroSmsCountryId')}
${extractFunction('normalizeHeroSmsCountryLabel')}
${extractFunction('getHeroSmsCountryDialCode')}
${extractFunction('getHeroSmsCountryOptionStoredLabel')}
${extractFunction('getHeroSmsCountryOptionDisplayLabel')}
${extractFunction('getHeroSmsCountryOptionDialCode')}
${extractFunction('buildHeroSmsCountryOptionHtml')}
${extractFunction('getHeroSmsCountryCatalogEntries')}
${extractFunction('doesHeroSmsCountryMatchSearch')}
${extractFunction('renderHeroSmsCountryOptions')}
return {
  selectHeroSmsCountry,
  inputHeroSmsCountrySearch,
  renderHeroSmsCountryOptions,
};
`)();

  let result = api.renderHeroSmsCountryOptions({ preferredValue: '52', searchQuery: '英国' });
  assert.equal(result.matchedCount, 1);
  assert.equal(api.selectHeroSmsCountry.options[0].textContent, '英国 +44');

  result = api.renderHeroSmsCountryOptions({ preferredValue: '52', searchQuery: 'kingdom' });
  assert.equal(result.matchedCount, 1);
  assert.equal(api.selectHeroSmsCountry.options[0].dataset.countryLabel, 'United Kingdom');

  result = api.renderHeroSmsCountryOptions({ preferredValue: '52', searchQuery: '+66' });
  assert.equal(result.matchedCount, 1);
  assert.equal(api.selectHeroSmsCountry.options[0].dataset.countryLabel, 'Thailand');
});

test('handleHeroSmsCountrySearchInput persists the newly auto-selected country when search narrows the list', async () => {
  const api = new Function(`
const DEFAULT_HERO_SMS_COUNTRY_ID = 52;
const DEFAULT_HERO_SMS_COUNTRY_LABEL = 'Thailand';
const DEFAULT_HERO_SMS_COUNTRY_DISPLAY_LABEL = '泰国 +66';
const HERO_SMS_COUNTRY_DIAL_CODE_ALIASES = {
  thailand: '66',
  'united kingdom': '44',
};
let heroSmsCountryCatalog = [
  { id: 52, label: 'Thailand', displayLabel: '泰国 +66', dialCode: '66' },
  { id: 16, label: 'United Kingdom', displayLabel: '英国 +44', dialCode: '44' },
];
let dirtyCalls = 0;
let saveCalls = 0;
const inputHeroSmsCountrySearch = { value: '44' };
const displayHeroSmsPlatform = { textContent: '' };
const selectHeroSmsCountry = {
  value: '52',
  disabled: false,
  _options: [],
  _html: '',
  get options() {
    return this._options;
  },
  get selectedIndex() {
    return Math.max(0, this._options.findIndex((option) => option.value === this.value));
  },
  set innerHTML(html) {
    this._html = html;
    this._options = Array.from(html.matchAll(/<option\\s+([^>]*)>(.*?)<\\/option>/g)).map((match) => {
      const attrs = match[1] || '';
      const textContent = match[2] || '';
      const readAttr = (name) => {
        const attrMatch = attrs.match(new RegExp(name + '="([^"]*)"', 'i'));
        return attrMatch ? attrMatch[1] : '';
      };
      return {
        value: readAttr('value'),
        textContent,
        dataset: {
          countryLabel: readAttr('data-country-label'),
          countryDisplayLabel: readAttr('data-country-display-label'),
          countryDialCode: readAttr('data-country-dial-code'),
        },
        getAttribute(name) {
          return this.dataset[
            name === 'data-country-label'
              ? 'countryLabel'
              : (name === 'data-country-display-label'
                ? 'countryDisplayLabel'
                : (name === 'data-country-dial-code' ? 'countryDialCode' : ''))
          ] || '';
        },
      };
    });
    if (!this._options.some((option) => option.value === this.value)) {
      this.value = this._options[0]?.value || '';
    }
  },
};
function escapeHtml(value) { return String(value || ''); }
function markSettingsDirty() { dirtyCalls += 1; }
function saveSettings() { saveCalls += 1; return Promise.resolve(); }
${extractFunction('normalizeHeroSmsCountryLookupKey')}
${extractFunction('normalizeHeroSmsCountryId')}
${extractFunction('normalizeHeroSmsCountryLabel')}
${extractFunction('getHeroSmsCountryDialCode')}
${extractFunction('getHeroSmsCountryOptionStoredLabel')}
${extractFunction('getHeroSmsCountryOptionDisplayLabel')}
${extractFunction('buildHeroSmsCountryOptionHtml')}
${extractFunction('getSelectedHeroSmsCountryOption')}
${extractFunction('getHeroSmsCountryCatalogEntries')}
${extractFunction('doesHeroSmsCountryMatchSearch')}
${extractFunction('renderHeroSmsCountryOptions')}
${extractFunction('updateHeroSmsPlatformDisplay')}
${extractFunction('resolveHeroSmsDisplayCountryLabel')}
${extractFunction('handleHeroSmsCountrySearchInput')}
return {
  selectHeroSmsCountry,
  displayHeroSmsPlatform,
  handleHeroSmsCountrySearchInput,
  getDirtyCalls() { return dirtyCalls; },
  getSaveCalls() { return saveCalls; },
};
`)();

  await api.handleHeroSmsCountrySearchInput();

  assert.equal(api.selectHeroSmsCountry.value, '16');
  assert.equal(api.displayHeroSmsPlatform.textContent, 'HeroSMS / OpenAI / 英国 +44');
  assert.equal(api.getDirtyCalls(), 1);
  assert.equal(api.getSaveCalls(), 1);
});

test('loadHeroSmsCountries keeps country names and dial codes aligned for object payloads keyed by country id', async () => {
  const api = new Function(`
const DEFAULT_HERO_SMS_COUNTRY_ID = 52;
const DEFAULT_HERO_SMS_COUNTRY_LABEL = 'Thailand';
const DEFAULT_HERO_SMS_COUNTRY_DISPLAY_LABEL = '泰国 +66';
const HERO_SMS_COUNTRY_DIAL_CODE_ALIASES = {
  thailand: '66',
  'united kingdom': '44',
};
const HERO_SMS_COUNTRY_NAME_OVERRIDES = {
  thailand: '泰国',
  'united kingdom': '英国',
};
const HERO_SMS_COUNTRY_ZH_HANT_PHRASE_REPLACEMENTS = {};
const HERO_SMS_COUNTRY_ZH_HANT_CHAR_MAP = {};
let heroSmsCountryCatalog = [];
const inputHeroSmsCountrySearch = { value: '' };
const displayHeroSmsPlatform = { textContent: '' };
const selectHeroSmsCountry = {
  value: '52',
  disabled: false,
  _options: [],
  _html: '',
  get options() {
    return this._options;
  },
  get selectedIndex() {
    return Math.max(0, this._options.findIndex((option) => option.value === this.value));
  },
  set innerHTML(html) {
    this._html = html;
    this._options = Array.from(html.matchAll(/<option\\s+([^>]*)>(.*?)<\\/option>/g)).map((match) => {
      const attrs = match[1] || '';
      const textContent = match[2] || '';
      const readAttr = (name) => {
        const attrMatch = attrs.match(new RegExp(name + '="([^"]*)"', 'i'));
        return attrMatch ? attrMatch[1] : '';
      };
      return {
        value: readAttr('value'),
        textContent,
        dataset: {
          countryLabel: readAttr('data-country-label'),
          countryDisplayLabel: readAttr('data-country-display-label'),
          countryDialCode: readAttr('data-country-dial-code'),
        },
        getAttribute(name) {
          return this.dataset[
            name === 'data-country-label'
              ? 'countryLabel'
              : (name === 'data-country-display-label'
                ? 'countryDisplayLabel'
                : (name === 'data-country-dial-code' ? 'countryDialCode' : ''))
          ] || '';
        },
      };
    });
    if (!this._options.some((option) => option.value === this.value)) {
      this.value = this._options[0]?.value || '';
    }
  },
};
function escapeHtml(value) { return String(value || ''); }
async function fetch() {
  return {
    async json() {
      return {
        52: { id: 52, eng: 'Thailand', chn: '泰国' },
        16: { id: 16, eng: 'United Kingdom', chn: '英国' },
      };
    },
  };
}
${extractFunction('normalizeHeroSmsCountryLookupKey')}
${extractFunction('normalizeHeroSmsCountryId')}
${extractFunction('normalizeHeroSmsCountryLabel')}
${extractFunction('getHeroSmsCountryDialCode')}
${extractFunction('normalizeHeroSmsCountryChineseLabel')}
${extractFunction('getHeroSmsCountryChineseName')}
${extractFunction('formatHeroSmsCountryDisplayLabel')}
${extractFunction('buildHeroSmsCountryOptionHtml')}
${extractFunction('getDefaultHeroSmsCountryOptionHtml')}
${extractFunction('getHeroSmsCountryEntries')}
${extractFunction('getHeroSmsCountryOptionStoredLabel')}
${extractFunction('getHeroSmsCountryOptionDisplayLabel')}
${extractFunction('getHeroSmsCountryOptionDialCode')}
${extractFunction('getSelectedHeroSmsCountryOption')}
${extractFunction('resolveHeroSmsDisplayCountryLabel')}
${extractFunction('getHeroSmsCountryCatalogEntries')}
${extractFunction('doesHeroSmsCountryMatchSearch')}
${extractFunction('renderHeroSmsCountryOptions')}
${extractFunction('updateHeroSmsPlatformDisplay')}
${extractFunction('loadHeroSmsCountries')}
return {
  heroSmsCountryCatalog,
  selectHeroSmsCountry,
  displayHeroSmsPlatform,
  loadHeroSmsCountries,
  getCatalog() { return heroSmsCountryCatalog; },
};
`)();

  await api.loadHeroSmsCountries();

  assert.deepStrictEqual(api.getCatalog(), [
    { id: 52, label: 'Thailand', displayLabel: '泰国 +66', dialCode: '66' },
    { id: 16, label: 'United Kingdom', displayLabel: '英国 +44', dialCode: '44' },
  ]);
  assert.equal(api.selectHeroSmsCountry.options[0].textContent, '泰国 +66');
  assert.equal(api.selectHeroSmsCountry.options[1].textContent, '英国 +44');
  assert.equal(api.displayHeroSmsPlatform.textContent, 'HeroSMS / OpenAI / 泰国 +66');
});
