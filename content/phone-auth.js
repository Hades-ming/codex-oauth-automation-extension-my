(function attachPhoneAuthModule(root, factory) {
  root.MultiPagePhoneAuth = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createPhoneAuthModule() {
  function createPhoneAuthHelpers(deps = {}) {
    const {
      fillInput,
      getActionText,
      getPageTextSnapshot,
      getVerificationErrorText,
      humanPause,
      isActionEnabled,
      isAddPhonePageReady,
      isConsentReady,
      isPhoneVerificationPageReady,
      isSignupPostVerificationReady = () => null,
      isVisibleElement,
      simulateClick,
      sleep,
      throwIfStopped,
      waitForElement,
    } = deps;

    function dispatchInputEvents(element) {
      if (!element) return;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function normalizePhoneDigits(value) {
      let digits = String(value || '').replace(/\D+/g, '');
      if (digits.startsWith('00')) {
        digits = digits.slice(2);
      }
      return digits;
    }

    function normalizeCountryLabel(value) {
      return String(value || '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/&/g, ' and ')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    }

    function getRegionDisplayName(regionCode, locale = 'en') {
      const normalizedRegionCode = String(regionCode || '').trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(normalizedRegionCode) || typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') {
        return '';
      }
      try {
        return new Intl.DisplayNames([locale], { type: 'region' }).of(normalizedRegionCode) || '';
      } catch {
        return '';
      }
    }

    function getOptionLabel(option) {
      return String(
        option?.textContent
        || option?.label
        || option?.getAttribute?.('aria-label')
        || option?.getAttribute?.('title')
        || option?.getAttribute?.('data-value')
        || option?.getAttribute?.('data-key')
        || option?.value
        || ''
      )
        .replace(/\s+/g, ' ')
        .trim();
    }

    function getOptionSearchLabel(option) {
      const value = String(option?.value || option?.getAttribute?.('data-value') || option?.getAttribute?.('data-key') || '').trim();
      return [
        getOptionLabel(option),
        option?.label,
        value,
        getRegionDisplayName(value, 'en'),
        getRegionDisplayName(value, 'zh-CN'),
      ]
        .filter(Boolean)
        .join(' ');
    }

    function extractDialCodeFromText(value) {
      const match = String(value || '').match(/\(\+\s*(\d{1,4})\s*\)|\+\s*\(\s*(\d{1,4})\s*\)|\+\s*(\d{1,4})\b/);
      return String(match?.[1] || match?.[2] || match?.[3] || '').trim();
    }

    const COUNTRY_DIAL_CODE_ALIASES = {
      afghanistan: ['93'],
      albania: ['355'],
      algeria: ['213'],
      angola: ['244'],
      anguilla: ['1'],
      'antigua and barbuda': ['1'],
      argentina: ['54'],
      armenia: ['374'],
      aruba: ['297'],
      australia: ['61'],
      austria: ['43'],
      azerbaijan: ['994'],
      bahamas: ['1'],
      bahrain: ['973'],
      bangladesh: ['880'],
      barbados: ['1'],
      belarus: ['375'],
      belgium: ['32'],
      belize: ['501'],
      benin: ['229'],
      bermuda: ['1'],
      bhutan: ['975'],
      bolivia: ['591'],
      bosnia: ['387'],
      'bosnia and herzegovina': ['387'],
      botswana: ['267'],
      brazil: ['55'],
      brunei: ['673'],
      bulgaria: ['359'],
      'burkina faso': ['226'],
      burundi: ['257'],
      cambodia: ['855'],
      cameroon: ['237'],
      canada: ['1'],
      'cape verde': ['238'],
      'cayman islands': ['1'],
      'central african republic': ['236'],
      chad: ['235'],
      chile: ['56'],
      china: ['86'],
      colombia: ['57'],
      comoros: ['269'],
      congo: ['242'],
      'dr congo': ['243'],
      'democratic republic of the congo': ['243'],
      'costa rica': ['506'],
      croatia: ['385'],
      cuba: ['53'],
      cyprus: ['357'],
      czech: ['420'],
      czechia: ['420'],
      denmark: ['45'],
      djibouti: ['253'],
      dominica: ['1'],
      'dominican republic': ['1'],
      ecuador: ['593'],
      egypt: ['20'],
      'equatorial guinea': ['240'],
      eritrea: ['291'],
      estonia: ['372'],
      ethiopia: ['251'],
      'faroe islands': ['298'],
      fiji: ['679'],
      finland: ['358'],
      france: ['33'],
      'french guiana': ['594'],
      gabon: ['241'],
      gambia: ['220'],
      georgia: ['995'],
      germany: ['49'],
      ghana: ['233'],
      gibraltar: ['350'],
      greece: ['30'],
      grenada: ['1'],
      guadeloupe: ['590'],
      guatemala: ['502'],
      guinea: ['224'],
      'guinea bissau': ['245'],
      guyana: ['592'],
      haiti: ['509'],
      honduras: ['504'],
      'hong kong': ['852'],
      hungary: ['36'],
      iceland: ['354'],
      india: ['91'],
      indonesia: ['62'],
      iran: ['98'],
      iraq: ['964'],
      ireland: ['353'],
      israel: ['972'],
      italy: ['39'],
      'ivory coast': ['225'],
      'cote d ivoire': ['225'],
      jamaica: ['1'],
      japan: ['81'],
      jersey: ['44'],
      jordan: ['962'],
      kazakhstan: ['7'],
      kenya: ['254'],
      kosovo: ['383'],
      kuwait: ['965'],
      kyrgyzstan: ['996'],
      laos: ['856'],
      latvia: ['371'],
      lebanon: ['961'],
      lesotho: ['266'],
      liberia: ['231'],
      libya: ['218'],
      liechtenstein: ['423'],
      lithuania: ['370'],
      luxembourg: ['352'],
      macao: ['853'],
      madagascar: ['261'],
      malawi: ['265'],
      malaysia: ['60'],
      maldives: ['960'],
      mali: ['223'],
      malta: ['356'],
      mauritania: ['222'],
      mauritius: ['230'],
      mexico: ['52'],
      moldova: ['373'],
      monaco: ['377'],
      mongolia: ['976'],
      montenegro: ['382'],
      montserrat: ['1'],
      morocco: ['212'],
      mozambique: ['258'],
      myanmar: ['95'],
      namibia: ['264'],
      nepal: ['977'],
      netherlands: ['31'],
      'new caledonia': ['687'],
      'new zealand': ['64'],
      nicaragua: ['505'],
      niger: ['227'],
      nigeria: ['234'],
      niue: ['683'],
      'north korea': ['850'],
      'north macedonia': ['389'],
      norway: ['47'],
      oman: ['968'],
      pakistan: ['92'],
      palestine: ['970'],
      panama: ['507'],
      papua: ['675'],
      'papua new guinea': ['675'],
      paraguay: ['595'],
      peru: ['51'],
      philippines: ['63'],
      poland: ['48'],
      portugal: ['351'],
      'puerto rico': ['1'],
      qatar: ['974'],
      reunion: ['262'],
      romania: ['40'],
      rwanda: ['250'],
      'saint kitts and nevis': ['1'],
      'saint lucia': ['1'],
      'saint vincent and the grenadines': ['1'],
      salvador: ['503'],
      'el salvador': ['503'],
      samoa: ['685'],
      'sao tome and principe': ['239'],
      'saudi arabia': ['966'],
      senegal: ['221'],
      serbia: ['381'],
      seychelles: ['248'],
      'sierra leone': ['232'],
      singapore: ['65'],
      slovakia: ['421'],
      slovenia: ['386'],
      'solomon islands': ['677'],
      somalia: ['252'],
      'south africa': ['27'],
      'south korea': ['82'],
      'south sudan': ['211'],
      spain: ['34'],
      'sri lanka': ['94'],
      sudan: ['249'],
      suriname: ['597'],
      swaziland: ['268'],
      eswatini: ['268'],
      sweden: ['46'],
      switzerland: ['41'],
      syria: ['963'],
      taiwan: ['886'],
      tajikistan: ['992'],
      tanzania: ['255'],
      thailand: ['66'],
      th: ['66'],
      'timor leste': ['670'],
      togo: ['228'],
      tonga: ['676'],
      'trinidad and tobago': ['1'],
      tunisia: ['216'],
      turkey: ['90'],
      turkmenistan: ['993'],
      uae: ['971'],
      'united arab emirates': ['971'],
      uganda: ['256'],
      ukraine: ['380'],
      'united kingdom': ['44'],
      uk: ['44'],
      gb: ['44'],
      'great britain': ['44'],
      britain: ['44'],
      england: ['44'],
      uruguay: ['598'],
      usa: ['1'],
      'usa virtual': ['1'],
      us: ['1'],
      'united states': ['1'],
      'united states of america': ['1'],
      uzbekistan: ['998'],
      venezuela: ['58'],
      vietnam: ['84'],
      'western sahara': ['212'],
      yemen: ['967'],
      zambia: ['260'],
      zimbabwe: ['263'],
    };

    const COUNTRY_DIAL_CODE_PREFIXES = Array.from(
      new Set(Object.values(COUNTRY_DIAL_CODE_ALIASES).flat())
    ).sort((left, right) => right.length - left.length);

    const COUNTRY_LABEL_ALIASES = {
      canada: ['加拿大'],
      china: ['中国', '中国大陆'],
      france: ['法国'],
      germany: ['德国'],
      india: ['印度'],
      indonesia: ['印度尼西亚'],
      japan: ['日本'],
      malaysia: ['马来西亚'],
      philippines: ['菲律宾'],
      russia: ['俄罗斯'],
      singapore: ['新加坡'],
      thailand: ['泰国'],
      uk: ['英国'],
      'united kingdom': ['英国', 'uk', 'gb', 'great britain', 'britain', 'england'],
      'united states': ['美国', 'usa', 'us', 'united states of america'],
      'united states of america': ['美国', 'usa', 'us', 'united states'],
      usa: ['美国', 'us', 'united states', 'united states of america'],
      us: ['美国', 'usa', 'united states', 'united states of america'],
      vietnam: ['越南'],
    };

    function getCountryLabelSearchTerms(countryLabel = '') {
      const normalizedTargetLabel = normalizeCountryLabel(countryLabel);
      const terms = new Set();
      if (normalizedTargetLabel) {
        terms.add(normalizedTargetLabel);
      }
      for (const alias of COUNTRY_LABEL_ALIASES[normalizedTargetLabel] || []) {
        const normalizedAlias = normalizeCountryLabel(alias);
        if (normalizedAlias) {
          terms.add(normalizedAlias);
        }
      }
      return terms;
    }

    function getExpectedDialCodes({ phoneNumber = '', countryLabel = '' } = {}) {
      const expected = new Set();
      const phoneDigits = normalizePhoneDigits(phoneNumber);
      const normalizedCountryLabel = normalizeCountryLabel(countryLabel);

      if (phoneDigits) {
        for (const code of COUNTRY_DIAL_CODE_PREFIXES) {
          if (phoneDigits.startsWith(code)) {
            expected.add(code);
          }
        }
      }

      for (const code of COUNTRY_DIAL_CODE_ALIASES[normalizedCountryLabel] || []) {
        expected.add(code);
      }

      return expected;
    }

    function getPhoneDialCodeCandidates(phoneNumber = '') {
      const phoneDigits = normalizePhoneDigits(phoneNumber);
      if (!phoneDigits) {
        return [];
      }
      return COUNTRY_DIAL_CODE_PREFIXES.filter((code) => phoneDigits.startsWith(code));
    }

    function getCountryDialCodes(countryLabel = '') {
      const normalizedCountryLabel = normalizeCountryLabel(countryLabel);
      return new Set(COUNTRY_DIAL_CODE_ALIASES[normalizedCountryLabel] || []);
    }

    function getPreferredPhoneDialCode({ phoneNumber = '', countryLabel = '' } = {}) {
      const candidates = getPhoneDialCodeCandidates(phoneNumber);
      if (!candidates.length) {
        return '';
      }

      const isSharedDialCode = (code) => code === '1' || code === '7';
      const phoneDigits = normalizePhoneDigits(phoneNumber);
      const countryDialCodes = getCountryDialCodes(countryLabel);
      const matchingCountryCode = candidates.find((code) => countryDialCodes.has(code));
      if (matchingCountryCode) {
        return isSharedDialCode(matchingCountryCode) ? '' : matchingCountryCode;
      }

      const rawValue = String(phoneNumber || '').trim();
      const hasExplicitInternationalPrefix = /^\+|^00/.test(rawValue);
      if (hasExplicitInternationalPrefix) {
        return isSharedDialCode(candidates[0]) ? '' : candidates[0];
      }

      const longest = candidates[0];
      const looksLikeInternationalNumber = !isSharedDialCode(longest) && longest.length >= 2 && phoneDigits.length >= longest.length + 6;
      return looksLikeInternationalNumber ? longest : '';
    }

    const DIAL_CODE_PRIMARY_COUNTRY_TERMS = {
      44: ['united kingdom', 'uk', 'gb', 'great britain', 'britain', 'england', '英国'],
    };

    function getPrimaryCountrySearchTermsForDialCode(dialCode = '') {
      return new Set(
        (DIAL_CODE_PRIMARY_COUNTRY_TERMS[String(dialCode || '').trim()] || [])
          .map((term) => normalizeCountryLabel(term))
          .filter(Boolean)
      );
    }

    function doesOptionMatchSearchTerms(option, searchTerms = new Set()) {
      if (!option || !searchTerms?.size) {
        return false;
      }
      const optionLabel = normalizeCountryLabel(getOptionSearchLabel(option));
      if (!optionLabel) {
        return false;
      }
      return Array.from(searchTerms).some((term) => (
        optionLabel === term
        || optionLabel.includes(term)
        || term.includes(optionLabel)
      ));
    }

    function canCountryLabelMatchDialCode(countryLabel = '', dialCode = '') {
      const normalizedDialCode = normalizePhoneDigits(dialCode);
      if (!normalizedDialCode) {
        return true;
      }
      const countryDialCodes = getCountryDialCodes(countryLabel);
      return !countryDialCodes.size || countryDialCodes.has(normalizedDialCode);
    }

    function getCountryButtonText() {
      const form = getAddPhoneForm();
      if (!form) return '';
      const button = form.querySelector('button[aria-haspopup="listbox"]');
      if (!button) return '';
      const valueNode = button.querySelector('.react-aria-SelectValue');
      return String(valueNode?.textContent || button.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function getDisplayedDialCode() {
      const buttonDialCode = extractDialCodeFromText(getCountryButtonText());
      if (buttonDialCode) {
        return buttonDialCode;
      }

      const phoneInput = getPhoneInput();
      const fieldRoot = phoneInput?.closest('fieldset') || phoneInput?.closest('form') || getAddPhoneForm();
      if (!fieldRoot) {
        return '';
      }

      const visibleSpan = Array.from(fieldRoot.querySelectorAll('span'))
        .find((element) => isVisibleElement(element) && /^\d{1,4}$/.test(String(element.textContent || '').trim()));
      return String(visibleSpan?.textContent || '').trim();
    }

    function toNationalPhoneNumber(value, dialCode) {
      const digits = normalizePhoneDigits(value);
      const normalizedDialCode = normalizePhoneDigits(dialCode);
      if (!digits) {
        return '';
      }
      if (normalizedDialCode && digits.startsWith(normalizedDialCode) && digits.length > normalizedDialCode.length) {
        return digits.slice(normalizedDialCode.length);
      }
      return digits;
    }

    function toE164PhoneNumber(value, dialCode) {
      const digits = normalizePhoneDigits(value);
      const normalizedDialCode = normalizePhoneDigits(dialCode);
      if (!digits) {
        return '';
      }
      if (!normalizedDialCode) {
        return digits.startsWith('+') ? digits : `+${digits}`;
      }
      if (digits.startsWith(normalizedDialCode)) {
        return `+${digits}`;
      }
      if (digits.startsWith('0')) {
        return `+${normalizedDialCode}${digits.slice(1)}`;
      }
      return `+${normalizedDialCode}${digits}`;
    }

    function getAddPhoneForm() {
      return document.querySelector('form[action*="/add-phone" i]');
    }

    const PHONE_VERIFICATION_FORM_SELECTOR = [
      'form[action*="/phone-verification" i]',
      'form[action*="/contact-verification" i]',
    ].join(', ');
    const PHONE_VERIFICATION_RESEND_PATTERN = /resend|重新发送|再次发送|重发/i;

    function getPhoneVerificationForm() {
      const directForm = document.querySelector(PHONE_VERIFICATION_FORM_SELECTOR);
      if (directForm) {
        return directForm;
      }
      const codeInput = document.querySelector(
        'input[name="code"], input[autocomplete="one-time-code"], input[inputmode="numeric"]'
      );
      return codeInput?.closest?.('form') || null;
    }

    function getPhoneInput() {
      const form = getAddPhoneForm();
      if (!form) return null;
      const input = form.querySelector(
        'input[type="tel"], input[name="__reservedForPhoneNumberInput_tel"], input[autocomplete="tel"]'
      );
      return input && isVisibleElement(input) ? input : null;
    }

    function getHiddenPhoneNumberInput() {
      const form = getAddPhoneForm();
      if (!form) return null;
      return form.querySelector('input[name="phoneNumber"]');
    }

    function getCountrySelect() {
      const form = getAddPhoneForm();
      if (!form) return null;
      return form.querySelector('select');
    }

    function getSelectedCountryOption() {
      const select = getCountrySelect();
      if (!select || select.selectedIndex < 0) {
        return null;
      }
      return select.options[select.selectedIndex] || null;
    }

    function findCountryOptionFromCandidates(options, countryLabel, phoneNumber = '') {
      const doesNormalizedSearchTextContainTerm = (normalizedText, normalizedTerm) => {
        if (!normalizedText || !normalizedTerm) {
          return false;
        }
        if (normalizedText === normalizedTerm) {
          return true;
        }
        return ` ${normalizedText} `.includes(` ${normalizedTerm} `);
      };
      const getDialCodesFromSearchText = (searchText = '') => {
        const normalizedSearchText = normalizeCountryLabel(searchText);
        const dialCodes = new Set();
        if (!normalizedSearchText) {
          return dialCodes;
        }

        for (const [countryKey, codes] of Object.entries(COUNTRY_DIAL_CODE_ALIASES)) {
          const terms = new Set([
            countryKey,
            ...(COUNTRY_LABEL_ALIASES[countryKey] || []),
          ]);
          for (const term of terms) {
            const normalizedTerm = normalizeCountryLabel(term);
            if (doesNormalizedSearchTextContainTerm(normalizedSearchText, normalizedTerm)) {
              codes.forEach((code) => dialCodes.add(code));
              break;
            }
          }
        }

        return dialCodes;
      };
      const getOptionDialCodes = (option) => {
        const dialCodes = new Set();
        const directDialCode = extractDialCodeFromText(getOptionLabel(option));
        if (directDialCode) {
          dialCodes.add(directDialCode);
        }

        const searchText = getOptionSearchLabel(option);
        for (const code of getDialCodesFromSearchText(searchText)) {
          dialCodes.add(code);
        }
        return dialCodes;
      };
      const getPrimaryDialCode = (dialCodes) => Array.from(dialCodes || [])
        .sort((left, right) => right.length - left.length)[0] || '';
      const hasOptionDialCode = (option, dialCode) => {
        const normalizedDialCode = normalizePhoneDigits(dialCode);
        if (!normalizedDialCode) {
          return false;
        }
        return getOptionDialCodes(option).has(normalizedDialCode);
      };
      const getMatchingOptionDialCode = (option, expectedDialCodes) => Array.from(getOptionDialCodes(option))
        .filter((dialCode) => expectedDialCodes.has(dialCode) || (phoneDigits && phoneDigits.startsWith(dialCode)))
        .sort((left, right) => right.length - left.length)[0] || '';
      const normalizedTarget = normalizeCountryLabel(countryLabel);
      const expectedDialCodes = getExpectedDialCodes({ phoneNumber, countryLabel });
      const phoneDigits = normalizePhoneDigits(phoneNumber);
      if (!normalizedTarget && !expectedDialCodes.size) {
        return null;
      }

      const candidates = Array.from(options || []);
      const preferredPhoneDialCode = getPreferredPhoneDialCode({ phoneNumber, countryLabel });
      const canTrustCountryLabel = normalizedTarget
        && canCountryLabelMatchDialCode(countryLabel, preferredPhoneDialCode);

      if (canTrustCountryLabel) {
        const targetTerms = getCountryLabelSearchTerms(countryLabel);
        const labelAndDialMatch = candidates.find((option) => {
          if (!doesOptionMatchSearchTerms(option, targetTerms)) return false;
          if (!preferredPhoneDialCode) return true;
          return hasOptionDialCode(option, preferredPhoneDialCode);
        });
        if (labelAndDialMatch) {
          return labelAndDialMatch;
        }
      }

      if (preferredPhoneDialCode) {
        const phoneDialMatches = candidates.filter((option) => hasOptionDialCode(option, preferredPhoneDialCode));
        if (phoneDialMatches.length) {
          const primaryTerms = getPrimaryCountrySearchTermsForDialCode(preferredPhoneDialCode);
          const primaryMatch = phoneDialMatches.find((option) => doesOptionMatchSearchTerms(option, primaryTerms));
          return primaryMatch || phoneDialMatches[0];
        }
      }

      return candidates.find((option) => canTrustCountryLabel && normalizeCountryLabel(getOptionSearchLabel(option)) === normalizedTarget)
        || candidates.find((option) => {
          if (!canTrustCountryLabel) return false;
          const optionLabel = normalizeCountryLabel(getOptionSearchLabel(option));
          return optionLabel && (optionLabel.includes(normalizedTarget) || normalizedTarget.includes(optionLabel));
        })
        || candidates.find((option) => {
          const dialCode = getMatchingOptionDialCode(option, expectedDialCodes) || getPrimaryDialCode(getOptionDialCodes(option));
          return dialCode && expectedDialCodes.has(dialCode);
        })
        || null;
    }

    function findCountryOptionByLabel(countryLabel, phoneNumber = '') {
      const select = getCountrySelect();
      if (!select) {
        return null;
      }
      return findCountryOptionFromCandidates(Array.from(select.options), countryLabel, phoneNumber);
    }

    function getCountryButton() {
      const form = getAddPhoneForm();
      if (!form) return null;
      return form.querySelector('button[aria-haspopup="listbox"], [role="combobox"], button[aria-expanded]');
    }

    function getCountryListbox() {
      const listboxes = Array.from(document.querySelectorAll('[role="listbox"]'));
      return listboxes.find((listbox) => {
        if (!isVisibleElement(listbox)) return false;
        return Array.from(listbox.querySelectorAll('[role="option"], [role="menuitem"], li, button, [data-key], [data-value]'))
          .some((option) => {
            const text = getOptionLabel(option);
            return text && (extractDialCodeFromText(text) || normalizeCountryLabel(text));
          });
      }) || null;
    }

    function getCountryOptionCandidates(rootNode = document) {
      return Array.from(rootNode.querySelectorAll?.('[role="option"], [role="menuitem"], li, button, [data-key], [data-value]') || [])
        .filter((option) => {
          if (!isVisibleElement(option) || !isActionEnabled(option)) return false;
          const text = getOptionLabel(option);
          return Boolean(text && (extractDialCodeFromText(text) || text.length <= 120));
        });
    }

    function scrollCountryListbox(listbox) {
      if (!listbox) {
        return false;
      }
      const maxScrollTop = Math.max(0, (listbox.scrollHeight || 0) - (listbox.clientHeight || 0));
      const currentScrollTop = Math.max(0, Math.round(listbox.scrollTop || 0));
      if (!maxScrollTop || currentScrollTop >= maxScrollTop - 4) {
        return false;
      }

      const step = Math.max(180, Math.floor((listbox.clientHeight || 400) * 0.85));
      listbox.scrollTop = Math.min(maxScrollTop, currentScrollTop + step);
      listbox.dispatchEvent(new Event('scroll', { bubbles: true }));
      return Math.round(listbox.scrollTop || 0) !== currentScrollTop;
    }

    async function waitForVirtualCountryOption(countryLabel, phoneNumber = '', timeout = 6000) {
      const start = Date.now();
      const makeSnapshot = (option) => {
        const snapshot = {
          __phoneAuthCountrySnapshot: true,
          option,
          textContent: getOptionLabel(option),
          label: option?.label,
          value: String(option?.value || option?.getAttribute?.('data-value') || option?.getAttribute?.('data-key') || option?.id || '').trim(),
        };
        snapshot.getAttribute = (name) => {
          if (name === 'data-value' || name === 'data-key') return snapshot.value;
          if (name === 'aria-label') return option?.getAttribute?.('aria-label') || '';
          if (name === 'title') return option?.getAttribute?.('title') || '';
          return option?.getAttribute?.(name) || '';
        };
        return snapshot;
      };
      const snapshotId = (snapshot) => [
        snapshot.value || '',
        extractDialCodeFromText(getOptionLabel(snapshot)) || '',
        normalizeCountryLabel(getOptionSearchLabel(snapshot)) || '',
        getOptionLabel(snapshot) || '',
      ].join('|');
      const visibleSnapshots = (listbox) => getCountryOptionCandidates(listbox).map(makeSnapshot);
      const matchesSnapshot = (left, right) => {
        if (!left || !right) return false;
        const leftValue = String(left.value || left.getAttribute?.('data-key') || '').trim();
        const rightValue = String(right.value || right.getAttribute?.('data-key') || '').trim();
        if (leftValue && rightValue && leftValue === rightValue) return true;
        const leftText = getOptionLabel(left);
        const rightText = getOptionLabel(right);
        if (leftText && rightText && leftText === rightText) return true;
        return Boolean(
          extractDialCodeFromText(leftText)
          && extractDialCodeFromText(leftText) === extractDialCodeFromText(rightText)
          && normalizeCountryLabel(getOptionSearchLabel(left)) === normalizeCountryLabel(getOptionSearchLabel(right))
        );
      };
      const scrollTop = async (listbox) => {
        listbox.scrollTop = 0;
        listbox.dispatchEvent(new Event('scroll', { bubbles: true }));
        await sleep(180);
      };
      const collectAll = async (listbox) => {
        const seen = new Map();
        const addVisible = () => {
          for (const snapshot of visibleSnapshots(listbox)) {
            if (!getOptionLabel(snapshot)) continue;
            seen.set(snapshotId(snapshot), {
              ...snapshot,
              option: null,
            });
          }
        };
        await scrollTop(listbox);
        while (Date.now() - start < timeout) {
          throwIfStopped();
          addVisible();
          if (!scrollCountryListbox(listbox)) {
            addVisible();
            break;
          }
          await sleep(180);
        }
        return Array.from(seen.values());
      };
      const renderForClick = async (target, listbox) => {
        await scrollTop(listbox);
        while (Date.now() - start < timeout) {
          throwIfStopped();
          const visible = visibleSnapshots(listbox);
          const current = visible.find((candidate) => matchesSnapshot(candidate, target));
          if (current) return current;
          if (!scrollCountryListbox(listbox)) return null;
          await sleep(180);
        }
        return null;
      };

      while (Date.now() - start < timeout) {
        throwIfStopped();
        const listbox = getCountryListbox();
        if (listbox) {
          const allOptions = await collectAll(listbox);
          const match = findCountryOptionFromCandidates(allOptions, countryLabel, phoneNumber);
          if (!match) return null;
          return await renderForClick(match, listbox) || match;
        }
        await sleep(100);
      }
      return null;
    }

    async function ensureCountrySelected(countryLabel, phoneNumber = '') {
      const select = getCountrySelect();
      if (!select) {
        const countryButton = getCountryButton();
        if (!countryButton) {
          return false;
        }

        const currentText = getCountryButtonText();
        const currentDialCode = extractDialCodeFromText(currentText);
        const preferredPhoneDialCode = getPreferredPhoneDialCode({ phoneNumber, countryLabel });
        const currentCountryMatchesLabel = doesOptionMatchSearchTerms(
          {
            textContent: currentText,
            getAttribute: () => '',
          },
          getCountryLabelSearchTerms(countryLabel)
        );
        const canTrustLabel = canCountryLabelMatchDialCode(countryLabel, preferredPhoneDialCode);
        if (
          currentDialCode
          && preferredPhoneDialCode
          && currentDialCode === preferredPhoneDialCode
          && (!canTrustLabel || currentCountryMatchesLabel)
        ) {
          return true;
        }

        await humanPause(250, 700);
        simulateClick(countryButton);
        const targetOption = await waitForVirtualCountryOption(countryLabel, phoneNumber);
        if (!targetOption) {
          throw new Error(`Add-phone page is missing the country option for "${countryLabel}".`);
        }
        await humanPause(250, 700);
        simulateClick(targetOption.option || targetOption);
        await sleep(350);
        return true;
      }

      const targetOption = findCountryOptionByLabel(countryLabel, phoneNumber);
      if (!targetOption) {
        throw new Error(`Add-phone page is missing the country option for "${countryLabel}".`);
      }

      const selectedOption = getSelectedCountryOption();
      if (selectedOption && normalizeCountryLabel(getOptionLabel(selectedOption)) === normalizeCountryLabel(getOptionLabel(targetOption))) {
        return true;
      }

      select.value = String(targetOption.value || '');
      dispatchInputEvents(select);
      await sleep(250);

      const nextSelectedOption = getSelectedCountryOption();
      return Boolean(
        nextSelectedOption
        && normalizeCountryLabel(getOptionLabel(nextSelectedOption)) === normalizeCountryLabel(getOptionLabel(targetOption))
      );
    }

    function getAddPhoneSubmitButton() {
      const form = getAddPhoneForm();
      if (!form) return null;
      const buttons = Array.from(form.querySelectorAll('button[type="submit"], input[type="submit"]'));
      return buttons.find((button) => isVisibleElement(button) && isActionEnabled(button))
        || buttons.find((button) => isVisibleElement(button))
        || null;
    }

    function getPhoneVerificationCodeInput() {
      const form = getPhoneVerificationForm();
      const rootNode = form || document;
      const input = rootNode.querySelector(
        'input[name="code"], input[autocomplete="one-time-code"], input[inputmode="numeric"]'
      );
      return input && isVisibleElement(input) ? input : null;
    }

    function getPhoneVerificationSubmitButton(codeInput = null) {
      const form = getPhoneVerificationForm();
      const roots = [];
      if (form) roots.push(form);
      const inputRoot = codeInput?.closest?.('form')
        || codeInput?.closest?.('main')
        || codeInput?.closest?.('section')
        || codeInput?.parentElement
        || null;
      if (inputRoot && !roots.includes(inputRoot)) roots.push(inputRoot);
      roots.push(document);

      const seen = new Set();
      const buttons = roots
        .flatMap((rootNode) => Array.from(rootNode.querySelectorAll?.('button, input[type="submit"], input[type="button"]') || []))
        .filter((button) => {
          if (!button || seen.has(button)) return false;
          seen.add(button);
          return true;
        });
      const submitCandidates = buttons.filter((button) => {
        const intent = String(button.getAttribute?.('value') || '').trim().toLowerCase();
        const text = getActionText(button);
        if (intent === 'resend' || PHONE_VERIFICATION_RESEND_PATTERN.test(text)) return false;
        return button.type === 'submit'
          || button.getAttribute?.('type') === 'submit'
          || /continue|next|submit|verify|完成|继续|下一步|提交|验证/i.test(text);
      });
      const fallbackCandidates = submitCandidates.length
        ? submitCandidates
        : buttons.filter((button) => !PHONE_VERIFICATION_RESEND_PATTERN.test(getActionText(button)));

      return fallbackCandidates.find((button) => isVisibleElement(button) && isActionEnabled(button))
        || fallbackCandidates.find((button) => isVisibleElement(button))
        || null;
    }

    function triggerPhoneVerificationSubmitFallback(codeInput) {
      const form = getPhoneVerificationForm() || codeInput?.closest?.('form') || null;
      if (form && typeof form.requestSubmit === 'function') {
        form.requestSubmit();
        return true;
      }
      if (form && typeof form.submit === 'function') {
        form.submit();
        return true;
      }
      if (codeInput) {
        codeInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
        codeInput.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
        codeInput.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
        return true;
      }
      return false;
    }

    function getPhoneVerificationResendButton(options = {}) {
      const { allowDisabled = false } = options;
      const form = getPhoneVerificationForm();
      const roots = [form, document].filter(Boolean);
      const seen = new Set();
      const buttons = roots
        .flatMap((rootNode) => Array.from(rootNode.querySelectorAll?.('button, input[type="submit"], input[type="button"]') || []))
        .filter((button) => {
          if (!button || seen.has(button)) return false;
          seen.add(button);
          return true;
        });
      return buttons.find((button) => {
        if (!isVisibleElement(button)) return false;
        if (!allowDisabled && !isActionEnabled(button)) return false;
        const intent = String(button.getAttribute('value') || '').trim().toLowerCase();
        if (intent === 'resend') return true;
        return PHONE_VERIFICATION_RESEND_PATTERN.test(getActionText(button));
      }) || null;
    }

    function getPhoneVerificationDisplayedPhone() {
      const text = getPageTextSnapshot();
      const matches = text.match(/\+\d[\d\s-]{6,}\d/g);
      return matches?.[0] ? matches[0].replace(/\s+/g, ' ').trim() : '';
    }

    const PHONE_VERIFICATION_NUMBER_BLOCKED_PATTERN = /(?:无法|不能|未能).{0,20}(?:电话号码|号码).{0,20}(?:文本消息|短信)|(?:unable(?:\s+to)?|cannot|can't|could\s+not|failed\s+to)\s+send\s+(?:a\s+)?text\s+message\s+to\s+(?:this\s+)?phone\s+number/i;

    function getPhoneVerificationNumberBlockedText() {
      const roots = [getPhoneVerificationForm(), document].filter(Boolean);
      const selectors = [
        '.react-aria-FieldError',
        '[slot="errorMessage"]',
        '[id$="-error"]',
        '[role="alert"]',
        '[aria-live="assertive"]',
        '[class*="error" i]',
      ];
      const seen = new Set();
      const messages = [];

      for (const rootNode of roots) {
        for (const selector of selectors) {
          const elements = Array.from(rootNode.querySelectorAll?.(selector) || []);
          for (const element of elements) {
            if (!element || seen.has(element)) {
              continue;
            }
            seen.add(element);
            const text = String(element.textContent || '').replace(/\s+/g, ' ').trim();
            if (text) {
              messages.push(text);
            }
          }
        }
      }

      const directMatch = messages.find((text) => PHONE_VERIFICATION_NUMBER_BLOCKED_PATTERN.test(text));
      if (directMatch) {
        return directMatch;
      }

      const pageText = getPageTextSnapshot();
      const pageMatch = String(pageText || '').match(PHONE_VERIFICATION_NUMBER_BLOCKED_PATTERN);
      return String(pageMatch?.[0] || '').trim();
    }

    function buildReplacePhoneNumberResult(errorText = '') {
      return {
        replacePhoneNumber: true,
        errorText: String(errorText || '').trim() || '无法向此电话号码发送文本消息',
        url: location.href,
      };
    }

    function inspectPhoneVerificationState() {
      const blockedText = getPhoneVerificationNumberBlockedText();
      const resendButton = getPhoneVerificationResendButton({ allowDisabled: true });
      return {
        phoneVerificationPage: isPhoneVerificationPageReady(),
        displayedPhone: getPhoneVerificationDisplayedPhone(),
        blockedText: String(blockedText || '').trim(),
        errorText: String(blockedText || '').trim(),
        replacePhoneNumber: Boolean(blockedText),
        resendButtonVisible: Boolean(resendButton && isVisibleElement(resendButton)),
        resendButtonEnabled: Boolean(resendButton && isVisibleElement(resendButton) && isActionEnabled(resendButton)),
        url: location.href,
      };
    }

    async function waitForAddPhoneReady(timeout = 20000) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        throwIfStopped();
        if (isAddPhonePageReady()) {
          return true;
        }
        await sleep(150);
      }
      throw new Error('Timed out waiting for add-phone page.');
    }

    async function waitForPhoneVerificationReady(timeout = 20000) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        throwIfStopped();
        if (isPhoneVerificationPageReady()) {
          return {
            phoneVerificationPage: true,
            displayedPhone: getPhoneVerificationDisplayedPhone(),
            url: location.href,
          };
        }
        await sleep(150);
      }
      throw new Error('Timed out waiting for phone verification page.');
    }

    async function submitPhoneNumber(payload = {}) {
      const countryLabel = String(payload.countryLabel || '').trim();
      if (!countryLabel) {
        throw new Error('Missing country label for add-phone submission.');
      }

      await waitForAddPhoneReady();
      const countrySelected = await ensureCountrySelected(countryLabel, payload.phoneNumber);
      if (!countrySelected) {
        throw new Error(`Failed to select "${countryLabel}" on the add-phone page.`);
      }

      const dialCode = getDisplayedDialCode();
      if (!dialCode) {
        throw new Error(`Could not determine the dial code for "${countryLabel}" on the add-phone page.`);
      }

      const phoneNumber = toE164PhoneNumber(payload.phoneNumber, dialCode);
      const nationalPhoneNumber = toNationalPhoneNumber(payload.phoneNumber, dialCode);
      if (!phoneNumber || !nationalPhoneNumber) {
        throw new Error('Missing phone number for add-phone submission.');
      }

      const phoneInput = getPhoneInput() || await waitForElement(
        'input[type="tel"], input[name="__reservedForPhoneNumberInput_tel"], input[autocomplete="tel"]',
        10000
      );
      const hiddenPhoneNumberInput = getHiddenPhoneNumberInput();
      const submitButton = getAddPhoneSubmitButton();

      if (!phoneInput) {
        throw new Error('Add-phone page is missing the phone number input.');
      }
      if (!submitButton) {
        throw new Error('Add-phone page is missing the submit button.');
      }

      await humanPause(250, 700);
      fillInput(phoneInput, nationalPhoneNumber);
      if (hiddenPhoneNumberInput) {
        hiddenPhoneNumberInput.value = phoneNumber;
        dispatchInputEvents(hiddenPhoneNumberInput);
      }
      await sleep(250);
      simulateClick(submitButton);
      return waitForPhoneVerificationReady();
    }

    function getSignupPostVerificationOutcome(options = {}) {
      if (Number(options.step) !== 4 || typeof isSignupPostVerificationReady !== 'function') {
        return null;
      }

      try {
        const state = isSignupPostVerificationReady();
        if (!state) {
          return null;
        }
        return {
          success: true,
          skipProfileStep: Boolean(state.skipProfileStep),
          state: state.state || '',
          url: state.url || location.href,
        };
      } catch (_) {
        return null;
      }
    }

    async function waitForPhoneVerificationOutcome(timeout = 30000, options = {}) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        throwIfStopped();

        const signupOutcome = getSignupPostVerificationOutcome(options);
        if (signupOutcome) {
          return signupOutcome;
        }

        const blockedText = getPhoneVerificationNumberBlockedText();
        if (blockedText) {
          return buildReplacePhoneNumberResult(blockedText);
        }

        const errorText = getVerificationErrorText();
        if (errorText) {
          return {
            invalidCode: true,
            errorText,
            url: location.href,
          };
        }

        if (isConsentReady()) {
          return {
            success: true,
            consentReady: true,
            url: location.href,
          };
        }

        if (isAddPhonePageReady()) {
          return {
            returnedToAddPhone: true,
            url: location.href,
          };
        }

        await sleep(150);
      }

      const signupOutcome = getSignupPostVerificationOutcome(options);
      if (signupOutcome) {
        return signupOutcome;
      }

      const blockedText = getPhoneVerificationNumberBlockedText();
      if (blockedText) {
        return buildReplacePhoneNumberResult(blockedText);
      }

      if (isPhoneVerificationPageReady()) {
        return {
          invalidCode: true,
          errorText: getVerificationErrorText() || 'Phone verification page stayed in place after code submission.',
          url: location.href,
        };
      }

      return {
        success: true,
        assumed: true,
        url: location.href,
      };
    }

    async function submitPhoneVerificationCode(payload = {}) {
      const code = String(payload.code || '').trim();
      if (!code) {
        throw new Error('Missing phone verification code.');
      }

      await waitForPhoneVerificationReady();
      const codeInput = getPhoneVerificationCodeInput() || await waitForElement(
        'input[name="code"], input[autocomplete="one-time-code"], input[inputmode="numeric"]',
        10000
      );

      if (!codeInput) {
        throw new Error('Phone verification page is missing the code input.');
      }

      await humanPause(250, 700);
      fillInput(codeInput, code);
      await sleep(250);
      const submitButton = getPhoneVerificationSubmitButton(codeInput);
      if (submitButton) {
        simulateClick(submitButton);
      } else if (!triggerPhoneVerificationSubmitFallback(codeInput)) {
        throw new Error('Phone verification page is missing the submit button.');
      }
      return waitForPhoneVerificationOutcome(30000, payload);
    }

    async function resendPhoneVerificationCode(timeout = 45000) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        throwIfStopped();
        const blockedText = getPhoneVerificationNumberBlockedText();
        if (blockedText) {
          return buildReplacePhoneNumberResult(blockedText);
        }
        const resendButton = getPhoneVerificationResendButton({ allowDisabled: true });
        if (resendButton && isActionEnabled(resendButton)) {
          await humanPause(250, 700);
          simulateClick(resendButton);
          const clickStartedAt = Date.now();
          while (Date.now() - clickStartedAt < 2500) {
            throwIfStopped();
            const nextBlockedText = getPhoneVerificationNumberBlockedText();
            if (nextBlockedText) {
              return buildReplacePhoneNumberResult(nextBlockedText);
            }
            await sleep(150);
          }
          return {
            resent: true,
            url: location.href,
          };
        }
        await sleep(250);
      }

      throw new Error('Timed out waiting for the phone verification resend button.');
    }

    async function returnToAddPhone(timeout = 20000) {
      if (isAddPhonePageReady()) {
        return {
          addPhonePage: true,
          url: location.href,
        };
      }

      if (!isPhoneVerificationPageReady()) {
        throw new Error('The auth page is not currently on phone verification or add-phone page.');
      }

      location.assign('/add-phone');
      await waitForAddPhoneReady(timeout);
      return {
        addPhonePage: true,
        url: location.href,
      };
    }

    return {
      getPhoneVerificationDisplayedPhone,
      inspectPhoneVerificationState,
      isPhoneVerificationPageReady,
      resendPhoneVerificationCode,
      returnToAddPhone,
      submitPhoneNumber,
      submitPhoneVerificationCode,
      toE164PhoneNumber,
    };
  }

  return {
    createPhoneAuthHelpers,
  };
});
