// content/qq-mail.js — QQ 邮箱内容脚本（步骤 4、7、8）
// 注入域名：mail.qq.com, wx.mail.qq.com
// 说明：优先识别新邮件；若邮件在轮询开始前已到达，则结合时间窗口和正文兜底识别验证码。

const QQ_MAIL_PREFIX = '[MultiPage:qq-mail]';
const QQ_MAIL_SEEN_CODES_SESSION_KEY = 'qqMailSeenCodes';
const isTopFrame = window === window.top;

console.log(QQ_MAIL_PREFIX, 'Content script loaded on', location.href, 'frame:', isTopFrame ? 'top' : 'child');

let seenCodes = new Set();

async function loadSeenCodes() {
  try {
    const data = await chrome.storage.session.get(QQ_MAIL_SEEN_CODES_SESSION_KEY);
    if (Array.isArray(data?.[QQ_MAIL_SEEN_CODES_SESSION_KEY])) {
      seenCodes = new Set(data[QQ_MAIL_SEEN_CODES_SESSION_KEY].filter(Boolean));
      console.log(QQ_MAIL_PREFIX, `Loaded ${seenCodes.size} previously seen codes`);
    }
  } catch (err) {
    console.warn(QQ_MAIL_PREFIX, 'Session storage unavailable, using in-memory seen codes:', err?.message || err);
  }
}

async function persistSeenCodes() {
  try {
    await chrome.storage.session.set({
      [QQ_MAIL_SEEN_CODES_SESSION_KEY]: [...seenCodes],
    });
  } catch (err) {
    console.warn(QQ_MAIL_PREFIX, 'Could not persist seen codes, continuing in-memory only:', err?.message || err);
  }
}

loadSeenCodes();

// ============================================================
// 消息处理
// ============================================================

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'POLL_EMAIL') {
    return;
  }
  if (!isTopFrame) {
    sendResponse({ ok: false, reason: 'wrong-frame' });
    return;
  }

  resetStopState();
  handlePollEmail(message.step, message.payload).then((result) => {
    sendResponse(result);
  }).catch((err) => {
    if (isStopError(err)) {
      log(`步骤 ${message.step}：已被用户停止。`, 'warn');
      sendResponse({ stopped: true, error: err.message });
      return;
    }
    log(`步骤 ${message.step}：邮箱轮询失败：${err.message}`, 'warn');
    sendResponse({ error: err.message });
  });
  return true;
});

// ============================================================
// 基础工具
// ============================================================

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function isVisibleNode(node) {
  if (!node || node.hidden) {
    return false;
  }

  const style = typeof window.getComputedStyle === 'function'
    ? window.getComputedStyle(node)
    : null;
  if (style && (style.display === 'none' || style.visibility === 'hidden')) {
    return false;
  }

  const rect = typeof node.getBoundingClientRect === 'function'
    ? node.getBoundingClientRect()
    : null;
  if (rect && rect.width <= 0 && rect.height <= 0) {
    return false;
  }

  return true;
}

function getTextBySelectors(root, selectors = []) {
  for (const selector of selectors) {
    const nodes = root?.querySelectorAll?.(selector) || [];
    for (const node of nodes) {
      const texts = [
        node.getAttribute?.('title'),
        node.getAttribute?.('aria-label'),
        node.textContent,
      ];
      for (const text of texts) {
        const normalized = normalizeText(text);
        if (normalized) {
          return normalized;
        }
      }
    }
  }
  return '';
}

function getMailSenderText(item) {
  return getTextBySelectors(item, [
    '.cmp-account-nick',
    '[class*="sender"]',
    '[class*="from"]',
    '[data-sender]',
  ]);
}

function getMailSubjectText(item) {
  return getTextBySelectors(item, [
    '.mail-subject',
    '[class*="subject"]',
    '[data-subject]',
    'strong',
    'b',
  ]);
}

function getMailDigestText(item) {
  return getTextBySelectors(item, [
    '.mail-digest',
    '[class*="digest"]',
    '[class*="preview"]',
    '[class*="snippet"]',
    '[data-digest]',
  ]);
}

function getMailRowText(item) {
  const ariaLabel = normalizeText(item?.getAttribute?.('aria-label'));
  const sender = getMailSenderText(item);
  const subject = getMailSubjectText(item);
  const digest = getMailDigestText(item);
  const textContent = normalizeText(item?.textContent || '');
  return normalizeText([ariaLabel, sender, subject, digest, textContent].filter(Boolean).join(' '));
}

