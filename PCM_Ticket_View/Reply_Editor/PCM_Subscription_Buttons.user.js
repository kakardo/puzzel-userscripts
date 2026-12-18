// ==UserScript==
// @name         PCM Subscription Buttons
// @namespace    https://github.com/kakardo/puzzel-userscripts
// @version      2.4_2026-12-18
// @description  One-press handling of partner telephony subscription tickets, one button per product (PSI and PCC), each with its own colour and mail template. Both fill the five Change form fields (invoiceable hours, soundfiles, out of hours, to be invoiced, and Invoice Information = the ticket title) and append their confirmation mail to the reply, with the user's name, id, email, user group, and profile team resolved from the first mail in the ticket (iframes included). Values that only exist after configuration stay visible as placeholders. A label present but blank in the mail is reported as empty, by name, on the button and in the console, instead of silently taking the following line as its value. Pressing PCC also hands the user's details to PCC Add User From Ticket (an event on the page), which fills the Add User page in Puzzel Admin. Partner details are read from localStorage, keeping this file free of customer information. Event-driven injection behind the shared visibility gate, no polling.
// @author       Kardo Rostam
// @match        https://puzzel.cm.puzzel.com/tickets/*
// @run-at       document-idle
// @require      https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCM_Shared_Library/PCM_Shared_Library.user.js
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCM_Ticket_View/Reply_Editor/PCM_Subscription_Buttons.user.js
// ==/UserScript==

// @created = 2026-09-02 14:17
// @note = WARNING: no company or customer identifying details are allowed anywhere in this file (names, domains, emails, ids, real examples). The partner name lives in localStorage (pcm-partner-name), never in code.

