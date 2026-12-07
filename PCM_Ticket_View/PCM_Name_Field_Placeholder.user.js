// ==UserScript==
// @name         PCM Name Field Placeholder
// @namespace    https://github.com/kakardo/puzzel-userscripts
// @version      2.1_2026-12-07
// @description  Adds a purple placeholder name link above the email in Customer Intelligence only when no visible name already exists. Text that other scripts add (elements with an id starting with "pcm-", such as the "(Reminder: add customer ID)" note, which sits in the empty name line) does not count as a name. Runs once per page load with limited retries.
// @author       Kardo Rostam
// @match        https://puzzel.cm.puzzel.com/*
// @run-at       document-idle
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCM_Ticket_View/PCM_Name_Field_Placeholder.user.js
// ==/UserScript==

// @created = 2026-04-08 09:47

(function () {
    'use strict';

    const PANEL_ID = 'customer-intelligence-table';
    const PLACEHOLDER_ID = 'pcm-ci-name-placeholder-link';
    const PLACEHOLDER_TEXT = 'ADD NAME HERE';
    const PLACEHOLDER_COLOR = '#7A1CAC';
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
    const RETRY_DELAYS_MS = [0, 300, 1000, 2500];

    function isVisible(el) {
        return !!el && el.offsetParent !== null;
    }

    function elementText(el) {
        return (el.innerText || el.textContent || '').trim();
    }

    function getCustomerProfileHref() {
        const preferred = document.querySelector('#cip-customer-name a[href*="/customers/"][href$="/edit"]');
        if (preferred) {
            return preferred.href;
        }

        const links = [...document.querySelectorAll('a[href*="/customers/"][href$="/edit"]')];
        const firstValid = links.find(link => {
            const rawHref = link.getAttribute('href') || '';
            return /\/customers\/\d+\/edit$/i.test(rawHref) || /\/customers\/\d+\/edit$/i.test(link.href || '');
        });

        return firstValid ? firstValid.href : '';
    }

    function getVisibleEmailElement(panel) {
        const candidates = [...panel.querySelectorAll('*')].filter(el => {
            if (!isVisible(el) || el.id === PLACEHOLDER_ID) return false;
            return EMAIL_RE.test(elementText(el));
        });

        candidates.sort((a, b) => elementText(a).length - elementText(b).length);

        return candidates[0] || null;
    }

    // An element's text without what scripts add (elements with an id
    // starting with "pcm-"), so a note placed in the empty name line by
    // another script does not count as a name.
    function ownText(el) {
        let text = '';
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
            const parent = node.parentElement;
            if (parent && parent.closest('[id^="pcm-"]')) continue;
            text += node.nodeValue;
        }
        return text.trim();
    }

    // The placeholder itself is skipped too, as its id starts with "pcm-".
    function hasVisibleNameAboveEmail(panel, emailEl) {
        const emailRect = emailEl.getBoundingClientRect();

        return [...panel.querySelectorAll('*')].some(el => {
            if (!isVisible(el) || el === emailEl || el.closest('[id^="pcm-"]')) return false;

            const text = ownText(el);
            if (!text || EMAIL_RE.test(text) || text === PLACEHOLDER_TEXT) return false;

            return el.getBoundingClientRect().top < emailRect.top - 2;
        });
    }

    // Points the link at the customer profile, or leaves it inert when no
    // profile link was found.
    function setPlaceholderTarget(link, href, emailText) {
        if (href) {
            link.href = href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.cursor = 'pointer';
        } else {
            link.href = '#';
            link.removeAttribute('target');
            link.removeAttribute('rel');
            link.style.cursor = 'default';
        }

        link.title = emailText || 'Customer profile';
    }

    function buildPlaceholderLink(href, emailText) {
        const link = document.createElement('a');
        link.id = PLACEHOLDER_ID;
        link.textContent = PLACEHOLDER_TEXT;

        link.style.color = PLACEHOLDER_COLOR;
        link.style.fontWeight = '700';
        link.style.fontSize = '24px';
        link.style.lineHeight = '1.2';
        link.style.margin = '10px 0 8px 0';
        link.style.textAlign = 'left';
        link.style.display = 'block';
        link.style.textDecoration = 'none';

        setPlaceholderTarget(link, href, emailText);
        return link;
    }

    function removePlaceholder() {
        const placeholder = document.getElementById(PLACEHOLDER_ID);
        if (placeholder) {
            placeholder.remove();
        }
    }

    function applyPlaceholder() {
        const panel = document.getElementById(PANEL_ID);
        if (!panel) return false;

        const emailEl = getVisibleEmailElement(panel);
        if (!emailEl) {
            removePlaceholder();
            return false;
        }

        if (hasVisibleNameAboveEmail(panel, emailEl)) {
            removePlaceholder();
            return true;
        }

        const href = getCustomerProfileHref();
        const emailText = elementText(emailEl);

        let placeholder = document.getElementById(PLACEHOLDER_ID);
        if (!placeholder) {
            placeholder = buildPlaceholderLink(href, emailText);
            emailEl.parentNode.insertBefore(placeholder, emailEl);
            return true;
        }

        if (placeholder.nextSibling !== emailEl) {
            emailEl.parentNode.insertBefore(placeholder, emailEl);
        }

        setPlaceholderTarget(placeholder, href, emailText);
        return true;
    }

    function init() {
        RETRY_DELAYS_MS.forEach(delay => {
            window.setTimeout(() => {
                applyPlaceholder();
            }, delay);
        });
    }

    init();
})();