function isLikelyMailItemNode(node) {
  if (!isVisibleNode(node)) {
    return false;
  }
  if (node.matches?.('.mail-list-page-item[data-mailid], [data-mailid]')) {
    return true;
  }
  if (node.querySelector?.('.mail-subject, .mail-digest, .cmp-account-nick, [class*="subject"], [class*="digest"]')) {
    return true;
  }

  const summaryText = normalizeText(
    node.getAttribute?.('aria-label')
    || node.getAttribute?.('title')
    || node.textContent
  );
  if (!summaryText) {
    return false;
  }

  return /发件人|验证码|verification|chatgpt|openai|code|log-?in/i.test(summaryText);
}

function findMailItems() {
  const selectorGroups = [
    '.mail-list-page-item[data-mailid]',
    '[data-mailid]',
    '[role="option"][aria-label]',
    '[role="listitem"][aria-label]',
    'tr[aria-label]',
    'li[aria-label]',
    'div[aria-label]',
  ];

  for (const selector of selectorGroups) {
    const matches = Array.from(document.querySelectorAll(selector)).filter(isLikelyMailItemNode);
    if (matches.length > 0) {
      return matches;
    }
  }

  return [];
}

function getMailItemId(item, index = 0) {
  const candidates = [
    item?.getAttribute?.('data-mailid'),
    item?.getAttribute?.('id'),
    item?.getAttribute?.('data-id'),
    item?.dataset?.mailid,
    item?.dataset?.id,
    item?.getAttribute?.('data-key'),
  ].filter(Boolean);

  if (candidates.length > 0) {
    return String(candidates[0]);
  }

  return `${index}|${getMailRowText(item).slice(0, 240)}`;
}

function getCurrentMailIds(items = []) {
  const ids = new Set();
  const sourceItems = items.length > 0 ? items : findMailItems();
  sourceItems.forEach((item, index) => {
    ids.add(getMailItemId(item, index));
  });
  return ids;
}

function normalizeMinuteTimestamp(timestamp) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return 0;
  }
  const date = new Date(timestamp);
  date.setSeconds(0, 0);
  return date.getTime();
}

function parseQqMailTimestamp(rawText) {
  const text = normalizeText(rawText);
  if (!text) {
    return null;
  }

  let match = text.match(/(\d{4})[/-年](\d{1,2})[/-月](\d{1,2})[日\s]+(\d{1,2}):(\d{2})/);
  if (match) {
    const [, year, month, day, hour, minute] = match;
    return new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      0,
      0
    ).getTime();
  }

  match = text.match(/(\d{1,2})[/-月](\d{1,2})[日\s]+(\d{1,2}):(\d{2})/);
  if (match) {
    const [, month, day, hour, minute] = match;
    const now = new Date();
    return new Date(
      now.getFullYear(),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      0,
      0
    ).getTime();
  }

  match = text.match(/今天\s*(\d{1,2}):(\d{2})/);
  if (match) {
    const [, hour, minute] = match;
    const now = new Date();
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      Number(hour),
      Number(minute),
      0,
      0
    ).getTime();
  }

  match = text.match(/昨天\s*(\d{1,2}):(\d{2})/);
  if (match) {
    const [, hour, minute] = match;
    const now = new Date();
    now.setDate(now.getDate() - 1);
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      Number(hour),
      Number(minute),
      0,
      0
    ).getTime();
  }

  match = text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (match) {
    const [, hour, minute] = match;
    const now = new Date();
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      Number(hour),
      Number(minute),
      0,
      0
    ).getTime();
  }

  return null;
}

function isLikelyMailTimestampText(value) {
  const text = normalizeText(value);
  if (!text) {
    return false;
  }
  return /(\d{4})[/-年](\d{1,2})[/-月](\d{1,2})[日\s]+(\d{1,2}):(\d{2})|(\d{1,2})[/-月](\d{1,2})[日\s]+(\d{1,2}):(\d{2})|今天\s*\d{1,2}:\d{2}|昨天\s*\d{1,2}:\d{2}|\b\d{1,2}:\d{2}\b/.test(text);
}

