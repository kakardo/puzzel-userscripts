// ==UserScript==
// @name         Antagning Select Text
// @namespace    https://github.com/kakardo/puzzel-userscripts
// @version      1.0_2026-12-15
// @description  Lets you mark and copy text in your applications on antagning.se. Every course in the list is set as draggable, also the ones that cannot be moved (marked "not draggable" by the site itself, such as a course you have been admitted to), so pressing the mouse on their text starts a drag instead of a selection. For those courses only, the drag is switched off the moment you press the mouse, so the text can be marked as usual. Courses that can still be moved up or down keep their dragging. Event-driven: one mousedown listener, no observers, no polling.
// @author       Kardo Rostam
// @match        https://www.antagning.se/*
// @run-at       document-idle
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/Browser_Tools/Antagning_Select_Text.user.js
// ==/UserScript==

// @created = 2026-12-15 23:14

(function () {
    'use strict';

    // INTERNAL SETTINGS
    // A course in the list that the site itself marks as not movable.
    var FIXED_COURSE = 'li.courseitem.coursenotdraggable[draggable="true"]';

    // Switched off when the mouse is pressed on such a course, before the
    // browser decides between dragging and selecting. The site draws the
    // list again now and then, so this is done on every press rather than
    // once.
    document.addEventListener('mousedown', function (event) {
        var course = event.target.closest && event.target.closest(FIXED_COURSE);
        if (course) course.setAttribute('draggable', 'false');
    }, true);
})();
