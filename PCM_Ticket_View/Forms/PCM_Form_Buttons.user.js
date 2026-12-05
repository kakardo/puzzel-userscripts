// ==UserScript==
// @name         PCM Form Buttons
// @namespace    https://github.com/kakardo/puzzel-userscripts
// @version      4.9_2026-12-05
// @description  Adds a row above Form: in the Puzzel Ticketing Forms widget with CustomerId / Name buttons from the PCM Ticket Info Extractor outputs. Autofills empty Customer ID and Customer Ref form fields (with a red ring until saved; the name with capital first letters), gives a saved name in Customer Ref that starts with a small letter a capital first letter (also after PCM redraws the field, with an orange ring until saved, so you only press Save), and colour-codes buttons and fields (blue = CustomerId, teal = Name). Unsaved-change marking lives in PCM Unsaved Form Warning. Uses the shared PCM DOM library. Optimized as a bounded retry injector per ticket route. When the Extractor announces new values after the form was handled (for example an organisation saved later), the buttons and mismatch markers update; autofill does not run again, so typed values are never overwritten.
// @author       Kardo Rostam
// @match        https://puzzel.cm.puzzel.com/tickets/*
// @run-at       document-idle
// @require      https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCM_Shared_Library/PCM_Shared_Library.user.js
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCM_Ticket_View/Forms/PCM_Form_Buttons.user.js
// ==/UserScript==

// @created = 2026-03-23 15:48
// @dependency = PCM Ticket Info Extractor
// @note = Converted from .txt to a standard installable userscript in v2.3.
// @note = Reads customer data only from the extractor outputs published by the PCM Ticket Info Extractor script.
// @note = Renamed from PCM Organisation Copy Buttons in v3.6, when the Attributes > Organisation button was dropped and the script became Forms only.