function collectMailTimestampCandidates(item) {
  const candidates = [];
  const seen = new Set();
  const pushCandidate = (value) => {
    const normalized = normalizeText(value);
    if (!normalized || seen.has(normalized) || !isLikelyMailTimestampText(normalized)) {
      return;
    }
    seen.add(normalized);
    candidates.push(normalized);
  };

  const priorityNodes = item?.querySelectorAll?.('.mail-time, [class*="time"], [class*="date"], time, [title], [aria-label]') || [];
  priorityNodes.forEach((node) => {
    pushCandidate(node.getAttribute?.('title'));
    pushCandidate(node.getAttribute?.('aria-label'));
    pushCandidate(node.textContent);
  });

  const textNodes = item?.querySelectorAll?.('span, div, td, strong, b') || [];
  textNodes.forEach((node) => {
    const text = normalizeText(node.textContent);
    if (text && text.length <= 32) {
      pushCandidate(text);
    }
  });

  pushCandidate(item?.getAttribute?.('aria-label'));
  pushCandidate(item?.getAttribute?.('title'));
  return candidates;
}

function getMailTimestamp(item) {
  const candidates = collectMailTimestampCandidates(item);
  for (const candidate of candidates) {
    const parsed = parseQqMailTimestamp(candidate);
    if (parsed) {
      return parsed;
    }
  }
  return null;
}

function collectOpenedMailTextCandidates() {
  const texts = [];
  const seen = new Set();
  const pushText = (value) => {
    const normalized = normalizeText(value);
    if (!normalized || seen.has(normalized)) {
      return;
    }
    seen.add(normalized);
    texts.push(normalized);
  };

  const selectors = [
    '.mail-detail',
    '.mail-detail-content',
    '.mail-content',
    '.mail-reader',
    '[class*="mail-detail"]',
    '[class*="mailDetail"]',
    '[class*="mail-content"]',
    '[class*="mailContent"]',
    '[class*="mail-reader"]',
    '[class*="mailReader"]',
    '[class*="mail-body"]',
    '[class*="mailBody"]',
    '[role="main"]',
  ];

  selectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((node) => {
      pushText(node.innerText || node.textContent);
    });
  });

  document.querySelectorAll('iframe').forEach((frame) => {
    try {
      pushText(frame.contentDocument?.body?.innerText || frame.contentDocument?.body?.textContent);
    } catch {
      // Ignore cross-frame access errors and keep trying other candidates.
    }
  });

  pushText(document.body?.innerText || document.body?.textContent);
  return texts.sort((left, right) => right.length - left.length);
}

function selectOpenedMailTextCandidate(item, candidates = [], options = {}) {
  const subject = normalizeText(getMailSubjectText(item)).toLowerCase();
  const sender = normalizeText(getMailSenderText(item)).toLowerCase();
  const targetEmail = normalizeText(options.targetEmail || '').toLowerCase();
  const excludedSet = new Set((options.excludedTexts || []).map((value) => normalizeText(value)));
  const allowExcludedFallback = options.allowExcludedFallback !== false;

  const pickCandidate = (source) => source.find((candidate) => {
    const lower = candidate.toLowerCase();
    if (targetEmail && lower.includes(targetEmail)) {
      return true;
    }
    if (subject && lower.includes(subject)) {
      return true;
    }
    if (sender && lower.includes(sender)) {
      return true;
    }
    return Boolean(extractVerificationCode(candidate) && /chatgpt|openai|verification|验证码|log-?in\s+code/i.test(lower));
  }) || source[0] || '';

  const filteredCandidates = candidates.filter((candidate) => !excludedSet.has(normalizeText(candidate)));
  const preferred = pickCandidate(filteredCandidates);
  if (preferred || !allowExcludedFallback) {
    return preferred;
  }

  return pickCandidate(candidates);
}

function readOpenedMailText(item, options = {}) {
  const candidates = collectOpenedMailTextCandidates();
  return selectOpenedMailTextCandidate(item, candidates, options);
}

async function returnToInbox() {
  const inboxSelectors = [
    '[title="收件箱"]',
    '[aria-label="收件箱"]',
    'a[href*="inbox"]',
    '[class*="folder-item"][class*="inbox"]',
    '[class*="mail-folder"][title*="收件箱"]',
  ];

  for (const selector of inboxSelectors) {
    const inboxLink = document.querySelector(selector);
    if (!inboxLink) {
      continue;
    }
    if (typeof simulateClick === 'function') {
      simulateClick(inboxLink);
    } else {
      inboxLink.click();
    }
    break;
  }

  for (let i = 0; i < 20; i += 1) {
    if (findMailItems().length > 0) {
      return true;
    }
    await sleep(250);
  }

  return false;
}

