// ==UserScript==
// @name         PCM Shift Click Select
// @namespace    https://github.com/kakardo/puzzel-userscripts
// @version      1.0_2026-12-03
// @description  Shift+click on the round checkbox in the tickets list marks every ticket between it and the last ticket you clicked, like in a file explorer. The last clicked ticket is remembered (by its ticket number, so it still counts after the list has refreshed, as long as it is on the page); a plain click sets it. The rows between follow the clicked one: marking marks them all, unmarking unmarks them all. Rows are clicked through PCM's own checkbox, so bulk actions see them as if clicked by hand. Shift+click no longer selects the text between the rows. Event-driven: one click and one mousedown listener on the page, no observers, no polling.
// @author       Kardo Rostam
// @match        https://puzzel.cm.puzzel.com/
// @match        https://puzzel.cm.puzzel.com/tickets
// @match        https://puzzel.cm.puzzel.com/tickets?*
// @run-at       document-idle
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCM_Ticket_List/PCM_Shift_Click_Select.user.js
// ==/UserScript==

// @created = 2026-12-03 13:49

(function () {
    'use strict';

    // INTERNAL SETTINGS
    // The round checkbox is the first cell of a ticket row; PCM puts the
    // class "selected" on a marked row.
    var LIST = '#wid-tickets-index';
    var CHECKBOX = 'td.select-control';
    var MARKED = 'selected';
    var LOG = '[PCM Shift Click Select]';

    // The last ticket clicked: its row, and its ticket number to find it
    // again after the list has been redrawn.
    var lastRow = null;
    var lastTicket = '';
    // True while this script clicks the rows in between, so those clicks
    // are not taken as new clicks.
    var busy = false;

    function ticketOf(row) {
        var link = row.querySelector('a[href*="/tickets/"]');
        var match = link && link.getAttribute('href').match(/\/tickets\/(\d+)/);
        return match ? match[1] : '';
    }

    function checkboxCell(target) {
        if (!target || !target.closest) return null;
        var cell = target.closest(CHECKBOX);
        return cell && cell.closest(LIST) ? cell : null;
    }

    // The remembered row: the same element, or after a redraw the row
    // with the same ticket number.
    function anchorIn(rows) {
        if (lastRow && lastRow.isConnected && rows.indexOf(lastRow) !== -1) return lastRow;
        if (!lastTicket) return null;
        for (var i = 0; i < rows.length; i += 1) {
            if (ticketOf(rows[i]) === lastTicket) return rows[i];
        }
        return null;
    }

    function markRange(row) {
        var rows = Array.prototype.slice.call(row.parentNode.rows);
        var anchor = anchorIn(rows);
        if (!anchor || anchor === row) return;
        var from = rows.indexOf(anchor);
        var to = rows.indexOf(row);
        var marked = row.classList.contains(MARKED);
        var step = from < to ? 1 : -1;
        busy = true;
        try {
            for (var i = from + step; i !== to; i += step) {
                var cell = rows[i].querySelector(CHECKBOX);
                if (cell && rows[i].classList.contains(MARKED) !== marked) cell.click();
            }
        } finally {
            busy = false;
        }
    }

    // Shift+mousedown would select the page text between the two rows.
    document.addEventListener('mousedown', function (event) {
        if (event.shiftKey && checkboxCell(event.target)) event.preventDefault();
    }, true);

    // Listened to on the way back up, after PCM has marked or unmarked the
    // clicked row.
    document.addEventListener('click', function (event) {
        if (busy) return;
        var cell = checkboxCell(event.target);
        if (!cell) return;
        var row = cell.closest('tr');
        window.setTimeout(function () {
            try {
                if (event.shiftKey && row.isConnected) markRange(row);
            } catch (err) {
                console.warn(LOG, err);
            }
            lastRow = row;
            lastTicket = ticketOf(row);
        }, 0);
    });
})();