(function () {
  'use strict';

  const D = window.PCM_DOM;
  if (!D || !D.createVisibilityGate || !D.installNavigationHooks || !D.createFieldFinder || !D.setNativeFieldValue ||
      !D.formReady) {
    console.error('PCM Form Buttons: PCM_DOM shared library missing or stale (lib 2.3 or newer required), aborting.');
    return;
  }

  // SETTINGS
  const SCRIPT_NAME = 'PCM Form Buttons';
  const SCRIPT_VERSION = '4.9_2026-12-05';
  const REQUIRED_SCRIPT_NAME = 'PCM Ticket Info Extractor';

  const FORMS_INJECT_ID = 'kardo-forms-customer-copy';
  const STYLE_ID = 'kardo-forms-customer-copy-style';

  const ID_FIELD_CLASS = 'kardo-field-id';
  const NAME_FIELD_CLASS = 'kardo-field-name';
  const FILLED_CLASS = 'kardo-field-filled';
  const CAPITALISED_CLASS = 'kardo-field-capitalised';

  const BOOT_CONFIG = {
    BOOT_MAX_TRIES: 40,
    BOOT_INTERVAL_MS: 200
  };

  const ROUTE_RETRY_INTERVAL_MS = 250;
  const ROUTE_MAX_RETRIES = 28;

  // The form counts as settled once ajax is idle and the fields have been
  // quiet this long; the max wait is only a safety net.
  const SETTLE_QUIET_MS = 250;
  const SETTLE_MAX_WAIT_MS = 5000;
  const SETTLE_RETRY_MS = 300;

  const CAPITALISE_RETRY_MS = 400;
  const CAPITALISE_MAX_RETRIES = 25;

  const REAPPLY_DEBOUNCE_MS = 150;
  // High enough for hierarchical tickets, where Form / Puzzel Service
  // changes redraw the fields many times; still a loop safety net.
  const REAPPLY_MAX_PER_ROUTE = 60;

  // STYLES
  const CSS_TEXT = `
    #${FORMS_INJECT_ID} {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      vertical-align: middle;
      white-space: nowrap;
      width: 100%;
      margin: 0 0 16px 0;
      flex-wrap: wrap;
    }

    #${FORMS_INJECT_ID} .kardo-copy-btn {
      appearance: none;
      border: 1px solid #bcc7d8;
      background-color: #eef3f8;
      color: #22364d;
      border-radius: 7px;
      padding: 0 12px;
      width: auto;
      min-width: 0;
      height: 32px;
      font-size: 15px;
      line-height: 30px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 1px 2px rgba(0,0,0,0.08);
      transition: none;
    }

    #${FORMS_INJECT_ID} .kardo-copy-btn:hover {
      border-color: #94add1;
      background-color: #e8f1ff;
    }

    /* Colour coding: blue = CustomerId, teal = Customer Name (not
       yellow: that is the Assigned To colour when you are assigned).
       The matching form fields get the same colours below. */
    #${FORMS_INJECT_ID} .kardo-copy-btn.kardo-kind-id {
      background-color: #dbe9ff;
      border-color: #7fa8e0;
      color: #16365c;
    }

    #${FORMS_INJECT_ID} .kardo-copy-btn.kardo-kind-id:hover {
      background-color: #cfe2ff;
      border-color: #5c8fd6;
    }

    #${FORMS_INJECT_ID} .kardo-copy-btn.kardo-kind-name {
      background-color: #d8f1f1;
      border-color: #6bbcbc;
      color: #134e4e;
    }

    #${FORMS_INJECT_ID} .kardo-copy-btn.kardo-kind-name:hover {
      background-color: #c6eaea;
      border-color: #4fa9a9;
    }

    #${FORMS_INJECT_ID} .kardo-copy-btn.kardo-copied {
      background-color: #bfe8bf;
      border-color: #7fc97f;
      color: #22364d;
    }

    #${FORMS_INJECT_ID} .kardo-copy-sep {
      font-size: 19px;
      line-height: 1;
      color: #59697c;
      font-weight: 600;
    }

    #${FORMS_INJECT_ID} .kardo-copy-status {
      color: #1f6f2a;
      font-size: 15px;
      line-height: 1;
      font-weight: 700;
      white-space: nowrap;
      opacity: 0;
      transition: none;
    }

    #${FORMS_INJECT_ID} .kardo-copy-status.kardo-visible {
      opacity: 1;
    }

    #${FORMS_INJECT_ID}.kardo-fading .kardo-copy-btn {
      transition:
        background-color 3s ease,
        border-color 3s ease,
        color 3s ease,
        box-shadow 3s ease;
    }

    #${FORMS_INJECT_ID}.kardo-fading .kardo-copy-status {
      transition:
        opacity 3s ease,
        color 3s ease;
    }

    /* Shown inside a button when the matching form field holds a DIFFERENT
       value than the button. */
    #${FORMS_INJECT_ID} .kardo-mismatch {
      display: none;
      color: #d9480f;
      font-weight: 700;
      font-size: 13px;
      margin-left: 6px;
    }

    #${FORMS_INJECT_ID} .kardo-mismatch.kardo-visible {
      display: inline;
    }

    input.${ID_FIELD_CLASS},
    textarea.${ID_FIELD_CLASS} {
      background-color: #dbe9ff !important;
      border-color: #7fa8e0 !important;
    }

    input.${NAME_FIELD_CLASS},
    textarea.${NAME_FIELD_CLASS} {
      background-color: #d8f1f1 !important;
      border-color: #6bbcbc !important;
    }

    /* Rings until the form is saved (PCM redraws the form after a save):
       red  = an EMPTY field the script filled in (same dark red as PCM
              Unsaved Form Warning),
       orange = a field that already HAD a value and was changed by the
              script (a saved Customer Ref given a capital first letter).
       The doubled classes and the :has() rules win over the unsaved
       warning's own ring on these fields. */
    input.${FILLED_CLASS}.${FILLED_CLASS},
    textarea.${FILLED_CLASS}.${FILLED_CLASS} {
      border-color: #8b0000 !important;
      box-shadow: inset 0 0 0 2px #8b0000 !important;
    }
    label:has(> .${FILLED_CLASS})::after {
      box-shadow: inset 0 0 0 2px #8b0000 !important;
    }
    input.${CAPITALISED_CLASS}.${CAPITALISED_CLASS},
    textarea.${CAPITALISED_CLASS}.${CAPITALISED_CLASS} {
      border-color: #f08c00 !important;
      box-shadow: inset 0 0 0 2px #f08c00 !important;
    }
    label:has(> .${CAPITALISED_CLASS})::after {
      box-shadow: inset 0 0 0 2px #f08c00 !important;
    }
  `;

  function addStyle() {
    D.ensureStyleTag(STYLE_ID, CSS_TEXT);
  }

  // HELPERS
  const q = (selector, root) => D.query(selector, root);
  const qa = (selector, root) => D.queryAll(selector, root);
  const text = (node) => D.text(node);
  const clean = (value) => String(value || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

  function isConnected(node) {
    return !!(node && node.isConnected);
  }

  // Keeps the first item for each cleaned key and drops items with an empty key.
  function dedupeBy(list, getKey) {
    const seen = new Set();
    return (list || []).filter((item) => {
      const key = clean(getKey(item));
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  // STATE
  const state = {
    routeKey: '',
    completedRouteKey: '',
    retryTimer: 0,
    retries: 0,
    done: {
      forms: false,
      autofill: false
    },
    cache: {
      extractorRoot: null,
      formBlock: null,
      formParent: null
    }
  };

  function cleanupInjectedUi() {
    const formsUi = q(`#${FORMS_INJECT_ID}`);
    if (formsUi) formsUi.remove();
  }

  function clearFormsCache() {
    state.cache.formBlock = null;
    state.cache.formParent = null;
  }

  function clearAllCaches() {
    state.cache.extractorRoot = null;
    clearFormsCache();
  }

  // TICKET INFO
  function getExtractorRoot() {
    if (isConnected(state.cache.extractorRoot)) return state.cache.extractorRoot;
    state.cache.extractorRoot = q('#pcm-ticket-info');
    return state.cache.extractorRoot;
  }

  function readTicketInfo() {
    const info = window.PCM_TICKET_INFO || {};
    const root = getExtractorRoot();

    const customerIds = dedupeBy(
      Array.isArray(info.customerIds)
        ? info.customerIds
        : clean(root?.dataset.customerIds || '').split('|'),
      (value) => value
    );

    const elementCustomerId = customerIds.length ? '' : clean(q('#pcm-ticket-customer-id')?.textContent || '');
    const elementCustomerName = clean(q('#pcm-ticket-customer-name')?.textContent || '');

    const customerId = clean(
      info.customerId ||
      root?.dataset.customerId ||
      customerIds[0] ||
      elementCustomerId
    );

    return {
      customerId: customerId,
      customerIds: dedupeBy(customerIds.length ? customerIds : [customerId], (value) => value),
      customerName: clean(
        info.customerName ||
        root?.dataset.customerName ||
        elementCustomerName
      )
    };
  }

  function hasUsableTicketInfo(info) {
    return info.customerIds.length > 0 || !!info.customerId || !!info.customerName;
  }

  // FORM BLOCK
  function getFormBlock() {
    if (isConnected(state.cache.formBlock) && isConnected(state.cache.formParent)) {
      return state.cache.formBlock;
    }

    const label = qa('label, div, span, strong, b').find((el) => {
      const value = clean(text(el));
      return value === 'Form' || value === 'Form:';
    });

    if (!label) {
      clearFormsCache();
      return null;
    }

    let block = label.closest('.form-group, .field, .control-group, [class*="field"], [class*="group"], [class*="col"]');
    if (!block) {
      let parent = label.parentElement;
      while (parent && parent !== document.body) {
        if (q('input, select, textarea', parent)) {
          block = parent;
          break;
        }
        parent = parent.parentElement;
      }
    }

    state.cache.formBlock = block || label.parentElement || null;
    state.cache.formParent = state.cache.formBlock ? state.cache.formBlock.parentElement : null;
    return state.cache.formBlock;
  }

  // COPY BUTTONS
  function copyFallback(value) {
    const area = document.createElement('textarea');
    area.value = value;
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }

  // @grant none keeps the script in the page context, which the reads of
  // window.PCM_TICKET_INFO and window.jQuery need in every browser.
  function copyToClipboard(value) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(value).catch(() => copyFallback(value));
    }

    copyFallback(value);
    return Promise.resolve();
  }

  function resetVisuals(wrap) {
    wrap.classList.remove('kardo-fading');
    qa('.kardo-copy-btn', wrap).forEach((btn) => btn.classList.remove('kardo-copied'));
    const status = q('.kardo-copy-status', wrap);
    if (status) status.classList.remove('kardo-visible');
  }

  function showCopiedState(wrap, activeBtn) {
    wrap._holdTimer = D.clearTimer(wrap._holdTimer);
    resetVisuals(wrap);

    const status = q('.kardo-copy-status', wrap);
    if (!status) return;

    activeBtn.classList.add('kardo-copied');
    status.classList.add('kardo-visible');

    wrap._holdTimer = window.setTimeout(() => {
      wrap._holdTimer = 0;
      wrap.classList.add('kardo-fading');
      void wrap.offsetWidth;
      activeBtn.classList.remove('kardo-copied');
      status.classList.remove('kardo-visible');
    }, 1000);
  }

  function buildCopyUi(entries) {
    const wrap = document.createElement('span');
    wrap.id = FORMS_INJECT_ID;
    wrap.dataset.version = SCRIPT_VERSION;
    wrap.dataset.values = entries.map((entry) => entry.value).join('\n');

    entries.forEach((entry, index) => {
      const value = entry.value;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kardo-copy-btn kardo-kind-' + entry.kind;
      btn.title = `Copy ${value}`;

      const labelSpan = document.createElement('span');
      labelSpan.textContent = value;
      btn.appendChild(labelSpan);

      const mismatch = document.createElement('span');
      mismatch.className = 'kardo-mismatch';
      mismatch.textContent = '(differs)';
      btn.appendChild(mismatch);
      // Never take focus: a normal button click steals focus from the
      // form field the agent is in, whose blur makes PCM autosave and
      // reload the Forms module for seconds. With mousedown prevented
      // the field keeps focus and no blur fires.
      btn.addEventListener('mousedown', (event) => event.preventDefault());
      btn.addEventListener('click', async (event) => {
        event.preventDefault();
        event.stopPropagation();
        await copyToClipboard(value);
        showCopiedState(wrap, btn);
      });
      wrap.appendChild(btn);

      if (index < entries.length - 1) {
        const sep = document.createElement('span');
        sep.className = 'kardo-copy-sep';
        sep.textContent = '/';
        wrap.appendChild(sep);
      }
    });

    const status = document.createElement('span');
    status.className = 'kardo-copy-status';
    status.textContent = 'Copied!';
    wrap.appendChild(status);

    return wrap;
  }

  function ensureFormsButtons(info) {
    const entries = dedupeBy([
      { value: info.customerId, kind: 'id' },
      { value: info.customerName, kind: 'name' }
    ], (entry) => entry.value);
    const formBlock = getFormBlock();
    const formParent = state.cache.formParent;

    if (!entries.length || !formBlock || !formParent) return false;

    const key = entries.map((entry) => entry.value).join('\n');
    const existing = q(`#${FORMS_INJECT_ID}`);
    if (isConnected(existing)) {
      if (existing.parentElement === formParent && existing.nextSibling === formBlock && existing.dataset.values === key) return true;
      existing.remove();
    }

    formParent.insertBefore(buildCopyUi(entries), formBlock);
    return true;
  }

  // AUTOFILL
  // Fields are found by their label inside the fields wrapper and cached
  // per label while the node stays connected, so the per-keystroke
  // mismatch checks stay cheap.
  const fieldFinder = D.createFieldFinder({ excludeSelector: `#${FORMS_INJECT_ID}` });

  function findFormField(labelText) {
    return fieldFinder.field(labelText);
  }

  function setFieldValueIfEmpty(input, value) {
    if (!input || !clean(value)) return false;
    if (clean(input.value)) return false; // never overwrite anything the agent typed
    if (input.dataset.kardoUserCleared) return false; // the agent emptied it on purpose
    if (!D.setNativeFieldValue(input, value)) return false;
    input.classList.add(FILLED_CLASS);
    input.title = 'Filled in by the script: press Save to keep it';
    return true;
  }

  function ensureFormAutofill(info, allowFill) {
    const idField = findFormField('Customer ID');
    const refField = findFormField('Customer Ref');
    if (!idField && !refField) return false;

    if (idField) {
      idField.classList.add(ID_FIELD_CLASS);
      if (allowFill) setFieldValueIfEmpty(idField, info.customerId);
    }

    if (refField) {
      refField.classList.add(NAME_FIELD_CLASS);
      // Written with capital first letters straight away: an empty field
      // filled by the script gets the red ring, never the orange one.
      if (allowFill) setFieldValueIfEmpty(refField, capitaliseName(info.customerName));
    }

    // Only done when both fields were found; retries keep looking for a
    // late-rendered one, bounded by ROUTE_MAX_RETRIES as usual.
    return !!(idField && refField);
  }

  // CAPITAL FIRST LETTERS IN CUSTOMER REF
  // A name in Customer Ref that starts with a small letter ("anna" or
  // "anna-lena smith") gets a capital first letter in each part of the
  // name ("Anna", "Anna-Lena Smith"); the rest of each word is kept as it
  // is. The change is made the way typing would, so PCM's Save lights up
  // and the unsaved warning sees it, and the field gets an orange ring
  // until it is saved. Every copy of the field is handled once: PCM
  // redraws the Forms fields while loading and after answers arrive, and
  // a redraw brings the saved small letter back. A copy is only changed
  // once PCM has recorded the form's original values (checked again a
  // few times, bounded); a name you then type in lower case on purpose
  // in the same copy is left alone.
  const handledRefFields = new WeakSet();
  let capitaliseTimer = 0;
  let capitaliseRetries = 0;
  let capitaliseTarget = null;

  function capitaliseName(value) {
    return String(value || '').replace(/(^|[\s-])(\p{Ll})/gu, (match, before, letter) => before + letter.toUpperCase());
  }

  function capitaliseCustomerRef() {
    capitaliseTimer = D.clearTimer(capitaliseTimer);
    const refField = findFormField('Customer Ref');
    if (!refField || handledRefFields.has(refField) || refField.classList.contains(FILLED_CLASS)) return;
    // The retry budget is per copy of the field.
    if (capitaliseTarget !== refField) {
      capitaliseTarget = refField;
      capitaliseRetries = 0;
    }
    if (!D.formReady(refField)) {
      if (capitaliseRetries < CAPITALISE_MAX_RETRIES) {
        capitaliseRetries += 1;
        capitaliseTimer = window.setTimeout(capitaliseCustomerRef, CAPITALISE_RETRY_MS);
      }
      return;
    }
    handledRefFields.add(refField);
    capitaliseRetries = 0;
    const current = refField.value || '';
    const fixed = capitaliseName(current);
    if (!clean(current) || fixed === current) return;
    D.setNativeFieldValue(refField, fixed);
    refField.classList.add(CAPITALISED_CLASS);
    refField.title = 'Changed to a capital first letter: press Save to keep it';
  }

  // SETTLE
  // PCM renders the form fields several times while a ticket loads, so all
  // field decoration waits for the form to settle and then lands in one
  // pass. The form is settled when jQuery ajax is idle, the fields have been
  // quiet for SETTLE_QUIET_MS and PCM has recorded the form's original
  // values (a fill before that would become the "original" and Save would
  // stay grey). SETTLE_MAX_WAIT_MS is only a safety net.
  let lastFieldSwapAt = Date.now();
  let settleTimer = 0;
  let settleStartedAt = 0;
  let settledApplied = false;
  let echoRefillUsed = false;

  function formsReady() {
    const field = findFormField('Customer ID') || findFormField('Customer Ref');
    return !field || D.formReady(field);
  }

  function fieldsLocated() {
    return !!(findFormField('Customer ID') && findFormField('Customer Ref'));
  }

  function ajaxIdle() {
    const jq = window.jQuery || window.$;
    if (!jq || typeof jq.active !== 'number') return true;
    return jq.active === 0;
  }

  // Tries the settled pass again shortly while still inside the max wait.
  function retrySettleOrGiveUp(waitedTotal) {
    if (waitedTotal < SETTLE_MAX_WAIT_MS) {
      settleTimer = window.setTimeout(scheduleSettledAutofill, SETTLE_RETRY_MS);
    } else {
      settleStartedAt = 0;
    }
  }

  function scheduleSettledAutofill() {
    if (!settleStartedAt) settleStartedAt = Date.now();
    settleTimer = D.clearTimer(settleTimer);

    const quietFor = Date.now() - lastFieldSwapAt;
    const waitedTotal = Date.now() - settleStartedAt;
    const ready = (ajaxIdle() && quietFor >= SETTLE_QUIET_MS && formsReady()) || waitedTotal >= SETTLE_MAX_WAIT_MS;

    if (!ready) {
      settleTimer = window.setTimeout(scheduleSettledAutofill, Math.max(SETTLE_QUIET_MS - quietFor, 100));
      return;
    }

    // The extractor can lag the form by a beat: keep trying.
    const info = readTicketInfo();
    if (!hasUsableTicketInfo(info)) {
      retrySettleOrGiveUp(waitedTotal);
      return;
    }

    // One pass: colours, fill and mismatch state land together. It only
    // counts as applied when the fields exist; otherwise keep trying.
    const located = ensureFormAutofill(info, true);
    if (!located) {
      retrySettleOrGiveUp(waitedTotal);
      return;
    }

    settleStartedAt = 0;
    settledApplied = true;
    echoRefillUsed = false;
    capitaliseCustomerRef();
    updateMismatchIndicators();
  }

  // MISMATCH
  // Shows "(differs)" inside a Forms copy button whenever the matching form
  // field holds a different value than the button. Exact comparison for
  // the ID, case-insensitive for the name.
  function updateMismatchIndicators() {
    // Nothing field-related is shown before the settled pass; this keeps the
    // "(differs)" tags from bloating the button row mid-load.
    if (!settledApplied) return;

    const info = readTicketInfo();

    const pairs = [
      { kind: 'id', label: 'Customer ID', fieldClass: ID_FIELD_CLASS, value: info.customerId, exact: true },
      { kind: 'name', label: 'Customer Ref', fieldClass: NAME_FIELD_CLASS, value: info.customerName, exact: false }
    ];

    for (const pair of pairs) {
      const field = findFormField(pair.label);

      // Restore the identity colour if a re-render dropped it. Classes only,
      // never values, so clearing a field by hand stays possible.
      if (field) field.classList.add(pair.fieldClass);

      const buttons = qa(`#${FORMS_INJECT_ID} .kardo-copy-btn.kardo-kind-${pair.kind}`);
      if (!buttons.length) continue;

      let mismatch = false;
      const target = clean(pair.value);
      if (target && field) {
        const current = clean(field.value);
        // A blank field is "not filled yet", never "differs": autofill and
        // the unsaved warning own that case, and blank moments during
        // re-renders must not blink the tag.
        mismatch = current !== '' && (pair.exact
          ? current !== target
          : current.toLowerCase() !== target.toLowerCase());

        // Safety net: an empty field with an available value means an
        // autofill is due (e.g. fields appeared via a Form change that the
        // observer missed). The settled scheduler is debounced and only
        // fills empty fields, so this can never overwrite or loop.
        if (current === '') scheduleSettledAutofill();
      }

      buttons.forEach((btn) => {
        const tag = q('.kardo-mismatch', btn);
        if (tag) tag.classList.toggle('kardo-visible', mismatch);
      });
    }

    // A redrawn Customer Ref is a new copy of the field: capitalise it too.
    capitaliseCustomerRef();

    // Re-arm the re-render observer if the app replaced its root.
    ensureFormsObserver();
  }

  const mismatchGate = D.createVisibilityGate(updateMismatchIndicators, 150);

  // OBSERVER
  // Puzzel re-renders #form-fields-wrapper when the form answers arrive from
  // the server, replacing the inputs and wiping our colours and autofill.
  // An observer on the Forms widget (or the nearest fallback root) reapplies
  // after each re-render, capped per route so it can never fight the app.
  let formsObserver = null;
  let formsObserverRoot = null;
  let reapplyTimer = 0;
  let reapplyCount = 0;

  function stopFormsObserver() {
    if (formsObserver) formsObserver.disconnect();
    formsObserverRoot = null;
    reapplyTimer = D.clearTimer(reapplyTimer);
    reapplyCount = 0;
    settleTimer = D.clearTimer(settleTimer);
    settleStartedAt = 0;
    lastFieldSwapAt = Date.now();
    settledApplied = false;
    echoRefillUsed = false;
  }

  function scheduleReapply() {
    if (reapplyCount >= REAPPLY_MAX_PER_ROUTE) return;
    reapplyTimer = D.clearTimer(reapplyTimer);
    reapplyTimer = window.setTimeout(() => {
      reapplyTimer = 0;
      reapplyAfterRerender();
    }, REAPPLY_DEBOUNCE_MS);
  }

  function reapplyAfterRerender() {
    reapplyCount += 1;

    const info = readTicketInfo();
    if (!hasUsableTicketInfo(info)) return;

    const formsUi = q(`#${FORMS_INJECT_ID}`);
    if (!isConnected(formsUi)) {
      clearFormsCache();
      state.done.forms = ensureFormsButtons(info) || state.done.forms;
    }

    // The app re-renders once as an echo of our own fill. That single echo
    // is refilled instantly (the form is proven stable by then), so the
    // text only vanishes for a frame. The one-shot guard prevents any
    // ping-pong with the app; later swaps take the settled path again.
    if (settledApplied && !echoRefillUsed) {
      echoRefillUsed = true;
      ensureFormAutofill(info, true);
      updateMismatchIndicators();
      ensureFormsObserver();
      return;
    }

    scheduleSettledAutofill();
    ensureFormsObserver();
  }

  function ensureFormsObserver() {
    // A detached root re-arms on the next call.
    if (!isConnected(formsObserverRoot)) formsObserverRoot = null;

    // Root on the Forms WIDGET when one is found: it contains both the
    // Form select and #form-fields-wrapper even when PCM renders them in
    // different (or classless) form elements, and it survives every
    // fieldset swap. The form-based roots remain as fallbacks; they
    // exist even while Form is Unassigned and no fields are rendered.
    const wrapper = q('#form-fields-wrapper');
    const formBlock = state.cache.formBlock;
    const widget =
      (wrapper && (wrapper.closest('.jarviswidget') || wrapper.closest('section'))) ||
      (formBlock && (formBlock.closest('.jarviswidget') || formBlock.closest('section')));
    const root = widget ||
      (wrapper && wrapper.closest('form')) ||
      (formBlock && formBlock.closest('form')) ||
      (wrapper && (wrapper.closest('fieldset') || wrapper.parentElement)) ||
      state.cache.formParent;
    if (!isConnected(root) || formsObserverRoot === root) return;

    if (!formsObserver) {
      formsObserver = new MutationObserver(() => {
        lastFieldSwapAt = Date.now();
        scheduleReapply();
      });
    }

    formsObserver.disconnect();
    formsObserver.observe(root, { childList: true, subtree: true });
    formsObserverRoot = root;
  }

  // ROUTE
  function getRouteKey() {
    return `${location.pathname}${location.search}${location.hash}`;
  }

  function routeIsCurrent(routeKey) {
    return routeKey === getRouteKey();
  }

  function stopRetryTimer() {
    state.retryTimer = D.clearTimer(state.retryTimer);
  }

  function resetForRoute(routeKey) {
    stopRetryTimer();
    state.routeKey = routeKey;
    state.completedRouteKey = '';
    state.retries = 0;
    state.done.forms = false;
    state.done.autofill = false;
    stopFormsObserver();
    clearAllCaches();
    cleanupInjectedUi();
  }

  function markRouteComplete(routeKey) {
    state.completedRouteKey = routeKey;
    stopRetryTimer();
  }

  function scheduleRetry(delayMs) {
    const routeKey = getRouteKey();
    if (state.completedRouteKey === routeKey) return;

    stopRetryTimer();
    state.retryTimer = window.setTimeout(() => {
      state.retryTimer = 0;
      runRouteAttempt(routeKey);
    }, delayMs);
  }

  function runRouteAttempt(routeKey) {
    if (!routeIsCurrent(routeKey)) return;
    if (state.completedRouteKey === routeKey) return;

    addStyle();
    state.retries += 1;

    const info = readTicketInfo();
    if (hasUsableTicketInfo(info)) {
      if (!state.done.forms) {
        state.done.forms = ensureFormsButtons(info);
        if (!state.done.forms) clearFormsCache();
      }

      if (!state.done.autofill) {
        state.done.autofill = fieldsLocated();
        scheduleSettledAutofill();
      }

      if (state.done.forms || state.done.autofill) {
        ensureFormsObserver();
      }

      mismatchGate.schedule();
    } else {
      clearAllCaches();
    }

    if ((state.done.forms && state.done.autofill) || state.retries >= ROUTE_MAX_RETRIES) {
      markRouteComplete(routeKey);
      return;
    }

    scheduleRetry(ROUTE_RETRY_INTERVAL_MS);
  }

  function handlePotentialRouteChange() {
    const nextRouteKey = getRouteKey();
    if (nextRouteKey === state.routeKey && state.completedRouteKey === nextRouteKey) return;
    resetForRoute(nextRouteKey);
    scheduleRetry(0);
  }

  // BOOT
  function init() {
    addStyle();
    state.routeKey = getRouteKey();
    D.installNavigationHooks(handlePotentialRouteChange);

    // Typing in the fields must update the "(differs)" tags live. A REAL
    // keystroke that empties a field marks it as deliberately cleared, so
    // the autofill safety net never types into it again (synthetic events
    // cannot set the mark).
    const onFieldEvent = (event) => {
      const target = event.target;
      if (!target || (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && target.tagName !== 'SELECT')) return;
      if (event.isTrusted && target.tagName !== 'SELECT') {
        if (clean(target.value) === '') {
          target.dataset.kardoUserCleared = '1';
        } else {
          delete target.dataset.kardoUserCleared;
        }
      }
      if (target.tagName === 'SELECT') {
        // A select change (Form, Puzzel Service, ...) is PCM's cue to
        // re-render the form fields. Announce it directly instead of
        // relying on the mutation observer alone: the user's own action
        // re-arms a detached observer root and queues a settled autofill.
        // Safe for unrelated selects too, since the settled pass only
        // ever fills empty Customer ID / Customer Ref fields.
        lastFieldSwapAt = Date.now();
        ensureFormsObserver();
        scheduleSettledAutofill();
      }
      mismatchGate.schedule();
    };
    document.addEventListener('input', onFieldEvent, true);
    document.addEventListener('change', onFieldEvent, true);

    document.addEventListener('pcm-ticket-info-ready', () => {
      if (state.completedRouteKey === getRouteKey() && state.done.forms && state.done.autofill) {
        // New values after the form was handled (an organisation saved
        // later): update the buttons and the mismatch markers only.
        // Autofill is not repeated, so typed values are never overwritten.
        state.cache.extractorRoot = null;
        const info = readTicketInfo();
        if (hasUsableTicketInfo(info)) ensureFormsButtons(info);
        mismatchGate.schedule();
        return;
      }
      clearAllCaches();
      scheduleRetry(0);
    }, false);

    scheduleRetry(0);

    console.info(`${SCRIPT_NAME} ${SCRIPT_VERSION} loaded. ${REQUIRED_SCRIPT_NAME} is required for this script to activate.`);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      D.bootUntil(() => !!document.body, init, BOOT_CONFIG);
    }, { once: true });
  } else {
    D.bootUntil(() => !!document.body, init, BOOT_CONFIG);
  }
})();
