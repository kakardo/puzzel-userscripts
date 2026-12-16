// ==UserScript==
// @name         PCC Add User From Ticket
// @namespace    https://github.com/kakardo/puzzel-userscripts
// @version      1.0_2026-12-16
// @description  Carries a new user's details from a PCM ticket to the Add User page in Puzzel Admin. Pressing PCC in a ticket (PCM Subscription Buttons) saves the user's name, short id, email and user group. On the Add User page a "Fill from ticket" button then fills First Name (all but the last word of the name), Last Name (the last word), Username (the short id), Email address, Language (NO), the User Group (only when a group with exactly that name exists, otherwise a warning says so) and adds an Azure External User ID with the email. After Save User, the new user's ID is read from the page that opens and copied to the clipboard. The details are kept in Tampermonkey's own storage for two hours. Event-driven: no observers except a short wait for the External User ID row, no polling.
// @author       Kardo Rostam
// @match        https://puzzel.cm.puzzel.com/tickets/*
// @match        https://app.puzzel.com/admin/UsersUsers/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @downloadURL  https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCC_Admin_View/PCC_Add_User_From_Ticket.user.js
// ==/UserScript==

// @created = 2026-12-16 10:55
// @note = WARNING: no company or customer identifying details are allowed anywhere in this file (names, domains, emails, ids, real examples). The user's details only pass through Tampermonkey's storage at runtime.
// @note = The PCM side needs PCM Subscription Buttons, which announces the user's details when PCC is pressed. One script covers both sites because Tampermonkey's storage is only shared within a script.

