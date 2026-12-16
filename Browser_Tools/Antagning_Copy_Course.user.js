// ==UserScript==
// @name         Antagning Copy Course
// @namespace    https://github.com/kakardo/puzzel-userscripts
// @version      1.0_2026-12-15
// @description  Adds a "Kopiera kursinfo" button to every course in your applications on antagning.se. It copies the course as compact plain text, ready to paste into a text file: name, credits, university and study location; the admission result with its explanation, selection groups, merit values or reserve place; and the course details (start, end, level, language, code, form, pace, time) with the prerequisites. Works whether the course is opened or closed. Event-driven: buttons are added when the list is drawn, one observer that only adds missing buttons, no polling.
// @author       Kardo Rostam
// @match        https://www.antagning.se/*
// @run-at       document-idle
// @grant        GM_setClipboard
// @downloadURL  https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/Browser_Tools/Antagning_Copy_Course.user.js
// ==/UserScript==

// @created = 2026-12-15 23:58

(function () {
    'use strict';

    // USER SETTINGS
    var BUTTON_TEXT = 'Kopiera kursinfo';
    var COPIED_TEXT = 'Kopierat!';

    // INTERNAL SETTINGS
    var COURSE = 'li.courseitem';
    var BUTTON_CLASS = 'kk-copy-course';
    var NEWLINE = '\r\n';               // plain text files on Windows

    var style = document.createElement('style');
    style.textContent = [
        '.' + BUTTON_CLASS + ' {',
        '  margin: 4px 0 2px; padding: 2px 10px; border: 1px solid #0b6e99; border-radius: 4px;',
        '  background: #fff; color: #0b6e99; font-size: 13px; cursor: pointer;',
        '}',
        '.' + BUTTON_CLASS + ':hover { background: #e8f4fa; }'
    ].join('\n');
    document.head.appendChild(style);

    // TEXT HELPERS
    // All text inside an element, with a space between its parts, so that
    // "är:" and "478" in separate elements read "är: 478". Reads hidden
    // text too, so a closed course copies the same as an open one.
    function textOf(el) {
        if (!el) return '';
        var parts = [];
        var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        var node;
        while ((node = walker.nextNode())) parts.push(node.nodeValue);
        return parts.join(' ').replace(/\s+/g, ' ').replace(/\s+([,.:])/g, '$1').trim();
    }

    // Lines of "Label: value" from a part of the page where each value is
    // marked by a label (span.moreinfolabel). Text after a label, up to the
    // next label, is its value.
    function labelledLines(el, skip) {
        if (!el) return [];
        var copy = el.cloneNode(true);
        if (skip) copy.querySelectorAll(skip).forEach(function (part) { part.remove(); });
        var lines = [];
        var before = '';                 // text found before the first label
        var current = null;
        var walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
        var node;
        while ((node = walker.nextNode())) {
            var text = node.nodeValue.replace(/\s+/g, ' ').trim();
            if (!text) continue;
            var label = node.parentElement && node.parentElement.closest('.moreinfolabel');
            if (label) {
                if (!/:$/.test(text)) text += ':';
                current = { label: text, value: '' };
                lines.push(current);
            } else if (current) {
                current.value += (current.value ? ' ' : '') + text;
            } else {
                before += (before ? ' ' : '') + text;
            }
        }
        // A value written just before its label (seen on some courses).
        if (before && lines.length && !lines[0].value) lines[0].value = before;
        return lines.map(function (line) {
            return (line.label + ' ' + line.value).trim();
        });
    }

    // THE PARTS OF A COURSE
    function nameLines(course) {
        var heading = course.querySelector('h3.coursehead_desktop') || course.querySelector('.coursename');
        var name = '';
        if (heading) {
            var copy = heading.cloneNode(true);
            copy.querySelectorAll('span').forEach(function (part) { part.remove(); });
            name = textOf(copy);
        }
        var lines = [name];
        var facts = course.querySelector('.indentnamearea > .appl_fontsmall');
        if (facts) lines.push(textOf(facts));
        var type = course.querySelector('.course_applied_type');
        if (type) lines.push(textOf(type));
        return lines;
    }

    // The admission result, in the order the page shows it. A list of
    // selection groups or missing prerequisites becomes "* item", with the
    // item's details indented under it.
    function statusLines(course) {
        var wrapper = course.querySelector('.statuswrapper');
        if (!wrapper) return [];
        var lines = [];
        Array.from(wrapper.children).forEach(function (part) {
            if (part.tagName === 'A' || part.classList.contains('graydashedborder')) return;
            if (part.tagName === 'UL') {
                Array.from(part.children).forEach(function (item) {
                    var bits = Array.from(item.children).map(textOf).filter(Boolean);
                    if (!bits.length) bits = [textOf(item)];
                    bits.forEach(function (bit, i) {
                        bit = bit.replace(/^-\s*/, '');
                        lines.push(i === 0 ? '* ' + bit : '  ' + bit);
                    });
                });
                return;
            }
            var paragraphs = part.querySelectorAll('p');
            if (paragraphs.length && part.tagName !== 'P') {
                paragraphs.forEach(function (p) {
                    var text = textOf(p);
                    if (text) lines.push(text);
                });
                return;
            }
            var text = textOf(part);
            if (text) lines.push(text);
        });
        return lines;
    }

    function detailLines(course) {
        var lines = labelledLines(course.querySelector('.coursebasics'));
        // The short prerequisite text and its "Läs mer / Läs mindre" links are
        // left out; the full text is kept.
        var details = course.querySelector('.coursedetails');
        var skip = '.prerequisitetextshortlink, .prerequisitetextfulllink';
        if (details && details.querySelector('.prerequisitetextfull')) skip += ', .prerequisitetextshort';
        var prerequisites = labelledLines(details, skip);
        if (prerequisites.length && lines.length) lines.push('');
        lines = lines.concat(prerequisites);
        return lines;
    }

    function courseText(course) {
        var blocks = [nameLines(course), statusLines(course), detailLines(course)];
        return blocks.filter(function (block) { return block.length; })
            .map(function (block) { return block.join(NEWLINE); })
            .join(NEWLINE + NEWLINE) + NEWLINE;
    }

    // THE BUTTON
    function copyText(text) {
        try {
            GM_setClipboard(text, 'text');
            return Promise.resolve();
        } catch (_) {
            return navigator.clipboard.writeText(text);
        }
    }

    function addButton(course) {
        course.setAttribute('data-kk-copy', '1');
        var place = course.querySelector('.indentnamearea');
        if (!place) return;
        var button = document.createElement('button');
        button.type = 'button';
        button.className = BUTTON_CLASS;
        button.textContent = BUTTON_TEXT;
        button.addEventListener('click', function (event) {
            // The course's own name button opens and closes it; this one must not.
            event.preventDefault();
            event.stopPropagation();
            copyText(courseText(course)).then(function () {
                button.textContent = COPIED_TEXT;
                setTimeout(function () { button.textContent = BUTTON_TEXT; }, 1500);
            });
        });
        place.appendChild(button);
    }

    function addButtons() {
        document.querySelectorAll(COURSE + ':not([data-kk-copy])').forEach(addButton);
    }

    // BOOT
    // The site can draw the list again; the observer only adds buttons to
    // courses that have none yet, once per batch of changes.
    var pending = 0;
    addButtons();
    new MutationObserver(function () {
        if (pending) return;
        pending = requestAnimationFrame(function () {
            pending = 0;
            addButtons();
        });
    }).observe(document.body, { childList: true, subtree: true });
})();