(function () {
    'use strict';

    // USER SETTINGS
    // The partner greeting name is set once per browser in the console:
    //   localStorage.setItem('pcm-partner-name', 'TheName')
    // {partner} resolves to it, dropped with its leading space if unset.
    var PARTNER_NAME_KEY = 'pcm-partner-name';

    // One button per product. Both fill FORM_VALUES below; each has its
    // own colour and mail template.
    //
    // Placeholders resolved from the ticket's first mail (iframes
    // included), which contains lines shaped like:
    //   User: First Last (USERID, first.last@example.com)
    //   Puzzel User Group: GROUP_NAME
    //   Divert Unanswered Calls to Queue: TEAM_NAME
    //   xxNAMExx / xxFIRSTxLASTxx -> the user's full name
    //   xxUSERxx / xxUSERxIDxx    -> the short id in the parentheses
    //   xxEMAILxx                 -> the user's email address
    //   xxUSER_GROUPxx            -> the Puzzel User Group value
    //   xxPROFILE_TEAMxx          -> the Divert Unanswered Calls value
    // Deliberately left visible for the agent (values that only exist
    // after configuration): xxUSER_IDxx, xxPHONE_NUMBERxx, xxPHONExNUMBERxx.
    var BUTTONS = [
        {
            label: 'PSI',
            className: 'pcm-psi-btn',
            template: 'Hello {partner},\n\nUser xxFIRSTxLASTxx (xxUSERxIDxx) has received a new telephony subscription.\nDirect number = xxPHONExNUMBERxx\n\n>>> HOW TO ADD A PERSONAL NUMBER TO A USER IN PSI\n\n1. Log in to PSI as an administrator and open the user administration.\n\n2. In the Sök (Search) box above the user list, type the user\'s shortname (for example USERID) and press Enter. Full name, email address or uID also work.\n\n3. If the user is not listed, check the three filter drop-downs next to the search box (login status, group and role).\n\n4. On the user\'s row, click Redigera (Edit) in the right-hand column. The row opens for editing.\n\n5. Find the box labelled Telefon (Phone), directly under the user\'s name. Do not use the Mobiltelefon (Cell) box under the email address.\n\n6. Enter the number exactly like this: +46 followed by the digits, for example +46701234567. Spaces and dashes are removed automatically. A number without the + is rejected with the message "Fast telefon måste anges i internationellt format, t.ex. +46701234567." (Fixed phone must be in international format, e.g. +46701234567.)\n\n7. Click Spara ändringar (Save) on the same row.\n\n8. Check the result: a phone icon now shows next to the user\'s name. Hover over it. When it says Aktiv för inkommande (Active for inbound), calls to the number reach the user.\n\n9. If you change this user in Puzzel Organisation Settings later, open the user in PSI again afterwards and check that the Telefon (Phone) box still holds the number. A change in Organisation Settings copies the phone number from Puzzel ID into PSI, and that can replace or clear the personal number.\n\nHave a great day!'
        },
        {
            label: 'PCC',
            className: 'pcm-pcc-btn',
            template: 'Hello,\n\nUser xxNAMExx (xxUSERxx) with User ID xxUSER_IDxx has been created according to the parameters requested.\nDirect number = xxPHONE_NUMBERxx\n\nHave a great day!\n\nxxEMAILxx\nADN xxUSER_GROUPxx xxUSERxx\nxxUSERxx:xxPROFILE_TEAMxx\nxxPHONE_NUMBERxx|Direktenummer;21492400|IF Hovednummer\n\n- Users → Users (+ Integration?)\n- Services → Services (ledig or available)\n- Services → Lists\n- Users → Products -> Call (filter: "Outgoing")\n\t>> 1 1 0\n\t>> 0 1 0'
        }
    ];

    // Form fields to set when the button is pressed. Values overwrite
    // whatever is in the field (the press is an explicit action).
    // '{title}' becomes the ticket title, e.g.
    // '[2026-09-05] New Telephony Subscription for user First Last / S2'.
    // type declares what element the value belongs in. A found field of
    // the wrong type is NEVER written to, only reported: this is what
    // guarantees fields outside this list (like Change Completed, a text
    // box that must never be touched by this script) cannot receive a
    // stray value through a lookup mismatch.
    var FORM_VALUES = [
        { label: 'Additional Invoiceable Hours', value: '0', type: 'select' },
        { label: 'Number of Soundfiles', value: '0', type: 'select' },
        { label: 'Extra invoicing for activation out of hours', value: '0', type: 'select' },
        { label: 'To be invoiced', value: 'yes', type: 'select' },
        { label: 'Invoice Information', value: '{title}', type: 'text' }
    ];

    // INTERNAL SETTINGS
    var BAR_CLASS = 'pcm-sub-bar';
    var STYLE_ID = 'pcm-sub-buttons-style';
    var DONE_FLAG = 'pcmSubButtons';
    // Slightly later than PCM Mail Templates' 150ms so its row exists
    // first and this button lands inside it instead of a bar of its own.
    var OBSERVER_DELAY_MS = 300;

    // First 'User: Name (CAPSID, email)' line wins: that is the
    // Parameters block. 'Opened by:' and the Work notes lines do not
    // match this shape.
    var USER_LINE_RE = /User:\s*([A-Za-zÀ-ɏ' .-]+?)\s*\(([A-Z0-9]{2,}),\s*([^)\s]+)\s*\)/;
    // The value MUST come from the same line as its label. [^\S\r\n] is
    // "whitespace except line breaks", so a label with nothing after it
    // captures an empty string and is reported as empty. Never use \s
    // directly after a label: it matches newlines, so a blank label
    // would take the next line as its value.
    //
    // Add a field by adding a row: key is the ticketData property the
    // template placeholder reads, label is what the console reports.
    var MAIL_FIELDS = [
        {
            key: 'group',
            label: 'Puzzel User Group',
            re: /Puzzel User Group:[^\S\r\n]*([^\r\n]*)/
        },
        {
            key: 'team',
            label: 'Divert Unanswered Calls to Queue',
            re: /Divert Unanswered Calls to Queue:[^\S\r\n]*([^\r\n]*)/
        }
    ];

    var D = window.PCM_DOM;
    if (!D || !D.bootUntil || !D.ensureStyleTag || !D.createVisibilityGate ||
        !D.createFieldFinder || !D.setNativeFieldValue || !D.editorAppendHtml || !D.editorTextToHtml ||
        !D.flashLabel || !D.formReady || !D.cleanText) {
        console.error('[PCM Subscription Buttons] PCM_DOM shared library missing or stale, aborting.');
        return;
    }

    var CSS = [
        '.pcm-psi-btn, .pcm-pcc-btn {',
        '    font-size: 12px;',
        '    padding: 3px 10px;',
        '    font-weight: 700;',
        '}',
        '.pcm-psi-btn {',
        '    background: #d7f0e2;',
        '    border-color: #7cc7a1;',
        '    color: #14523a;',
        '}',
        '.pcm-psi-btn:hover {',
        '    background: #c4e8d4;',
        '    border-color: #57b98a;',
        '}',
        '.pcm-pcc-btn {',
        '    background: #e3e0f7;',
        '    border-color: #a29add;',
        '    color: #35306b;',
        '}',
        '.pcm-pcc-btn:hover {',
        '    background: #d6d1f2;',
        '    border-color: #8a80d4;',
        '}'
    ].join('\n');

    // TICKET DATA (read at click time only)
    function ticketTitle(block) {
        // Preferred: the reply subject 'Re: Puzzel - [180543] TITLE'.
        var m = ((block && block.innerText) || '').match(/Re:\s*Puzzel\s*-\s*\[\d+\]\s*([^\n]+)/);
        if (m) return D.cleanText(m[1]);
        // Fallback: the first '[YYYY-MM-DD] ...' line on the page.
        m = (document.body.innerText || '').match(/\[\d{4}-\d{2}-\d{2}\][^\n]*/);
        return m ? D.cleanText(m[0]) : null;
    }

    // Line breaks rebuilt from the mail's HTML structure (a newline
    // after every <br> and block close). Rendering-based innerText is
    // unreliable here: an iframe without layout degrades it to glued
    // textContent, which would run several lines into one value.
    // DOMParser keeps the untrusted mail HTML inert (no scripts, no
    // resource loads, no event handlers).
    function frameText(frameDoc) {
        var body = frameDoc && frameDoc.body;
        if (!body) return '';
        var html = body.innerHTML.replace(/<br[^>]*>|<\/(p|div|li|td|tr|h[1-6])>/gi, '$&\n');
        try {
            return new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
        } catch (_) {
            return body.textContent || '';
        }
    }

    // The data lines live in the received-mail iframes ONLY. The main
    // document must NEVER be searched: its text includes the reply
    // editor's own HTML source, so after one press a second press would
    // match inside the previously inserted mail and explode the reply
    // with the editor's entire UI text. All values come from the first
    // iframe that contains the User line, so they belong to the same
    // mail.
    function ticketData() {
        var frames = document.querySelectorAll('iframe');
        for (var i = 0; i < frames.length; i++) {
            var doc;
            try { doc = frames[i].contentDocument; } catch (_) { continue; }
            var text = frameText(doc);
            if (!text) continue;
            var m = text.match(USER_LINE_RE);
            if (!m) continue;

            // A field is either resolved, present but EMPTY, or ABSENT.
            // The last two both leave the placeholder in the reply, but
            // they mean different things to whoever reads the ticket, so
            // they are reported separately rather than merged into one
            // "could not resolve" count.
            var data = {
                name: D.cleanText(m[1]),
                id: m[2],
                email: D.cleanText(m[3]),
                empty: [],
                absent: []
            };

            MAIL_FIELDS.forEach(function (field) {
                var hit = text.match(field.re);
                if (!hit) {
                    data[field.key] = null;
                    data.absent.push(field.label);
                    return;
                }
                var value = D.cleanText(hit[1]);
                if (!value) {
                    data[field.key] = null;
                    data.empty.push(field.label);
                    return;
                }
                data[field.key] = value;
            });

            return data;
        }
        return null;
    }

    // FORM FILLING
    var fieldFinder = D.createFieldFinder();

    // Returns the number of fields that could not be found.
    function fillFormValues(title) {
        var missing = 0;
        FORM_VALUES.forEach(function (entry) {
            var field = fieldFinder.field(entry.label);
            if (!field) {
                missing += 1;
                console.warn('[PCM Subscription Buttons] form field not found:', entry.label);
                return;
            }
            var isSelect = field.tagName === 'SELECT';
            if ((entry.type === 'select') !== isSelect) {
                missing += 1;
                console.warn('[PCM Subscription Buttons] wrong field type found for %o, not touching it.', entry.label);
                return;
            }
            var value = entry.value;
            if (value === '{title}') {
                if (!title) {
                    missing += 1;
                    console.warn('[PCM Subscription Buttons] ticket title not found, Invoice Information left as-is.');
                    return;
                }
                value = title;
            }
            if (!D.setNativeFieldValue(field, value)) {
                missing += 1;
                console.warn('[PCM Subscription Buttons] no option %o in the %o dropdown.', value, entry.label);
            }
        });
        return missing;
    }

    // MAIL
    // Placeholders that SHOULD have resolved; whatever survives is
    // counted and reported. xxUSER_IDxx and the phone placeholders are
    // not in this list because they are meant to stay visible.
    var RESOLVABLE_RE = /xxNAMExx|xxFIRSTxLASTxx|xxUSERxx|xxUSERxIDxx|xxEMAILxx|xxUSER_GROUPxx|xxPROFILE_TEAMxx/g;

    function buildMail(template) {
        var text = template;
        var partner = D.cleanText(localStorage.getItem(PARTNER_NAME_KEY) || '');
        text = text.replace(/[ \t]*\{partner\}/g, function (match) {
            return partner ? match.replace('{partner}', partner) : '';
        });

        var data = ticketData();
        var empty = [];
        if (data) {
            text = text
                .replace(/xxNAMExx|xxFIRSTxLASTxx/g, data.name)
                .replace(/xxUSERxx|xxUSERxIDxx/g, data.id)
                .replace(/xxEMAILxx/g, data.email);
            if (data.group) text = text.replace(/xxUSER_GROUPxx/g, data.group);
            if (data.team) text = text.replace(/xxPROFILE_TEAMxx/g, data.team);

            empty = data.empty;
            data.empty.forEach(function (label) {
                console.warn('[PCM Subscription Buttons] %o is in the mail but has NO value. Its placeholder is left in the reply, fill it in by hand.', label);
            });
            data.absent.forEach(function (label) {
                console.warn('[PCM Subscription Buttons] %o line is not in the mail at all. Its placeholder is left in the reply.', label);
            });
        } else {
            console.warn('[PCM Subscription Buttons] no Parameters block found in any mail iframe, every placeholder is left in the reply.');
        }

        var unresolved = (text.match(RESOLVABLE_RE) || []).length;
        if (unresolved) {
            console.warn('[PCM Subscription Buttons] %d mail placeholder(s) could not be resolved from the ticket.', unresolved);
        }
        return { html: D.editorTextToHtml(text), unresolved: unresolved, empty: empty };
    }

    // HANDING OVER
    // The user's details, for PCC Add User From Ticket (a separate script
    // that fills the Add User page in Puzzel Admin). Sent as text in a page
    // event, so any script can listen without depending on this one.
    function announceUser() {
        var data = ticketData();
        if (!data) return;
        var ticket = (location.pathname.match(/\/tickets\/(\d+)/) || [])[1] || '';
        document.dispatchEvent(new CustomEvent('pcm-pcc-user', {
            detail: JSON.stringify({ name: data.name, id: data.id, email: data.email, group: data.group, team: data.team, ticket: ticket })
        }));
    }

    // BUTTONS
    function onPress(container, btn, entry) {
        // Before PCM's Are You Sure plugin has recorded the Forms widget's
        // original values, the filled fields would become the "originals"
        // and Save would stay grey, so the press is ignored until then.
        var probe = document.querySelector('#form-fields-wrapper select, #form-fields-wrapper input:not([type="hidden"]), #form-fields-wrapper textarea');
        if (probe && !D.formReady(probe)) {
            D.flashLabel(btn, 'Loading\u2026');
            return;
        }
        var block = container.closest('form') ||
            container.closest('.timeline-item, .panel, .jarviswidget') ||
            container.parentElement || document.body;

        var title = ticketTitle(block);
        var missing = fillFormValues(title);
        if (entry.label === 'PCC') announceUser();
        var mail = buildMail(entry.template);
        D.editorAppendHtml(container, mail.html);

        // An EMPTY expected field is called out by name on the button:
        // it is the case an agent is most likely to miss, because the
        // ticket looks complete until you notice the blank label.
        if (missing) {
            D.flashLabel(btn, 'Check ' + missing + ' field(s)');
        } else if (mail.empty.length) {
            D.flashLabel(btn, 'Empty in ticket: ' + mail.empty.join(', '));
        } else if (mail.unresolved) {
            D.flashLabel(btn, 'Check ' + mail.unresolved + ' mail var(s)');
        } else {
            D.flashLabel(btn, 'Done');
        }
    }

    function buildButton(container, entry) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-default btn-xs ' + entry.className;
        btn.textContent = entry.label;
        btn.title = entry.label + ' subscription ticket: fill the Change form fields and append the confirmation mail';
        btn.addEventListener('click', function () {
            onPress(container, btn, entry);
        });
        return btn;
    }

    // Joins the PCM Mail Templates row when it exists (soft dependency),
    // otherwise gets a small bar of its own above the editor.
    function ensureButtons() {
        var editors = document.querySelectorAll('.note-editor');
        for (var i = 0; i < editors.length; i++) {
            var container = editors[i];
            if (container.dataset[DONE_FLAG]) continue;
            container.dataset[DONE_FLAG] = '1';

            var bar = container.previousElementSibling;
            if (!bar || !bar.classList.contains('pcm-mail-templates')) {
                var own = document.createElement('div');
                own.className = BAR_CLASS;
                own.style.cssText = 'margin: 6px 0 4px 0; display: flex; gap: 4px;';
                container.parentNode.insertBefore(own, container);
                bar = own;
            }
            for (var b = 0; b < BUTTONS.length; b++) {
                bar.appendChild(buildButton(container, BUTTONS[b]));
            }
        }
    }

    var gate = D.createVisibilityGate(ensureButtons, OBSERVER_DELAY_MS);

    function start() {
        D.ensureStyleTag(STYLE_ID, CSS);
        ensureButtons();

        // PCM Mail Templates announces its bar the moment it is built, so
        // the buttons join it at once. The debounced scan below stays as
        // the fallback (no Mail Templates: a bar of its own).
        document.addEventListener('pcm-mail-templates-bar', ensureButtons);

        var root = document.getElementById('content') || document.body;
        var observer = new MutationObserver(function (mutations) {
            for (var i = 0; i < mutations.length; i++) {
                if (mutations[i].addedNodes.length) {
                    gate.schedule();
                    return;
                }
            }
        });
        observer.observe(root, { childList: true, subtree: true });
    }

    D.bootUntil(function () {
        return !!document.body;
    }, start);
})();