async function openMailAndGetMessageText(item, options = {}) {
  const beforeCandidates = collectOpenedMailTextCandidates();
  const beforeText = selectOpenedMailTextCandidate(item, beforeCandidates, {
    targetEmail: options.targetEmail || '',
  });
  if (typeof simulateClick === 'function') {
    simulateClick(item);
  } else {
    item.click();
  }

  let openedText = '';
  for (let i = 0; i < 24; i += 1) {
    await sleep(250);
    const candidate = readOpenedMailText(item, {
      excludedTexts: beforeCandidates,
      allowExcludedFallback: false,
      targetEmail: options.targetEmail || '',
    });
    if (!candidate) {
      continue;
    }
    openedText = candidate;
    if (extractVerificationCode(candidate)) {
      break;
    }
    if (candidate !== beforeText && candidate.length > beforeText.length + 24) {
      break;
    }
  }

  await returnToInbox();
  return openedText;
}

// ============================================================
// 刷新收件箱
// ============================================================

async function refreshInbox() {
  const directRefresh = document.querySelector('[class*="refresh"], [title*="刷新"], [aria-label*="刷新"]');
  if (directRefresh) {
    simulateClick(directRefresh);
    console.log(QQ_MAIL_PREFIX, 'Clicked refresh button');
    await sleep(800);
    return;
  }

  const actionCandidates = Array.from(document.querySelectorAll('button, a, [role="button"], [role="link"], .nui-btn'));
  const actionRefresh = actionCandidates.find((node) => /刷新|收信|refresh/i.test(normalizeText(node.textContent || node.getAttribute?.('title') || node.getAttribute?.('aria-label'))));
  if (actionRefresh) {
    simulateClick(actionRefresh);
    console.log(QQ_MAIL_PREFIX, 'Clicked refresh-like action');
    await sleep(800);
    return;
  }

  const sidebarInbox = document.querySelector('a[href*="inbox"], [class*="folder-item"][class*="inbox"], [title="收件箱"]');
  if (sidebarInbox) {
    simulateClick(sidebarInbox);
    console.log(QQ_MAIL_PREFIX, 'Clicked sidebar inbox');
    await sleep(800);
    return;
  }

  console.log(QQ_MAIL_PREFIX, 'Could not find refresh button');
}

// ============================================================
// 验证码提取
// ============================================================

function extractVerificationCode(text) {
  const normalized = String(text || '');

  const matchCn = normalized.match(/(?:代码为|验证码[^0-9]*?)[\s：:]*(\d{6})/i);
  if (matchCn) {
    return matchCn[1];
  }

  const matchOpenAiLogin = normalized.match(/(?:chatgpt\s+log-?in\s+code|enter\s+this\s+code|temporary\s+verification\s+code)[^0-9]{0,32}(\d{6})/i);
  if (matchOpenAiLogin) {
    return matchOpenAiLogin[1];
  }

  const matchEn = normalized.match(/code[:\s]+is[:\s]+(\d{6})|code[:\s]+(\d{6})/i);
  if (matchEn) {
    return matchEn[1] || matchEn[2];
  }

  const match6 = normalized.match(/\b(\d{6})\b/);
  if (match6) {
    return match6[1];
  }

  return null;
}

// ============================================================
// 邮件轮询
// ============================================================

