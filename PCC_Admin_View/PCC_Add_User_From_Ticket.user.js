// ==UserScript==
// @name         PCC Add User From Ticket
// @namespace    https://github.com/kakardo/puzzel-userscripts
// @version      1.4_2026-12-16
// @description  Carries a new user's details from a PCM ticket to the Add User page in Puzzel Admin. Pressing PCC in a ticket (PCM Subscription Buttons) saves the user's name, short id, email and user group. On the Add User page a "Fill from ticket" button then fills First Name (all but the last word of the name), Last Name (the last word), Username (the short id), Email address, Language (NO), the User Group (only when a group with exactly that name exists, otherwise a warning says so) and adds an Azure External User ID with the email. After Save User, the new user's ID is copied to the clipboard straight away, read from the user's row in the Users list that Admin opens after saving (or, failing that, when the user's Edit User page is opened, within 30 minutes). The details are kept in Tampermonkey's own storage for two hours and then deleted, or deleted as soon as Save User is pressed. Event-driven: no observers except a short wait for the External User ID row, no polling.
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
    var KEEP_MINUTES = 120;              // ticket details are kept this long, then deleted

    // INTERNAL SETTINGS
    var USER_KEY = 'pccAddUserTicket';
    var PENDING_KEY = 'pccAddUserPending';
    var EVENT = 'pcm-pcc-user';          // sent by PCM Subscription Buttons
    var BAR_ID = 'pcc-add-user-fill';
    var NOTE_ID = 'pcc-add-user-note';
    var ROW_WAIT_MS = 3000;              // the External User ID row appears within this
    var PENDING_MINUTES = 30;            // a saved user is waited for this long

    // OLD DETAILS
    // Deleted once KEEP_MINUTES have passed. Checked each time a page with
    // this script opens, on either site, so no timer runs in between.
    function minutesSince(time) {
        return (Date.now() - (time || 0)) / 60000;
    }

    function forgetTicket() {
        GM_setValue(USER_KEY, null);
    }

    var stored = GM_getValue(USER_KEY, null);
    if (stored && minutesSince(stored.at) >= KEEP_MINUTES) forgetTicket();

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
    // The "+" under External User ID opens a box with the type (only
    // azure is offered), a text box and an "Add ID" link. The box is
    // waited for (at most ROW_WAIT_MS), filled and added.
    var PLUS_BUTTON = 'button.addExternalUserIdBtn';
    var ID_BOX = '.add-external-user-id-box';

    function externalIdBox() {
        var box = document.querySelector(ID_BOX);
        if (!box) return null;
        var input = box.querySelector('input.add-external-user-id-input');
        var add = box.querySelector('a.add-external-user-id-link');
        return input && add ? { select: box.querySelector('select'), input: input, add: add } : null;
    }

    function addExternalId(email, done) {
        function fill(box) {
            if (box.select && !box.select.disabled) pickOption(box.select, EXTERNAL_ID_TYPE);
            setValue(box.input, email);
            box.add.click();
            done(true);
        }
        var open = externalIdBox();
        if (open) return fill(open);
        var plus = document.querySelector(PLUS_BUTTON);
        if (!plus) return done(false);
        var observer = new MutationObserver(function () {
            var found = externalIdBox();
            if (!found) return;
            observer.disconnect();
            clearTimeout(timer);
            fill(found);
        });
        var timer = setTimeout(function () {
            observer.disconnect();
            done(false);
        }, ROW_WAIT_MS);
        observer.observe(plus.parentElement || document.body, { childList: true, subtree: true });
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
                // The ticket's details have done their job.
                forgetTicket();
            });
        }
    }

    // ADMIN: THE NEW USER'S ID
    // Admin gives the user its ID once saved. After Save User it opens the
    // Users list, where each name links to the user's Edit User page with
    // the ID in the address: the row whose Username is the saved one gives
    // it. Should the list not hold the row, the user's own Edit User page
    // does (within PENDING_MINUTES).
    function idFromList(username) {
        var links = document.querySelectorAll('a[href*="EditUser/"]');
        for (var i = 0; i < links.length; i++) {
            var row = links[i].closest('tr');
            if (!row) continue;
            var cells = Array.prototype.map.call(row.cells, function (cell) { return cell.textContent.trim(); });
            if (cells.indexOf(username) === -1) continue;
            var match = links[i].getAttribute('href').match(/EditUser\/(\d+)/i);
            if (match) return match[1];
        }
        return '';
    }

    function idFromEditPage(username) {
        var match = location.pathname.match(/EditUser\/(\d+)/i);
        var field = document.getElementById('User_UserName');
        if (!match || !field || field.value.trim() !== username) return '';
        return match[1];
    }

    function catchNewId() {
        var pending = GM_getValue(PENDING_KEY, null);
        if (!pending || !pending.username || minutesSince(pending.at) > PENDING_MINUTES) return;
        var id = idFromList(pending.username) || idFromEditPage(pending.username);
        if (!id) {
            showNote('User ' + pending.username + ' saved, but its ID was not found on this page. Open the user and it is copied for you.', true);
            return;
        }
        GM_setValue(PENDING_KEY, null);
        GM_setClipboard(id, 'text');
        showNote('User ID ' + id + ' (' + pending.username + ') copied to the clipboard.', false);
    }

    // BOOT
    if (/\/NewUser/i.test(location.pathname)) buildBar();
    else catchNewId();
})();
