// ==UserScript==
// @name         PCM Dark Mode (Attributes)
// @namespace    https://github.com/kakardo/puzzel-userscripts
// @version      7.1_2026-12-05
// @description  Dark mode for the Search by Ticket Attributes module on the PCM ticket list, following the toggle of PCM Dark Mode (Ticket List). All text in the module (labels, tabs, typed text and the "Any" hints) is white, so it stands out on the dark boxes, also in a dropdown that opens outside the module. Status and Priority chips and dropdown options are colour coded in both modes; Priority uses the same colours as the priority badges in the tickets list. Uses the shared PCM_DOM library for boot and style injection. Battery friendly: applies are skipped while the tab is hidden (one catch-up on return), and the document-wide text search only runs when the cheap ID lookup fails.
// @author       Kardo Rostam
// @match        https://puzzel.cm.puzzel.com/
// @match        https://puzzel.cm.puzzel.com/tickets
// @run-at       document-idle
// @require      https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCM_Shared_Library/PCM_Shared_Library.user.js
// @grant        GM_getValue
// @downloadURL  https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCM_Ticket_List/Dark_Mode/PCM_Dark_Mode_(Attributes).user.js
// ==/UserScript==

// @created = 2026-03-27 (v4.5)
// @note = Follows the dark mode toggle owned by PCM Dark Mode (Ticket List): its data-pz-dark="on"/"off" mark on the tickets widget decides light or dark here. Install both; on its own this script falls back to its own stored value, which defaults to dark.