async function handlePollEmail(step, payload) {
  const {
    senderFilters = [],
    subjectFilters = [],
    targetEmail = '',
    maxAttempts = 5,
    intervalMs = 3000,
    excludeCodes = [],
    filterAfterTimestamp = 0,
  } = payload || {};
  const excludedCodeSet = new Set((excludeCodes || []).filter(Boolean));
  const filterAfterMinute = normalizeMinuteTimestamp(Number(filterAfterTimestamp) || 0);

  log(`步骤 ${step}：开始轮询 QQ 邮箱（最多 ${maxAttempts} 次，每 ${intervalMs / 1000} 秒一次）`);
  if (filterAfterMinute) {
    log(`步骤 ${step}：仅优先匹配 ${new Date(filterAfterMinute).toLocaleString('zh-CN', { hour12: false })} 及之后时间的邮件。`, 'info');
  }

  try {
    await waitForElement('.mail-list-page-item, [data-mailid], [role="option"][aria-label], [role="listitem"][aria-label]', 10000);
  } catch {
    // Keep trying with the generic list probe below.
  }

  let items = [];
  for (let i = 0; i < 20; i += 1) {
    items = findMailItems();
    if (items.length > 0) {
      break;
    }
    await sleep(500);
  }

  if (items.length === 0) {
    await refreshInbox();
    await sleep(1500);
    items = findMailItems();
  }

  if (items.length === 0) {
    throw new Error('邮件列表未加载完成，请确认 QQ 邮箱已打开收件箱。');
  }

  log(`步骤 ${step}：邮件列表已加载，共 ${items.length} 封邮件`);

  const existingMailIds = getCurrentMailIds(items);
  log(`步骤 ${step}：已将当前 ${existingMailIds.size} 封邮件标记为旧邮件快照`);

  const FALLBACK_AFTER = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    log(`步骤 ${step}：正在轮询 QQ 邮箱，第 ${attempt}/${maxAttempts} 次`);

    if (attempt > 1) {
      await refreshInbox();
      await sleep(1000);
    }

    const allItems = findMailItems();
    const useFallback = attempt > FALLBACK_AFTER;

    for (let index = 0; index < allItems.length; index += 1) {
      const item = allItems[index];
      const mailId = getMailItemId(item, index);
      const mailTimestamp = getMailTimestamp(item);
      const mailMinute = normalizeMinuteTimestamp(mailTimestamp || 0);
      const isExplicitlyTooOld = Boolean(filterAfterMinute && mailMinute && mailMinute < filterAfterMinute);
      const isFreshByTime = Boolean(filterAfterMinute && mailMinute && mailMinute >= filterAfterMinute);

      if (isExplicitlyTooOld) {
        continue;
      }

      if (!useFallback && existingMailIds.has(mailId) && !isFreshByTime) {
        continue;
      }

      const sender = getMailSenderText(item).toLowerCase();
      const subject = getMailSubjectText(item);
      const digest = getMailDigestText(item);
      const rowText = getMailRowText(item);
      const combinedText = normalizeText([subject, digest, rowText].filter(Boolean).join(' '));
      const subjectLower = subject.toLowerCase();
      const rowLower = rowText.toLowerCase();

      const senderMatch = senderFilters.some((filter) => {
        const normalizedFilter = String(filter || '').toLowerCase();
        return normalizedFilter && (sender.includes(normalizedFilter) || rowLower.includes(normalizedFilter));
      });
      const subjectMatch = subjectFilters.some((filter) => {
        const normalizedFilter = String(filter || '').toLowerCase();
        return normalizedFilter && (subjectLower.includes(normalizedFilter) || rowLower.includes(normalizedFilter));
      });

      if (!(senderMatch || subjectMatch)) {
        continue;
      }

      let code = extractVerificationCode(combinedText);
      let codeSource = '邮件列表';
      if (!code) {
        const openedText = await openMailAndGetMessageText(item, { targetEmail });
        code = extractVerificationCode(openedText);
        if (code) {
          codeSource = '邮件正文';
        }
      }

      if (!code) {
        continue;
      }
      if (excludedCodeSet.has(code)) {
        log(`步骤 ${step}：跳过排除的验证码：${code}`, 'info');
        continue;
      }
      if (seenCodes.has(code)) {
        log(`步骤 ${step}：跳过已处理过的验证码：${code}`, 'info');
        continue;
      }

      seenCodes.add(code);
      persistSeenCodes();

      const source = useFallback
        ? `回退匹配${codeSource}`
        : (existingMailIds.has(mailId) && isFreshByTime ? `时间窗口命中${codeSource}` : `新邮件${codeSource}`);
      const timeLabel = mailTimestamp
        ? `，时间：${new Date(mailTimestamp).toLocaleString('zh-CN', { hour12: false })}`
        : '';
      log(`步骤 ${step}：已找到验证码：${code}（来源：${source}${timeLabel}，主题：${subject.slice(0, 40)}）`, 'ok');
      return { ok: true, code, emailTimestamp: Date.now(), mailId };
    }

    if (attempt === FALLBACK_AFTER + 1) {
      log(`步骤 ${step}：连续 ${FALLBACK_AFTER} 次未发现新邮件，开始回退到首封匹配邮件并尝试读取正文`, 'warn');
    }

    if (attempt < maxAttempts) {
      await sleep(intervalMs);
    }
  }

  throw new Error(
    `${(maxAttempts * intervalMs / 1000).toFixed(0)} 秒后仍未找到新的匹配邮件。` +
    '请手动检查 QQ 邮箱，邮件可能延迟到达或列表摘要未显示验证码。'
  );
}