(function () {
    'use strict';

    // USER SETTINGS
    var LANGUAGE = 'NO';                 // as written in the Language list
    var EXTERNAL_ID_TYPE = 'azure';      // as written in the External User ID type list
    var KEEP_MINUTES = 120;              // ticket details are offered this long

    // INTERNAL SETTINGS
    var USER_KEY = 'pccAddUserTicket';
    var PENDING_KEY = 'pccAddUserPending';
    var EVENT = 'pcm-pcc-user';          // sent by PCM Subscription Buttons
    var BAR_ID = 'pcc-add-user-fill';
    var NOTE_ID = 'pcc-add-user-note';
    var ROW_WAIT_MS = 3000;              // the External User ID row appears within this
    var PENDING_MINUTES = 5;             // a save is matched to the next page this long

    // PCM: SAVING THE DETAILS
    if (location.hostname === 'puzzel.cm.puzzel.com') {
        document.addEventListener(EVENT, function (event) {
            var data = null;
            try { data = JSON.parse(event.detail); } catch (_) { data = null; }
            if (!data || !data.name) return;
            data.at = Date.now();
            GM_setValue(USER_KEY, data);
        });
        return;
    }

    // ADMIN: HELPERS
    function minutesSince(time) {
        return (Date.now() - (time || 0)) / 60000;
    }

    function savedTicket() {
        var data = GM_getValue(USER_KEY, null);
        return data && minutesSince(data.at) < KEEP_MINUTES ? data : null;
    }

    // Set the way typing or picking would, so the page notices.
    function setValue(field, value) {
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function pickOption(select, text) {
        var wanted = String(text || '').trim().toLowerCase();
        var match = null;
        for (var i = 0; i < select.options.length; i++) {
            if (select.options[i].text.trim().toLowerCase() === wanted) {
                match = select.options[i];
                break;
            }
        }
        if (match) setValue(select, match.value);
        return !!match;
    }

    function splitName(name) {
        var parts = String(name).trim().split(/\s+/);
        var last = parts.length > 1 ? parts.pop() : '';
        return { first: parts.join(' '), last: last };
    }

    // A short message at the top of the page, for the copied ID.
    function showNote(text, bad) {
        var note = document.getElementById(NOTE_ID);
        if (!note) {
            note = document.createElement('div');
            note.id = NOTE_ID;
            note.style.cssText = 'position:fixed; top:12px; left:50%; transform:translateX(-50%); z-index:99999;' +
                ' padding:10px 16px; border-radius:6px; font:14px sans-serif; box-shadow:0 4px 14px rgba(0,0,0,.25);';
            note.addEventListener('click', function () { note.remove(); });
            document.body.appendChild(note);
        }
        note.style.background = bad ? '#fdecea' : '#e6f4ea';
        note.style.color = bad ? '#8a1c14' : '#1e5631';
        note.textContent = text;
    }

    // ADMIN: THE EXTERNAL USER ID
    // The "+" under External User ID opens a row with a type list, a text
    // box and an Add ID button. The row is waited for (at most
    // ROW_WAIT_MS), filled and added.
    function externalIdButton() {
        var labels = document.querySelectorAll('label, span, div, p');
        for (var i = 0; i < labels.length; i++) {
            if (labels[i].children.length === 0 && labels[i].textContent.trim() === 'External User ID') {
                return labels[i].parentElement ? labels[i].parentElement.querySelector('button') : null;
            }
        }
        return null;
    }

    function externalIdRow() {
        var selects = document.querySelectorAll('select');
        for (var i = 0; i < selects.length; i++) {
            var select = selects[i];
            var hasType = Array.prototype.some.call(select.options, function (option) {
                return option.text.trim().toLowerCase() === EXTERNAL_ID_TYPE;
            });
            if (!hasType) continue;
            var row = select.parentElement;
            while (row && !(row.querySelector('input[type="text"]') && row.querySelector('button'))) row = row.parentElement;
            if (row) return { select: select, input: row.querySelector('input[type="text"]'), add: row.querySelector('button') };
        }
        return null;
    }

    function addExternalId(email, done) {
        function fill(row) {
            pickOption(row.select, EXTERNAL_ID_TYPE);
            setValue(row.input, email);
            row.add.click();
            done(true);
        }
        var row = externalIdRow();
        if (row) return fill(row);
        var plus = externalIdButton();
        if (!plus) return done(false);
        var observer = new MutationObserver(function () {
            var found = externalIdRow();
            if (!found) return;
            observer.disconnect();
            clearTimeout(timer);
            fill(found);
        });
        var timer = setTimeout(function () {
            observer.disconnect();
            done(false);
        }, ROW_WAIT_MS);
        observer.observe(document.body, { childList: true, subtree: true });
        plus.click();
    }

    // ADMIN: FILLING THE FORM
    function fill(data, message) {
        var warnings = [];
        var name = splitName(data.name);
        setValue(document.getElementById('User_FirstName'), name.first);
        setValue(document.getElementById('User_LastName'), name.last);
        setValue(document.getElementById('User_UserName'), data.id || '');
        setValue(document.getElementById('User_EMail'), data.email || '');

        var language = document.getElementById('LanguageId');
        if (!language || !pickOption(language, LANGUAGE)) warnings.push('Language ' + LANGUAGE + ' not found');

        var group = document.getElementById('User_SelectedUserGroupId');
        if (!data.group) {
            warnings.push('the ticket has no user group');
        } else if (!group || !pickOption(group, data.group)) {
            warnings.push('no user group named "' + data.group + '", pick it yourself');
        }

        addExternalId(data.email || '', function (added) {
            if (!added) warnings.push('the Azure External User ID could not be added');
            message.style.color = warnings.length ? '#b3261e' : '#1e5631';
            message.textContent = warnings.length
                ? 'Filled, but check: ' + warnings.join('; ') + '.'
                : 'Filled. Check the details and press Save User.';
        });
    }

    function buildBar() {
        var first = document.getElementById('User_FirstName');
        var form = first && first.closest('form');
        if (!form || document.getElementById(BAR_ID)) return;
        var data = savedTicket();

        var bar = document.createElement('div');
        bar.id = BAR_ID;
        bar.style.cssText = 'display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin:0 0 16px; padding:10px 14px;' +
            ' border:1px solid #c9c2ef; border-radius:8px; background:#f4f2fd; font-size:14px;';

        var button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Fill from ticket';
        button.style.cssText = 'padding:6px 14px; border:0; border-radius:6px; background:#5b3fa8; color:#fff; font-weight:600; cursor:pointer;';

        var message = document.createElement('span');
        if (data) {
            message.textContent = (data.ticket ? 'Ticket #' + data.ticket + ': ' : '') + data.name + ' (' + data.id + '), ' + data.email;
            button.addEventListener('click', function () { fill(data, message); });
        } else {
            button.disabled = true;
            button.style.opacity = '.5';
            button.style.cursor = 'default';
            message.textContent = 'No ticket details yet: press PCC in a PCM ticket first.';
        }
        bar.appendChild(button);
        bar.appendChild(message);
        form.insertBefore(bar, form.firstChild);

        // The page that opens after Save User shows the new user's ID.
        var save = document.getElementById('saveUserBtn');
        if (save) {
            save.addEventListener('click', function () {
                var username = document.getElementById('User_UserName');
                GM_setValue(PENDING_KEY, { username: username ? username.value : '', at: Date.now() });
            });
        }
    }

    // ADMIN: THE NEW USER'S ID
    // After Save User the next page is checked once: an Edit User address
    // carries the new user's ID, which is copied to the clipboard.
    function catchNewId() {
        var pending = GM_getValue(PENDING_KEY, null);
        if (!pending || minutesSince(pending.at) > PENDING_MINUTES) return;
        GM_setValue(PENDING_KEY, null);
        var match = location.pathname.match(/EditUser\/(\d+)/i);
        if (!match) {
            showNote('User saved, but its ID was not in the page address. Copy it from the page.', true);
            return;
        }
        GM_setClipboard(match[1], 'text');
        showNote('User ID ' + match[1] + (pending.username ? ' (' + pending.username + ')' : '') + ' copied to the clipboard.', false);
    }

    // BOOT
    if (/\/NewUser/i.test(location.pathname)) buildBar();
    else catchNewId();
})();