(() => {
  'use strict';

  const D = window.PCM_DOM;
  if (!D?.bootUntil || !D?.ensureStyleTag || !D?.createVisibilityGate) {
    console.error('PCM Dark Mode (Attributes): PCM_DOM shared helpers are missing. Load PCM_Shared_Library.user.js (1.8 or newer) first.');
    return;
  }

  // INTERNAL SETTINGS
  const STORAGE_KEY = 'pzTicketsDarkModeOn';
  const STYLE_ID = 'pz-ta-dark-style';
  // The module is marked with SCOPE_CLASS and SCOPE_ATTR="on"/"off"; the
  // page gets GLOBAL_ATTR="on" while dark, for the parts that open outside
  // the module (date pickers, Select2 dropdowns).
  const SCOPE_CLASS = 'pz-ta-dark-scope';
  const SCOPE_ATTR = 'data-pz-ta-dark';
  const GLOBAL_ATTR = 'data-pz-ta-global-dark';

  const TICKETS_WIDGET_ID = 'wid-tickets-index';
  const TICKETS_TABLE_ID = 'tickets-table';
  const PAGE_BG_ATTR = 'data-pz-tickets-pagebg';
  const ATTRS_TAB = '#ticket-attributes-tab, a[href="#ticket-attributes-tab"], [data-target="#ticket-attributes-tab"]';
  const TABLE_PARTS = '#DataTables_Table_0_wrapper, .dataTables_wrapper, #tickets-table';
  const CONTROLS = 'input, select, textarea, .form-control, .chosen-container, .select2-container, .input-group';

  const STATUS_SELECT_ID = 'ticket_search_status_id';
  const STATUS_BY_LABEL = {
    'open': 'pz-status-open',
    'pending': 'pz-status-pending',
    'on hold': 'pz-status-onhold',
    'onhold': 'pz-status-onhold',
    'resolved': 'pz-status-resolved',
    'closed': 'pz-status-closed',
    'error': 'pz-status-error'
  };
  const STATUS_CLASSES = [
    'pz-status-open',
    'pz-status-pending',
    'pz-status-onhold',
    'pz-status-resolved',
    'pz-status-closed',
    'pz-status-error',
    'pz-status-generic'
  ];

  // Priority: PCM's own badge colours from the tickets list
  // (label-priority-*). The Chosen box is found by id, or as the Chosen
  // box under the "Priority:" label, and marked with PRIO_MARK.
  const PRIORITY_SELECT_ID = 'ticket_search_priority_id';
  const PRIO_MARK = 'pz-prio-chosen';
  const PRIORITY_CLASSES = [
    'pz-prio-junk',
    'pz-prio-lowest',
    'pz-prio-low',
    'pz-prio-normal',
    'pz-prio-high',
    'pz-prio-highest',
    'pz-prio-generic'
  ];

  const APPLY_DEBOUNCE_MS = 80;
  const OBSERVER_APPLY_DELAY_MS = 120;
  const BOOT = { BOOT_MAX_TRIES: 40, BOOT_INTERVAL_MS: 400 };

  let ticketsWidgetObserver = null;
  let ticketsWidgetTarget = null;
  let domObserver = null;

  // LIGHT OR DARK
  // The on/off toggle lives in PCM Dark Mode (Ticket List), which marks
  // the tickets widget data-pz-dark="on" or "off" and the page
  // data-pz-tickets-pagebg="on" while dark. Its choice wins in both
  // directions: "off" means light here too. This script's own stored
  // value is only a fallback for pages where that script has not marked
  // anything yet.
  function toggleState(el) {
    const value = el && el.getAttribute('data-pz-dark');
    return value === 'on' || value === 'off' ? value === 'on' : null;
  }

  function isDark() {
    const widget = document.getElementById(TICKETS_WIDGET_ID);
    const table = document.getElementById(TICKETS_TABLE_ID);
    const candidates = [
      widget,
      widget && widget.closest('.jarviswidget'),
      table && table.closest('.jarviswidget')
    ];
    for (const el of candidates) {
      const state = toggleState(el);
      if (state !== null) return state;
    }
    if (document.documentElement.getAttribute(PAGE_BG_ATTR) === 'on') return true;
    try { return !!GM_getValue(STORAGE_KEY, true); } catch (_) { return true; }
  }

  // FINDING THE MODULE
  // The widget holding the Ticket Attributes tab, without the tickets
  // table. The document-wide text search is expensive, so it only runs
  // when the cheap id lookup fails.
  function findRoot() {
    const tabPane = document.getElementById('ticket-attributes-tab');
    const heading = tabPane ? null : document.evaluate(
      "//*[normalize-space(text())='Search by Ticket Attributes']",
      document,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null
    ).singleNodeValue;

    const start = tabPane || heading;
    if (!start) return null;

    const widget = start.closest && start.closest('.jarviswidget');
    if (widget && widget.querySelector(ATTRS_TAB) && !widget.querySelector(TABLE_PARTS)) return widget;

    let el = start.nodeType === 1 ? start : start.parentElement;
    for (let i = 0; i < 18 && el; i++) {
      if (el.querySelector(ATTRS_TAB) && el.querySelector(CONTROLS) && !el.querySelector(TABLE_PARTS)) return el;
      el = el.parentElement;
    }

    return tabPane || start.parentElement || null;
  }

  function findPriorityChosen(root) {
    const byId = document.getElementById(PRIORITY_SELECT_ID + '_chosen');
    if (byId) return byId;
    const label = Array.from(root.querySelectorAll('label')).find(el =>
      /^priority:?$/i.test((el.textContent || '').trim())
    );
    const section = label && (label.closest('section, .form-group, [class*="col"]') || label.parentElement);
    return section ? section.querySelector('.chosen-container') : null;
  }

  // STATUS AND PRIORITY CHIPS
  // Each chip and each dropdown option gets the class for its label, in
  // both modes.
  function statusClassFor(label) {
    return STATUS_BY_LABEL[(label || '').trim().toLowerCase()] || 'pz-status-generic';
  }

  function prioClassFor(label) {
    const cls = 'pz-prio-' + (label || '').trim().toLowerCase();
    return PRIORITY_CLASSES.includes(cls) ? cls : 'pz-prio-generic';
  }

  // Swaps the element's class from `classes` for `cls`, writing only on
  // change.
  function setOneOf(el, classes, cls) {
    const current = classes.find(name => el.classList.contains(name));
    if (current === cls) return;
    if (current) el.classList.remove(current);
    el.classList.add(cls);
  }

  function colorize(chosen, classes, classFor) {
    chosen.querySelectorAll('li.search-choice').forEach(li => {
      const span = li.querySelector('span');
      setOneOf(li, classes, classFor(span ? span.textContent : ''));
    });
    chosen.querySelectorAll('.chosen-results li').forEach(li => {
      setOneOf(li, classes, classFor(li.textContent));
    });
  }

  const statusWatch = { observer: null, box: null };
  const priorityWatch = { observer: null, box: null };

  // Colours the box now, and again whenever its chips or options change.
  // The observer moves to the new box when PCM replaces it.
  function watchBox(watch, box, classes, classFor) {
    if (!box) return;
    if (watch.box !== box) {
      if (watch.observer) watch.observer.disconnect();
      watch.box = box;
      watch.observer = new MutationObserver(() => {
        setTimeout(() => colorize(box, classes, classFor), 0);
      });
      watch.observer.observe(box, { childList: true, subtree: true });
    }
    setTimeout(() => colorize(box, classes, classFor), 0);
  }

  // APPLYING
  function apply() {
    const root = findRoot();
    if (!root) return;
    const on = isDark();

    document.querySelectorAll('.' + SCOPE_CLASS).forEach(n => {
      if (n === root) return;
      n.classList.remove(SCOPE_CLASS);
      n.removeAttribute(SCOPE_ATTR);
    });
    root.classList.add(SCOPE_CLASS);
    root.setAttribute(SCOPE_ATTR, on ? 'on' : 'off');

    if (on) document.documentElement.setAttribute(GLOBAL_ATTR, 'on');
    else document.documentElement.removeAttribute(GLOBAL_ATTR);

    watchBox(statusWatch, document.getElementById(STATUS_SELECT_ID + '_chosen'), STATUS_CLASSES, statusClassFor);
    const priority = findPriorityChosen(root);
    if (priority && !priority.classList.contains(PRIO_MARK)) priority.classList.add(PRIO_MARK);
    watchBox(priorityWatch, priority, PRIORITY_CLASSES, prioClassFor);

    observeTicketsWidget();
  }

  // Debounced apply that skips work while the tab is hidden and catches
  // up once on return.
  const applyGate = D.createVisibilityGate(() => apply(), APPLY_DEBOUNCE_MS);

  function observeTicketsWidget() {
    const widget = document.getElementById(TICKETS_WIDGET_ID);
    const target = widget && (widget.closest('.jarviswidget') || widget);
    if (!target || (ticketsWidgetObserver && ticketsWidgetTarget === target)) return;
    if (ticketsWidgetObserver) ticketsWidgetObserver.disconnect();

    ticketsWidgetTarget = target;
    // Applied at once, not debounced: the observer callback runs before the
    // next paint, so this module switches in the same frame as the ticket
    // list and the cross-fade of PCM Dark Mode (Ticket List) stays even.
    ticketsWidgetObserver = new MutationObserver(() => apply());
    ticketsWidgetObserver.observe(target, { attributes: true, attributeFilter: ['data-pz-dark'] });
  }

  // STYLES
  const SCOPE = `.${SCOPE_CLASS}[${SCOPE_ATTR}="on"]`;
  const PAGE = `html[${GLOBAL_ATTR}="on"]`;
  const STATUS = `#${STATUS_SELECT_ID}_chosen`;
  const PRIO = `.${PRIO_MARK}`;
  // Doubled classes outweigh the general dark mode option rules,
  // including the hover colour.
  const PRIO_OPTION = `html ${PRIO}${PRIO}.chosen-container .chosen-results li`;

  D.ensureStyleTag(STYLE_ID, `
    /* SAVED SEARCHES */
    /* PCM paints it dark navy in light mode, which reads as a leftover of
       dark mode. The same orange in both modes (--pz-btn-warning), so it
       looks identical whichever way the toggle is set. */
    #saved-searches-dropdown.btn,
    #saved-searches-dropdown.btn:focus {
      background-color: #c79121 !important;
      border-color: #b07d19 !important;
      color: #fff !important;
    }
    #saved-searches-dropdown.btn:hover,
    #saved-searches-dropdown.btn:active {
      background-color: #b07d19 !important;
      border-color: #9a6c14 !important;
      color: #fff !important;
    }

    /* PALETTE */
    /* All text uses --pz-text: dimmed grey text was hard to read on the
       dark boxes. */
    ${SCOPE},
    ${PAGE} {
      --pz-bg: #0f1115;
      --pz-surface: #151923;
      --pz-surface-2: #1b2130;
      --pz-surface-3: #232b3d;
      --pz-text: #e6e9ef;
      --pz-border: rgba(255,255,255,.10);
      --pz-border-strong: rgba(255,255,255,.18);
      --pz-hover: rgba(63,111,214,.28);
      --pz-selected: rgba(63,111,214,.22);
      --pz-box-bg: #111827;
      --pz-box-border: var(--pz-border);
      --pz-box-radius: 2px;
      --pz-btn-primary: #3276b1;
      --pz-btn-success: #739e73;
      --pz-btn-danger: #a90329;
      --pz-btn-warning: #c79121;
      --pz-btn-info: #57889c;
    }

    /* MODULE CANVAS */
    ${PAGE} #ticket-attributes-tab *:not(input):not(select):not(textarea) {
      background-color: transparent;
    }
    ${PAGE} #ticket-attributes-tab {
      background: var(--pz-bg) !important;
      color: var(--pz-text) !important;
    }
    ${SCOPE},
    ${SCOPE} .widget-body,
    ${SCOPE} .tab-content,
    ${SCOPE} .tab-pane,
    ${SCOPE} .panel,
    ${SCOPE} .panel-body,
    ${SCOPE} .well,
    ${SCOPE} fieldset,
    ${SCOPE} legend,
    ${SCOPE} .smart-form,
    ${SCOPE} .smart-form header,
    ${SCOPE} .smart-form fieldset,
    ${SCOPE} .smart-form section,
    ${SCOPE} .smart-form .row {
      background: var(--pz-bg) !important;
      background-image: none !important;
      color: var(--pz-text) !important;
      border-color: var(--pz-border) !important;
    }

    /* LABELS */
    ${SCOPE} label,
    ${SCOPE} .control-label,
    ${SCOPE} label.label,
    ${SCOPE} .smart-form .label,
    ${SCOPE} .smart-form .label strong {
      color: var(--pz-text) !important;
      font-weight: 700 !important;
      text-shadow: none !important;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }

    /* TABS AND HEADER */
    /* Tabs row: Ticket Attributes, Categories, Forms. */
    ${SCOPE} .nav-tabs {
      background: var(--pz-surface) !important;
      border-bottom: 1px solid var(--pz-border) !important;
    }
    ${SCOPE} .nav-tabs > li > a {
      background: var(--pz-surface-2) !important;
      color: var(--pz-text) !important;
      border: 1px solid var(--pz-border) !important;
      border-bottom-color: transparent !important;
    }
    ${SCOPE} .nav-tabs > li > a:hover {
      background: var(--pz-surface-3) !important;
    }
    ${SCOPE} .nav-tabs > li.active > a,
    ${SCOPE} .nav-tabs > li.active > a:hover,
    ${SCOPE} .nav-tabs > li.active > a:focus {
      background: var(--pz-bg) !important;
      border-color: var(--pz-border) !important;
      border-bottom-color: var(--pz-bg) !important;
    }
    /* The widget's header strip above the form, white by default. */
    ${SCOPE} > header,
    ${SCOPE} .jarviswidget > header {
      background: var(--pz-surface-2) !important;
      color: var(--pz-text) !important;
      border-color: var(--pz-border) !important;
      background-image: none !important;
    }
    ${SCOPE} > header h2,
    ${SCOPE} > header .widget-icon,
    ${SCOPE} > header .widget-toolbar,
    ${SCOPE} > header .widget-toolbar *,
    ${SCOPE} .jarviswidget > header h2,
    ${SCOPE} .jarviswidget > header .widget-icon,
    ${SCOPE} .jarviswidget > header .widget-toolbar,
    ${SCOPE} .jarviswidget > header .widget-toolbar * {
      color: var(--pz-text) !important;
    }
    /* The submit strip at the bottom of the module, light grey by default. */
    ${SCOPE} .form-actions {
      background: var(--pz-surface-2) !important;
      border-top: 1px solid var(--pz-border) !important;
    }
    /* Auto-submit ON/OFF switch in the header: the OFF side is white by
       default. Dark track; the knob stays light, as dark-theme switches
       usually do, so the red mark in it keeps its contrast. The blue ON
       side keeps PCM's colours. */
    ${SCOPE} .onoffswitch-label {
      border-color: var(--pz-border-strong) !important;
    }
    ${SCOPE} .onoffswitch-inner::after {
      background: var(--pz-surface-3) !important;
      color: var(--pz-text) !important;
      font-weight: 600 !important;
    }
    ${SCOPE} .onoffswitch-switch {
      background: #d9dde5 !important;
      border-color: transparent !important;
      box-shadow: 0 1px 2px rgba(0,0,0,.4) !important;
    }

    /* FIELD BOXES */
    /* Every box the same: plain fields, SmartAdmin wrappers, Chosen and
       Select2. No blue border or glow on focus or when a dropdown opens. */
    ${SCOPE} input,
    ${SCOPE} select,
    ${SCOPE} textarea,
    ${SCOPE} .form-control {
      background: var(--pz-box-bg) !important;
      border: 1px solid var(--pz-box-border) !important;
      border-radius: var(--pz-box-radius) !important;
      color: var(--pz-text) !important;
      box-shadow: none !important;
      font-weight: 400 !important;
    }
    ${SCOPE} label.select,
    ${SCOPE} label.select.select-multiple,
    ${SCOPE} label.input,
    ${SCOPE} label.textarea {
      background: var(--pz-box-bg) !important;
      border: 1px solid var(--pz-box-border) !important;
      border-radius: var(--pz-box-radius) !important;
      box-shadow: none !important;
    }
    /* Input groups: the field and its add-on share one border. */
    ${SCOPE} .input-group .form-control {
      border-right: 0 !important;
      border-radius: var(--pz-box-radius) 0 0 var(--pz-box-radius) !important;
    }
    ${SCOPE} .input-group-addon {
      background: var(--pz-surface-3) !important;
      border: 1px solid var(--pz-box-border) !important;
      color: var(--pz-text) !important;
      border-radius: 0 var(--pz-box-radius) var(--pz-box-radius) 0 !important;
    }
    ${SCOPE} input:focus,
    ${SCOPE} select:focus,
    ${SCOPE} textarea:focus,
    ${SCOPE} .form-control:focus {
      border-color: var(--pz-box-border) !important;
      box-shadow: none !important;
      outline: none !important;
    }
    ${SCOPE} .chosen-container-single .chosen-single,
    ${SCOPE} .chosen-container-multi .chosen-choices,
    ${SCOPE} .select2-container .select2-selection,
    ${SCOPE} .select2-container--default .select2-selection--single,
    ${SCOPE} .select2-container--default .select2-selection--multiple {
      background: var(--pz-box-bg) !important;
      border: 1px solid var(--pz-box-border) !important;
      border-radius: var(--pz-box-radius) !important;
      box-shadow: none !important;
      color: var(--pz-text) !important;
    }
    ${SCOPE} .chosen-container-active,
    ${SCOPE} .chosen-with-drop,
    ${SCOPE} .chosen-container-active .chosen-single,
    ${SCOPE} .chosen-with-drop .chosen-single,
    ${SCOPE} .chosen-container-active .chosen-choices,
    ${SCOPE} .chosen-with-drop .chosen-choices {
      border-color: var(--pz-box-border) !important;
      box-shadow: none !important;
      outline: none !important;
    }

    /* DROPDOWN LISTS */
    ${SCOPE} .chosen-container .chosen-drop {
      background: var(--pz-surface) !important;
      border: 1px solid var(--pz-box-border) !important;
      color: var(--pz-text) !important;
      box-shadow: 0 10px 25px rgba(0,0,0,.35) !important;
    }
    ${SCOPE} .chosen-container .chosen-results li {
      background: transparent !important;
      color: var(--pz-text) !important;
      font-weight: 400 !important;
      text-transform: none !important;
      letter-spacing: 0 !important;
    }
    ${SCOPE} .chosen-container .chosen-results li.highlighted {
      background: var(--pz-hover) !important;
    }
    /* Already chosen (Status and Priority have their own colours). */
    ${SCOPE} .chosen-container:not(${STATUS}):not(${PRIO}) .chosen-results li.result-selected {
      background: var(--pz-selected) !important;
      border-left: 4px solid rgba(230,233,239,0.55);
    }

    /* TEXT IN THE DROPDOWN BOXES */
    /* Organisation Name and Attribute, Teams, Users, Status, Priority,
       Channel, Tags and the rest: Chosen and Select2 grey out "Any" and
       give their search field a dark grey text, which disappears on the
       dark box. All of it white, like Search. A Select2 dropdown opens at
       the end of the page, outside the module, so it is reached through
       the page-wide mark (see PAGE-WIDE WIDGETS). */
    ${SCOPE} .chosen-container-single .chosen-single span,
    ${SCOPE} .chosen-container-single .chosen-default,
    ${SCOPE} .chosen-container input,
    ${SCOPE} .chosen-container input::placeholder,
    ${SCOPE} .select2-search__field,
    ${SCOPE} .select2-search__field::placeholder,
    ${PAGE} .select2-container--open .select2-search__field,
    ${PAGE} .select2-container--open .select2-search__field::placeholder,
    ${PAGE} .select2-container--open .select2-results__option {
      color: var(--pz-text) !important;
      -webkit-text-fill-color: var(--pz-text) !important;
      caret-color: var(--pz-text) !important;
    }

    /* STATUS AND PRIORITY CHIPS */
    /* One shape in both modes, modelled on the priority badges in the
       tickets list (bold capitals on a solid colour, small rounded
       corners, no gradient or shadow), so the chips look the same in
       light and dark and match the list below. Only the box around them
       changes with the mode. */
    ${STATUS} .chosen-choices li.search-choice,
    ${PRIO} .chosen-choices li.search-choice {
      position: relative !important;
      padding: 3px 22px 3px 8px !important;
      border-radius: 4px !important;
      margin: 3px 4px 3px 0 !important;
      font-size: 12px !important;
      font-weight: 700 !important;
      line-height: 16px !important;
      letter-spacing: .3px !important;
      text-transform: uppercase !important;
      border: 1px solid rgba(0,0,0,.12) !important;
      background-image: none !important;
      box-shadow: none !important;
    }
    ${STATUS} .chosen-choices li.search-choice[class*="pz-status-"]:not(.pz-status-generic),
    ${PRIO} .chosen-choices li.search-choice {
      color: #fff !important;
    }
    /* The close button as a white x. */
    ${STATUS} .chosen-choices li.search-choice .search-choice-close,
    ${PRIO} .chosen-choices li.search-choice .search-choice-close {
      position: absolute !important;
      right: 5px !important;
      top: 50% !important;
      transform: translateY(-50%) !important;
      width: 14px !important;
      height: 14px !important;
      line-height: 14px !important;
      background: none !important;
      opacity: 1 !important;
    }
    ${STATUS} .chosen-choices li.search-choice .search-choice-close::before,
    ${PRIO} .chosen-choices li.search-choice .search-choice-close::before {
      content: "×";
      display: inline-block;
      width: 14px;
      height: 14px;
      line-height: 14px;
      text-align: center;
      font-weight: 900;
      font-size: 14px;
      color: rgba(255,255,255,0.95);
    }

    /* STATUS */
    ${STATUS} .chosen-choices li.search-choice.pz-status-open     { background: #3f6fd6 !important; }
    ${STATUS} .chosen-choices li.search-choice.pz-status-pending  { background: #2f7d2f !important; }
    ${STATUS} .chosen-choices li.search-choice.pz-status-onhold   { background: #7b2cbf !important; }
    ${STATUS} .chosen-choices li.search-choice.pz-status-resolved { background: #f59e0b !important; }
    ${STATUS} .chosen-choices li.search-choice.pz-status-closed   { background: #4b5563 !important; }
    ${STATUS} .chosen-choices li.search-choice.pz-status-error    { background: #d32f2f !important; }

    /* Dropdown options: a coloured edge and a light tint per status. */
    ${SCOPE} ${STATUS} .chosen-results li {
      color: #fff !important;
      border-left: 6px solid transparent;
      padding-left: 10px;
      border-radius: 4px;
    }
    ${STATUS} .chosen-results li.pz-status-open     { border-left-color: #3f6fd6; background: rgba(63,111,214,0.22) !important; }
    ${STATUS} .chosen-results li.pz-status-pending  { border-left-color: #2f7d2f; background: rgba(47,125,47,0.22) !important; }
    ${STATUS} .chosen-results li.pz-status-onhold   { border-left-color: #7b2cbf; background: rgba(123,44,191,0.22) !important; }
    ${STATUS} .chosen-results li.pz-status-resolved { border-left-color: #f59e0b; background: rgba(245,158,11,0.22) !important; }
    ${STATUS} .chosen-results li.pz-status-closed   { border-left-color: #4b5563; background: rgba(75,85,99,0.22) !important; }
    ${STATUS} .chosen-results li.pz-status-error    { border-left-color: #d32f2f; background: rgba(211,47,47,0.22) !important; }

    /* PRIORITY */
    /* PCM's own priority badge colours (label-priority-*), for the chips
       and the options. */
    ${PRIO} {
      --pz-prio-junk: #9ea3b1;
      --pz-prio-lowest: #b6c1f8;
      --pz-prio-low: #879af4;
      --pz-prio-normal: #85d263;
      --pz-prio-high: #ff9900;
      --pz-prio-highest: #f73633;
    }
    ${PRIO} .chosen-choices li.search-choice.pz-prio-junk    { background: var(--pz-prio-junk) !important; }
    ${PRIO} .chosen-choices li.search-choice.pz-prio-lowest  { background: var(--pz-prio-lowest) !important; }
    ${PRIO} .chosen-choices li.search-choice.pz-prio-low     { background: var(--pz-prio-low) !important; }
    ${PRIO} .chosen-choices li.search-choice.pz-prio-normal  { background: var(--pz-prio-normal) !important; }
    ${PRIO} .chosen-choices li.search-choice.pz-prio-high    { background: var(--pz-prio-high) !important; }
    ${PRIO} .chosen-choices li.search-choice.pz-prio-highest { background: var(--pz-prio-highest) !important; }

    /* Dropdown options: each one filled with its own colour and white bold
       text, as a faint tint was hard to read on the dark background.
       Hover: brighter with a white edge. Already chosen: dimmed, as Chosen
       means it. */
    ${PRIO_OPTION}[class*="pz-prio-"][class*="pz-prio-"] {
      border-left: 0 !important;
      margin: 1px 4px !important;
      padding: 5px 10px !important;
      border-radius: 4px !important;
      color: #fff !important;
      font-weight: 700 !important;
      text-shadow: 0 1px 1px rgba(0,0,0,.35) !important;
    }
    ${PRIO_OPTION}.pz-prio-junk.pz-prio-junk       { background: var(--pz-prio-junk) !important; }
    ${PRIO_OPTION}.pz-prio-lowest.pz-prio-lowest   { background: var(--pz-prio-lowest) !important; }
    ${PRIO_OPTION}.pz-prio-low.pz-prio-low         { background: var(--pz-prio-low) !important; }
    ${PRIO_OPTION}.pz-prio-normal.pz-prio-normal   { background: var(--pz-prio-normal) !important; }
    ${PRIO_OPTION}.pz-prio-high.pz-prio-high       { background: var(--pz-prio-high) !important; }
    ${PRIO_OPTION}.pz-prio-highest.pz-prio-highest { background: var(--pz-prio-highest) !important; }
    ${PRIO_OPTION}[class*="pz-prio-"].highlighted {
      filter: brightness(1.12);
      box-shadow: inset 0 0 0 2px rgba(255,255,255,.85) !important;
    }
    ${PRIO_OPTION}[class*="pz-prio-"].result-selected {
      opacity: .4;
    }

    /* BUTTONS */
    /* Buttons inside the module keep their colours; the top bar is left
       alone. */
    ${SCOPE} .btn.btn-primary { background-color: var(--pz-btn-primary) !important; color: #fff !important; }
    ${SCOPE} .btn.btn-success { background-color: var(--pz-btn-success) !important; color: #fff !important; }
    ${SCOPE} .btn.btn-danger  { background-color: var(--pz-btn-danger) !important; color: #fff !important; }
    ${SCOPE} .btn.btn-warning { background-color: var(--pz-btn-warning) !important; color: #fff !important; }
    ${SCOPE} .btn.btn-info    { background-color: var(--pz-btn-info) !important; color: #fff !important; }

    /* PAGE-WIDE WIDGETS */
    /* Date pickers, menus and Select2 dropdowns open at the end of the
       page, outside the module. */
    ${PAGE} .datepicker,
    ${PAGE} .datepicker-dropdown,
    ${PAGE} .bootstrap-datetimepicker-widget,
    ${PAGE} .daterangepicker,
    ${PAGE} .dropdown-menu {
      background: var(--pz-surface) !important;
      color: var(--pz-text) !important;
      border: 1px solid var(--pz-border) !important;
      box-shadow: 0 10px 25px rgba(0,0,0,.45) !important;
    }
    ${SCOPE} .select2-dropdown,
    ${PAGE} .select2-container--open .select2-dropdown {
      background: var(--pz-surface) !important;
      border: 1px solid var(--pz-border) !important;
      color: var(--pz-text) !important;
    }
    /* The search field in a dropdown that opened outside the module. */
    ${PAGE} .select2-container--open .select2-search__field {
      background: var(--pz-box-bg) !important;
      border: 1px solid var(--pz-box-border) !important;
    }
    ${PAGE} .select2-container--open .select2-results__option--highlighted {
      background: var(--pz-hover) !important;
    }
  `);

  // BOOT
  function startDomObserver() {
    if (domObserver || !document.body) return;
    domObserver = new MutationObserver(() => applyGate.schedule(OBSERVER_APPLY_DELAY_MS));
    domObserver.observe(document.body, { childList: true, subtree: true });
  }

  D.bootUntil(() => !!document.body && !!findRoot(), () => {
    apply();
    startDomObserver();
  }, D.mergeConfig ? D.mergeConfig(BOOT) : BOOT);
})();
