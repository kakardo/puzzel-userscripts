# Puzzel Userscripts

Tampermonkey scripts for the Puzzel web applications: PCM (ticketing), the Admin console, the agent application and Organisation Settings, plus the shared Geckoboard dashboards and the Help Centre's knowledge base.

[![Download all scripts (zip)](https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20Download%20all%20scripts-Puzzel__Userscripts.zip-2ea44f?style=for-the-badge)](https://github.com/kakardo/puzzel-userscripts/releases/download/latest/Puzzel_Userscripts.zip)

Then in Tampermonkey: Dashboard, Utilities, Import (Zip), pick the downloaded file. All scripts install in one go. Full details under [Installing](#installing).

## Structure

Click a folder to see its scripts, and a script to read what it does.

<details><summary><b><code>PCM_Shared_Library/</code></b>: the shared DOM helper library, used by 26 scripts</summary>

Shared DOM helper library (`PCM_Shared_Library`), loaded via `@require` by scripts that read or watch the page's DOM. Keeps DOM/runtime logic (boot/retry, style injection, observers, widget lookup) in one place so feature scripts only handle their own state and styling. Why there is one library per application: see [below](#why-one-library-per-application-not-one-per-folder).

<ul>
<li>
<details><summary>Scripts that use the library (26)</summary>

- `PCM_Ticket_Info_Extractor`: Reads CI widget, accordion rows, tables; helpers aliased to the lib since 6.1
- `PCM_New_Ticket_Notifier` [Paused]: Table reading, observers, dedupe and JSON storage from the lib
- `Puzzel_Styler_(Ticket_Field)`: Entirely built on `createFieldRuntime`
- `PCM_Form_Buttons`: General DOM work via `PCM_DOM`; GitHub `@require` since 2.3
- `PCM_Unsaved_Form_Warning`: `bootUntil`, `ensureStyleTag`, `createVisibilityGate`, snapshot diffing over form fields
- `PCM_Team_Quick_Select`: `bootUntil`, `ensureStyleTag`, `cleanText`; drives the Chosen team widget
- `PCM Dark Mode (Attributes)` (since 4.6): Watches widget state; `bootUntil`, `ensureStyleTag`, `createVisibilityGate`
- `PCM_Compact_View`: `bootUntil`, `ensureStyleTag`, `createVisibilityGate`; rewrites cells per draw so the visibility gate matters
- `PCM_Unsaved_Attributes_Warning`: Built on `createUnsavedWatcher`
- `PCM_Organisation_Quick_Search`: `createFieldFinder`, `createVisibilityGate`, `flashLabel`; drives the select2 Organisation widget
- `PCM_Partner_Highlight`: `createVisibilityGate`, `installNavigationHooks`; reads the Extractor's outputs
- `PCM_PostIt_Quick_Text`: `bootUntil`, `setNativeFieldValue`, `flashLabel`, `createVisibilityGate`; one scoped MutationObserver
- `PCM_Assign_Buttons`: `bootUntil`, `createVisibilityGate`, `cleanText`; one scoped MutationObserver
- `PCM_Collapse_Categories`: `bootUntil`, `ensureStyleTag`, `createVisibilityGate`; one scoped MutationObserver
- `PCM_Incident_Button`: Field lookup and value setting over the re-rendering Forms widget
- `PCM_Change_Completed_Now`: Widget-scoped observer behind `createVisibilityGate`
- `PCM_Timeline_Box_Autosize`: `createVisibilityGate`, `installNavigationHooks`, `readJson`/`writeJson`; one ResizeObserver plus one scoped MutationObserver
- `PCM_Mail_Templates`: Summernote editor helpers, `createVisibilityGate`, `flashLabel`
- `PCM_Subscription_Buttons`: Field finder, native value setter and editor helpers
- `PCM_Quick_Email`: `bootUntil`, `createVisibilityGate`, `flashLabel`; one scoped MutationObserver plus a bounded wait after assigning
- `PCM_Quick_Emoji`: `bootUntil`, `createVisibilityGate`; one scoped MutationObserver, inserts through Summernote
- `PCM_Customer_ID_Reminder`: `bootUntil`, `createVisibilityGate`, `ensureStyleTag`; one scoped MutationObserver, at most one request per customer and page view
- `PCM_Customer_Ticket_Count`: `bootUntil`, `createVisibilityGate`, `ensureStyleTag`; one scoped MutationObserver, one request per customer and page view, shared with PCM_Customer_ID_Reminder and PCM_Customer_Top_List
- `PCM_Customer_Top_List`: `createVisibilityGate`, `readJson`/`writeJson`, `escapeHtml`; runs at document-start to place the button as early as possible (that observer stops when the page is parsed), the ticket observer only starts on a ticket page
- `PCM_Jira_Quick_Link`: `bootUntil`, `setNativeFieldValue`, `flashLabel`, `createVisibilityGate`; one scoped MutationObserver
- `PCM_No_Access_Redirection_Button`: `bootUntil`, `ensureStyleTag`, `cleanText`; one observer on the direct children of body

</details>
</li>
<li>
<details><summary>Scripts that do not use it (31)</summary>

- `PCM_Name_Field_Placeholder` (since 1.8): Calls no lib functions; bounded one-shot retries, so it stays dependency-free
- `PCM Dark Mode (Ticket List)`: Mostly CSS plus a small toggle; marginal benefit
- `PCM Dark Mode (Ticket, Org, Customer Background)`: Pure CSS
- `PCM_Auto_Refresh`: Timer core, reloads the page every interval; must stay dependency-free
- `PCM_Hide_Columns`: Drives the DataTables API (through unsafeWindow, it has Tampermonkey storage grants), event-driven via init.dt; no DOM watching to share
- `PCM_Selected_Row_Highlight`: Pure CSS on the `selected` class DataTables sets
- `PCM_Last_Activity_Sort`: Drives the DataTables API, event-driven via init.dt and order.dt; no DOM watching to share
- `PCM_Ticket_Search_New_Tab`: One capture-phase key listener; runs at document-start with an observer that only runs while the page loads
- `PCM_Bulk_Update_Presets`: Purely event-driven via `shown.bs.modal`; sets three plain selects
- `PCM_Shift_Click_Select`: One click and one mousedown listener; clicks PCM's own checkboxes
- `PCM_Show_Organisation_Info`: Event-driven via jQuery `ajaxComplete`; one background request per organisation change
- `PCM_Reply_Editor_Autosize`: Pure CSS, a single style tag
- `PCM_Template_ID_Viewer`: Purely event-driven inside one modal
- `PCM_Image_Viewer`: Purely event-driven via `shown.bs.modal` and the iframe load event
- `PCM_Merge_By_Number`: Purely event-driven via `shown.bs.modal`; one lookup per Use click
- `PCM_No_Autoscroll`: Must run at document-start, before the library loads; active only while a ticket opens
- `PCM_Timeline_Preview_Cleanup`: CSS for hiding, plus jQuery `ajaxComplete` and `shown.bs.modal` for avatars; no observers
- `PCC_User_Group_Search`: Different app (Admin console), server-rendered, bounded boot only
- `PCC_Add_User_From_Ticket`: Spans PCM and the Admin console; needs Tampermonkey storage to carry the details between them
- `POS_Access_Log_Filter`: Different app (Organisation Settings), server-rendered, bounded boot plus one row observer
- `PCC_Agent_Highlighter`: Different app (app.puzzel.com). Its SPA machinery (grid rebind, dirty-row tracking, nav hooks) has no PCM_DOM equivalent; overlap is ~15 lines
- `PCC_Request_Alert`: Different app. Watches one status element and adds one main menu entry; nothing to share
- `Help_Centre_Results_Per_Page`: Different app (the Help Centre). Wraps fetch for one settings file only; one observer on the knowledge base area
- `Help_Centre_Tree_View`: Different app. Wraps fetch only to read the search answer; one observer on the knowledge base area
- `Help_Centre_Compact_Layout`: Different app. One stylesheet plus one observer on the knowledge base area
- `PCM_Settings_Keeper`: Only reads and writes browser storage at load and when a page is left; no DOM work
- `PCC_Chat_Quick_Emoji`: Different app. One click and one focus listener; inserts through the browser's own text input
- `PCC_Shortcut_Bar_Keeper`: Different app. Only reads and writes browser storage at load and when the page is left; no DOM work
- `PCC_Softphone_Status_Highlight`: Different app. 99 lines, self-contained, rAF-throttled; only overlap is style injection
- `Geckoboard_Full_Numbers`: Different app (Geckoboard). Pure CSS, a single style tag
- `Geckoboard_Keep_Last_Data`: Different app. Wraps fetch for widget data requests only; no observers, no polling

</details>
</li>
</ul>
</details>
<details><summary><b><code>PCM_Ticket_View/</code></b>: ticket detail page (<code>/tickets/*</code>), 32 scripts</summary>

Scripts for the ticket detail page (`/tickets/*`).

<ul>
<li>
<details><summary><code>PCM_Ticket_Info_Extractor</code>: customer ID, names and partner on one line</summary>

Surfaces CustomerID, Customer Name, Company Name and Partner from Customer Intelligence on one compact line, and publishes them for the other scripts (`PCM_TICKET_INFO`, data attributes, fixed elements, `pcm-ticket-info-ready`). Reads the ID from both the `CustomerID` and the newer `AccountNumber` attribute. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Name_Field_Placeholder</code>: placeholder name link when no name is set</summary>

Adds a placeholder name link in Customer Intelligence when no name is set.

</details>
</li>
<li>
<details><summary><code>PCM_Image_Viewer</code>: zoom, pan and open in tab for attachments</summary>

Upgrades the attachment preview modal with an Open in tab button, zoom controls and drag to pan for images. The preview fills the browser window, and an image opens fitted to all of it. Standalone, purely event-driven.

</details>
</li>
<li>
<details><summary><code>PCM_Merge_By_Number</code>: merge into a ticket by its number</summary>

Adds a ticket number field to the Merge Tickets window, because PCM's search list leaves out some tickets it does accept as merge targets (seen with tickets generated from incoming mail). The ticket is looked up and shown first; you still press PCM's own Merge button. Limitation: a ticket created by hand in PCM (no initial channel) cannot be merged in either direction; PCM refuses it, so link such tickets with Parent and Child Tickets instead. Optional automatic lookup from PCM's own search field. Standalone, purely event-driven.

</details>
</li>
<li>
<details><summary><code>PCM_Customer_ID_Reminder</code>: reminder when a frequent customer has no ID</summary>

A red "(Reminder: add customer ID)" after the customer's name in Customer Intelligence when the customer's profile has no ID (no Organisations section) and the customer has 5 or more tickets; the tickets are counted from the list PCM loads for Customer Tickets, fetched once and only read. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Customer_Ticket_Count</code>: number of tickets in the Customer Tickets heading</summary>

The customer's number of tickets in bold colour in the Customer Tickets heading of Customer Intelligence, for example "Customer Tickets (110)", without opening the section. Shares its one request per customer with `PCM_Customer_ID_Reminder` and `PCM_Customer_Top_List`. Customers with 500 or more tickets are counted in full once a week (5,000 per request, at most 20,000), kept in this browser for 7 days; click the number to count again. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Customer_Top_List</code>: top list of customers with the most tickets</summary>

A "Top" button in the top bar, right of Help and in the same style (fades in as the page loads), with two lists of the customers with the most tickets: last 30 days (with the share of their all-time total) and all time. Built as you work from the customers you open (name, total and recent ticket times saved in Tampermonkey's own storage, so clearing the browser cache keeps them, one entry per customer profile id, only customers with 5 or more tickets; names link to the profile, with the company after them on the same line (no number; the account id in the tooltip; it opens the organisation in PCM); a Sync button refreshes every customer in both lists, counts and profile (name, company), and shows the time and data it took), so no extra requests. A Stats tab counts your visits in this browser (today, this week, all time): tickets visited and the ticket list visited (F5 counts; Auto Refresh only reloads the table, so it does not). Runs on every PCM page from document-start. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Settings_Keeper</code>: PCM settings survive a cleared cache</summary>

Keeps a copy of the PCM settings kept in the browser (widget layout per page, the ticket list's page length, sorting and auto-submit, and the settings of Jira Quick Link, PostIt Quick Text, Last Activity Sort, Auto Refresh and Timeline Preview Cleanup) in Tampermonkey's storage, and puts back missing ones after the cache is cleared, before PCM reads them. Hide Columns and Compact View keep their own copy. Runs on every PCM page from document-start. Standalone.

</details>
</li>
<li>
<details><summary><code>PCM_No_Autoscroll</code>: ticket opens at the top, not at the Timeline</summary>

Keeps a ticket at the top when it opens instead of jumping down to the Timeline. Stops page scrolls started by code for 20 seconds after opening; your own scrolling always works and does not end it (so a small scroll while loading no longer lets the jump through), and clicks and typing do not end it either. Runs at document-start so it is in place before PCM's code. Standalone.

</details>
</li>
<li>
<details><summary><code>PCM_Timeline_Preview_Cleanup</code>: tidier Timeline Preview window</summary>

Tidies the Timeline Preview window shown when clicking an older ticket in Customer Intelligence. Hides the "Rules applied" entries (which types are hidden is a list at the top), merges entries in the same minute by the same person into one row, shows system events as slim rows, status changes as coloured status labels, shows the previewed ticket's organisation in a bar at the top (read from that ticket's page), and puts an avatar in front of entries done by a person: coloured initials, or their profile picture once their user id has been learned from an Assigned To list (kept in localStorage). Standalone, event-driven via jQuery's ajaxComplete.

</details>
</li>
<li>
<details><summary><code>PCM_Jira_Quick_Link</code>: one-press link of your Jira issue</summary>

A split button right of Link Issue in the Jira widget; the key half fills in your saved Jira key and presses Link Issue (when another issue is linked it unlinks that one first, then links the new key), the arrow lets you type the key (remembered per browser). Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_No_Access_Redirection_Button</code>: Go to ticket list after a reassign</summary>

Adds a large Go to ticket list button to the "Ticket reassigned" message shown after sending a ticket to a team you cannot access, skipping the leave-page prompt; PCM's Confirm is replaced by a "stay in this ticket" link. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><b><code>Attributes/</code></b>: the Attributes widget, 9 scripts</summary>

Scripts scoped to the Attributes widget (Organisation, Team, Assigned To, Status, Priority, Tags).

<ul>
<li>
<details><summary><code>Puzzel_Styler_(Ticket_Field)</code>: coloured Assigned-To, Status and Priority</summary>

Highlights Assigned-To, Status and Priority fields (Priority in the tickets list's badge colours). Built on the library's `createFieldRuntime`.

</details>
</li>
<li>
<details><summary><code>PCM_Team_Quick_Select</code>: one-click team buttons</summary>

One-click buttons under the Team dropdown that select configured teams in the Chosen widget, each team in its own colour. Teams tied to one Puzzel Service also set it in the Forms widget, left unsaved (red border until saved). Teams are a config array at the top. SAVE_RIGHT_AWAY (off by default) makes a press save right away, once PCM has reloaded Assigned To for the new team (saves every change in Attributes). Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Organisation_Quick_Search</code>: one-click organisation searches</summary>

One-click search buttons under the Organisation dropdown for the Customer ID found on the ticket, the Customer ID entered in Forms (when it differs), and fixed search strings; a single matching organisation is picked automatically. Also stops the browser's own plain list from opening on top of the Organisation dropdown, and the dropdown loads nothing until you type (a setting at the top). Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Show_Organisation_Info</code>: organisation info right after saving</summary>

Shows the Organisation Information module right after an organisation is saved in Attributes, instead of only after a reload, by loading it once from the ticket page in the background. Standalone, event-driven via jQuery's ajaxComplete.

</details>
</li>
<li>
<details><summary><code>PCM_Partner_Highlight</code>: partner name beside the Attributes heading</summary>

Shows the ticket's partner in large purple letters beside the Attributes heading, read from the Ticket Info Extractor; nothing is shown without a partner. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Collapse_Categories</code>: Categories folded away until needed</summary>

Folds away the Categories section of Attributes until you click its heading; it opens by itself when a category has a value, and the heading shows how many are set. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Assign_Buttons</code>: Me and Unassign buttons</summary>

Me and Unassign buttons beside the Assigned To label; Me picks you (recognised from your profile picture in the top bar) and is greyed out when you are not in the team's list, Unassign picks the empty entry. You still press Save; SAVE_RIGHT_AWAY (off by default) makes a press save right away (saves every change in Attributes). Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_PostIt_Quick_Text</code>: one-press text for the Post-It Note</summary>

A red button beside the Post-It Note label that writes INCIDENT into the note (as its first line when there is text already, not at all when it is there); the arrow beside it lets you type another text for the button, remembered per browser. You still press Save. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Unsaved_Attributes_Warning</code>: warning for unsaved Attributes changes</summary>

Snapshot-based unsaved change detection for the Attributes widget; highlights changed fields and dropdowns and shows a warning next to Save. A save pressed by `PCM_Assign_Buttons` or `PCM_Team_Quick_Select` clears the warning too. Uses the shared DOM library.

</details>
</li>
</ul>
</details>
</li>
<li>
<details><summary><b><code>Forms/</code></b>: the Forms widget, 4 scripts</summary>

Scripts scoped to the Forms widget.

<ul>
<li>
<details><summary><code>PCM_Form_Buttons</code>: copy buttons and autofill for customer fields</summary>

Copy buttons for CustomerId/Name above `Form:`, reading the Extractor's published outputs, plus autofill of empty Customer ID / Customer Ref fields (red ring until saved, the name with capital first letters); a saved Customer Ref name starting with a small letter gets a capital first letter and an orange ring until saved. Uses the shared DOM library. Renamed from `PCM_Organisation_Copy_Buttons` in 3.6, when the Attributes > Organisation button was dropped.

</details>
</li>
<li>
<details><summary><code>PCM_Unsaved_Form_Warning</code>: warning for unsaved Forms changes</summary>

Snapshot-based unsaved change detection for the Forms widget; highlights changed fields and shows a warning next to Save ("Corrected values, please save" in orange when only `PCM_Form_Buttons` corrections are unsaved). Colour, mode, and text are settings at the top. When PCM's server fails to load (part of) the form, it takes away the loading overlay PCM leaves up and offers "Try again". Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Incident_Button</code>: one-press platform incident preset</summary>

One button that sets the Forms widget to the platform-incident preset (Form, Puzzel Service, Product Area, cause, Impact, Urgency), waiting for each re-render. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Change_Completed_Now</code>: Now button for Change Completed</summary>

A Now button beside Change Completed that fills in the current date and time with the timezone visible. Uses the shared DOM library.

</details>
</li>
</ul>
</details>
</li>
<li>
<details><summary><b><code>Reply_Editor/</code></b>: the reply editor, 7 scripts</summary>

Scripts scoped to the Summernote reply editor.

<ul>
<li>
<details><summary><code>PCM_Reply_Editor_Autosize</code>: reply editor grows with its text</summary>

The reply editor grows with its text from 10 rows and only scrolls past 100 rows. Pure CSS, standalone.

</details>
</li>
<li>
<details><summary><code>PCM_Timeline_Box_Autosize</code>: Timeline boxes sized to their content</summary>

Sizes the Timeline boxes (notes, mails, API entries) to their content between a min and max height, wraps long lines so there is no sideways scrolling (switchable), with a Box Sizing menu next to Timeline Options. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Mail_Templates</code>: mail template buttons and placeholders</summary>

Template buttons and dropdowns above the reply editor, with `{firstName}`, `{fullName}`, `{customer}`, `{partner}` and `{ticket}` placeholders and one-press shortcuts to PCM's own Insert Template entries. A "Fill {{ }}" button fills PCM variables such as `{{customer:name}}` and `{{ticket:ticket_ref}}` in pasted text with the ticket's values. The editor is kept out of browser page translation, so typing is never rewritten and the cursor stays put. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Subscription_Buttons</code>: one-press subscription ticket handling</summary>

One-press handling of partner telephony subscription tickets (one button per product): fills the Change form fields and appends the confirmation mail, with user details read from the first mail in the ticket. The PSI mail also carries a short guide on adding a personal number in PSI. PCC also hands the user's details to `PCC_Add_User_From_Ticket`. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Quick_Email</code>: one Email button next to Add Note</summary>

Replaces PCM's Reply and Start Conversation buttons with one always-visible Email button next to Add Note in the Timeline header; presses Reply, or Start Conversation's help option without the menu, and first PCM's own Assign To Me when you are not assigned. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Quick_Emoji</code>: one-press emoji buttons</summary>

One-press emoji buttons in the reply editor toolbar right after the emoji picker, starting with the smiling face; more are a list at the top. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Template_ID_Viewer</code>: shows and copies a template's id</summary>

Shows and copies the numeric template id of the selected entry in PCM's Insert Template modal. Standalone, purely event-driven.

</details>
</li>
</ul>
</details>
</li>
</ul>
</details>
<details><summary><b><code>PCM_Ticket_List/</code></b>: ticket list (<code>/tickets</code>) and dashboard (<code>/</code>), 9 scripts</summary>

Scripts for the ticket list page (`/tickets`) and dashboard (`/`).

<ul>
<li>
<details><summary><code>PCM_Auto_Refresh</code>: reloads the list on an interval</summary>

Auto-reloads the page on an interval with a countdown ring UI. Standalone and light by default; turns dark with the toggle in `PCM_Dark_Mode_(Ticket_List)` when that script is installed (optional link, not a dependency).

</details>
</li>
<li>
<details><summary><code>PCM_New_Ticket_Notifier</code>: [Paused] alerts on new tickets</summary>

**Paused:** it does nothing until `ENABLED` at the top of the script is set to true. Alerts on new tickets in the PCM ticket list. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Hide_Columns</code>: choose which columns to show</summary>

Hide Columns button with a checkbox panel per column; localStorage persistence with a backup in Tampermonkey storage (restored after a cleared cache) with a FORCE_HIDDEN override at the top. Standalone, drives the DataTables API.

</details>
</li>
<li>
<details><summary><code>PCM_Compact_View</code>: tighter table with short times</summary>

A Compact Menu button left of Hide Columns (settings backed up in Tampermonkey storage, restored after a cleared cache); tight cell padding, table shrinks to content, Subject clamped to a configurable line count, times shortened (s/m/h/d/w/mo/y, "less than a minute" to <1m). When PCM's ticket preview on hover is switched on, the popup is hidden by default and can be brought back with a checkbox in the menu. Uses the shared DOM library.

</details>
</li>
<li>
<details><summary><code>PCM_Selected_Row_Highlight</code>: clear marking of selected rows</summary>

Makes selected rows (round checkbox) clear in light and dark mode with a coloured left band, bold coloured text and a tint laid over the row's own colour, so SLA colours still show. Standalone, pure CSS; dark colours follow the toggle in `PCM_Dark_Mode_(Ticket_List)`.

</details>
</li>
<li>
<details><summary><code>PCM_Last_Activity_Sort</code>: sort by Last Activity, kept across reloads</summary>

Makes the Last Activity column sortable (server-side, so the whole list is sorted) and keeps that sort across reloads. Standalone, drives the DataTables API.

</details>
</li>
<li>
<details><summary><code>PCM_Ticket_Search_New_Tab</code>: open a ticket number in a new tab</summary>

A small arrow button next to the top bar's Ticket # field (or Ctrl+Enter / Shift+Enter in it) opens that ticket in a new tab (plain Enter as before, or always a new tab with ALWAYS_NEW_TAB). The arrow sits inside the field's right edge, so the field never moves, and fades in while the field has focus and something is typed, so it never covers the text. Runs on every PCM page from document-start. Standalone, one key listener.

</details>
</li>
<li>
<details><summary><code>PCM_Bulk_Update_Presets</code>: preset buttons for bulk updates</summary>

Preset buttons in the bulk "Updating Ticket(s)" window; Spam fills in Team Spam/Virus Quarantine, Status Closed and Priority Junk. You still press Update. Presets are a list at the top. Standalone, event-driven via shown.bs.modal.

</details>
</li>
<li>
<details><summary><code>PCM_Shift_Click_Select</code>: Shift+click marks every ticket in between</summary>

Shift+click on a round checkbox marks every ticket between it and the last one you clicked (or unmarks them, when the click unmarks). The last clicked ticket is remembered by its number, so it still works after the list refreshes. Rows are marked through PCM's own checkbox, so bulk actions see them. Standalone, one click listener.

</details>
</li>
<li>
<details><summary><code>Dark_Mode/</code>: dark mode in three scripts</summary>

Dark mode split into three scripts (page background, ticket list table, attributes search module). The Ticket List script puts its on/off toggle in the top bar between the bell and the profile picture and colours every SLA step, with overdue rows in red text. The Ticket List script owns the toggle and marks the page; the toggle also appears on ticket, customer and organisation pages (no table work there), where the background script follows it; the Attributes script follows that mark, so install them together. Only the Attributes script uses the shared DOM library.

</details>
</li>
</ul>
</details>
<details><summary><b><code>PCC_Admin_View/</code></b>: Admin console (app.puzzel.com/admin), 2 scripts</summary>

Scripts for the Puzzel Admin console (app.puzzel.com/admin), a different app from PCM.

<ul>
<li>
<details><summary><code>PCC_User_Group_Search</code>: search box for the User Group dropdown</summary>

Search box that live-filters the User Group dropdown on the Add/Edit User pages. Standalone (server-rendered pages, no DOM watching to share).

</details>
</li>
<li>
<details><summary><code>PCC_Add_User_From_Ticket</code>: fill Add User from a PCM ticket</summary>

Pressing PCC in a PCM ticket (PCM Subscription Buttons) saves the new user's name, short id, email and user group. A "Fill from ticket" button on the Add User page then fills the name, username, email, language and user group (warning when the group does not exist) and adds an Azure External User ID with the email. After Save User, the new user's ID is copied to the clipboard straight away, from the Users list Admin opens after saving. Also runs on PCM ticket pages, to receive the details.

</details>
</li>
</ul>
</details>
<details><summary><b><code>Organisation_Settings/</code></b>: Organisation Settings (app.puzzel.com/settings), 1 script</summary>

Scripts for Puzzel Organisation Settings (app.puzzel.com/settings and uk.puzzel.com/settings), a different app from PCM.

<ul>
<li>
<details><summary><code>POS_Access_Log_Filter</code>: filter for the Access log</summary>

Filter box above the Access log table; only rows whose Puzzel Id contains the typed text (or any of several comma-separated terms) stay visible. Standalone.

</details>
</li>
</ul>
</details>
<details><summary><b><code>Geckoboard/</code></b>: shared Geckoboard dashboards, 2 scripts</summary>

Scripts for shared Geckoboard dashboards (share.geckoboard.com, which frames the dashboard from app.geckoboard.com; the scripts run in that frame), a different app from PCM.

<ul>
<li>
<details><summary><code>Geckoboard_Full_Numbers</code>: full numbers in table widgets</summary>

Shows numbers in table widgets in full instead of cut off with an ellipsis ("1,6..." becomes the whole number); right-aligned cells grow into the empty space on their left, names keep their normal shortening. Pure CSS, standalone.

</details>
</li>
<li>
<details><summary><code>Geckoboard_Keep_Last_Data</code>: keeps the last data when a refresh fails</summary>

When Geckoboard's data server fails a widget refresh (for example error 520), retries after 1 and 3 seconds and otherwise gives the widget its last good data, or (when it never loaded) leaves the failed request unanswered so the widget keeps what it shows, instead of "Failed to load widget data"; a note in the corner says when saved data is shown and how old it is. Runs at document-start so it wraps fetch before Geckoboard does. Standalone.

</details>
</li>
</ul>
</details>
<details><summary><b><code>PCC_Agent_View/</code></b>: agent application (app.puzzel.com/agent), 5 scripts</summary>

Scripts for the agent application (app.puzzel.com/agent), a different app from PCM.

<ul>
<li>
<details><summary><code>PCC_Agent_Highlighter</code>: coloured agent rows and name badges</summary>

Highlights agent rows by status/profile and badges names in the ARIA agents grid. SPA-safe (grid rebinding, navigation hooks). Standalone.

</details>
</li>
<li>
<details><summary><code>PCC_Softphone_Status_Highlight</code>: coloured Softphone status</summary>

Colours the Softphone Online/Offline value in the header. Standalone.

</details>
</li>
<li>
<details><summary><code>PCC_Request_Alert</code>: alert when your status leaves Ready or a chat arrives</summary>

Rings (and optionally notifies, flashes the tab title or the screen) when your status leaves Ready or a chat request arrives. Settings in the code and under the main menu. Standalone.

</details>
</li>
<li>
<details><summary><code>PCC_Shortcut_Bar_Keeper</code>: the shortcut bar survives a cleared cache</summary>

Keeps a copy of the shortcut bar (and the PCC Request Alert settings and sound) in Tampermonkey's storage, never sign-in data; the application's own settings are saved on Puzzel's server and need no copy. After the browser cache is cleared it puts them back once you are signed in, and reloads the page once. Per agent account. Runs at document-start. Standalone.

</details>
</li>
<li>
<details><summary><code>PCC_Chat_Quick_Emoji</code>: one-press emojis in the chat</summary>

One-press emoji buttons in the chat, right after the buttons under the message box; a press puts the emoji where the cursor is, as if typed. Typing :1 to :4 (after a space or at the start of a line) turns into the emoji at that place; hovering a button shows its shortcut. The emojis are a list at the top. They appear as soon as a chat is on screen (checked after the page loads, after clicks and when the message box gets the focus), no observers. Standalone.

</details>
</li>
</ul>
</details>

<details><summary><b><code>Help_Centre/</code></b>: Puzzel Help Centre (www.puzzel.com/help), 3 scripts</summary>

Scripts for the public Puzzel Help Centre and its knowledge base, a different app from PCM.

<ul>
<li>
<details><summary><code>Help_Centre_Results_Per_Page</code>: more search results per page</summary>

Shows 20 knowledge base search results per page instead of 5, with a "Results per page" dropdown next to the result count (5, 10, 20 or 25). It changes the number in the knowledge base's own settings file as the page loads, so the knowledge base pages the results itself. The server returns at most 25 results per search; at that limit a short note beside the count says so. Runs at document-start. Standalone.

</details>
</li>
<li>
<details><summary><code>Help_Centre_Tree_View</code>: search results as a tree</summary>

A "Tree view" button shows all results of a search as a tree grouped by the parts of their titles, each group folding open and shut; "List view" goes back. Read from the search answer the knowledge base already receives, so no extra requests. Runs at document-start. Standalone.

</details>
</li>
<li>
<details><summary><code>Help_Centre_Compact_Layout</code>: less empty space on every page</summary>

A lower banner, less space around System Status, the ticket buttons, the search field and the breadcrumb, the results heading on one line, and less space around an article's title. Runs at document-start. Standalone.

</details>
</li>
</ul>
</details>

### Why one library per application, not one per folder

All PCM scripts target the same web app (puzzel.cm.puzzel.com, SmartAdmin/jarviswidget, Bootstrap accordions, DataTables, Chosen), so the same DOM helpers are valid on every PCM page. One shared library in `PCM_Shared_Library/` avoids per-folder copies drifting apart.

The boundary is the application, not the repo. `PCC_Agent_View/` targets app.puzzel.com, an ARIA-grid SPA with nothing structurally in common with PCM, so PCC scripts must NOT require `PCM_Shared_Library`. If a third PCC script ever needs the agents grid or SPA navigation handling, extract the rebind/nav-hook machinery from `PCC_Agent_Highlighter` into a separate `PCC_DOM_Shared` module rather than reusing the PCM library.

Not every script should use it, though. The rule of thumb:

- Scripts that read or watch Puzzel's DOM structure (extracting data, reacting to widget changes) `@require` the shared library. They benefit from `bootUntil`, `ensureStyleTag`, observer lifecycle helpers, and widget lookup, and they should abort with a console error if `PCM_DOM` is missing.
- Scripts that are pure CSS (`GM_addStyle` only) or pure timers stay standalone. A dependency adds nothing for them, and keeping them dependency-free means they cannot break if the `@require` fetch fails.

If ticket-list-specific helpers are ever needed (e.g. DataTables redraw hooks), add them additively to the shared library rather than forking it per folder.

## Installing

### All scripts at once

Download the auto-built bundle, then in Tampermonkey go to Dashboard - Utilities - Import (Zip) and pick the zip. Tampermonkey installs every script in it in one action; the zip matches Tampermonkey's own backup layout (plain `.user.js` files at the root). If the Utilities tab is missing, set Config Mode to Beginner or Advanced in Settings. Dragging the unzipped files into the dashboard works too.

```
https://github.com/kakardo/puzzel-userscripts/releases/download/latest/Puzzel_Userscripts.zip
```

A GitHub Actions workflow (`.github/workflows/build_script_bundle.yml`) rebuilds this zip on every push that touches a script, so it always contains the current versions. The DOM library is not in the zip; scripts fetch it themselves via `@require`.

### One script at a time

Open the raw GitHub URL of any script in a browser with Tampermonkey installed, for example:

```
https://raw.githubusercontent.com/kakardo/puzzel-userscripts/main/PCM_Ticket_List/PCM_New_Ticket_Notifier.user.js
```

Tampermonkey detects the `.user.js` extension and offers to install it directly. Do this once per script.

## Auto-updates

Every script's `@downloadURL` points at its own raw GitHub URL. Filenames are stable (no version or date), so the URL never changes; Tampermonkey periodically checks it for a higher `@version` and, if found, installs the new file from it. There is no separate `@updateURL`: without one, Tampermonkey checks `@downloadURL`.

## Shared DOM library

Scripts that use the shared library pull in `PCM_Shared_Library/PCM_Shared_Library.user.js` via `@require`, pointed at the raw GitHub URL.

Since v1.8 the library also owns the small utilities the scripts used to duplicate: `cleanText`, `wait`, `escapeRegExp`, `uniqueTexts`, `uniqueElements`, `readJson`/`writeJson`, and `createVisibilityGate` (the battery pattern: skip work while the tab is hidden, one catch-up run on return). Since v1.9 it also owns `installNavigationHooks`: one shared history wrap for SPA navigation detection with per-script callbacks, replacing the per-script copies that stacked multiple wrappers on `history.pushState`. Since v2.0 it additionally owns the machinery the Forms and Reply_Editor scripts used to carry as private copies: `createFieldFinder` (label-based form field lookup with a connected-node cache), `setNativeFieldValue` (select-aware value setter firing input/change through the native setter), the Summernote editor helpers (`editorTextToHtml`, `editorIsEmpty`, `editorAppendHtml`), `flashLabel` (transient button label swap), and `createUnsavedWatcher` (the snapshot-based unsaved-change engine behind PCM_Unsaved_Form_Warning, configurable per widget zone with per-zone save clearing). Since v2.3 `formReady` and `recheckForm` cover PCM's "Are You Sure" form plugin: scripts that write Attributes or Forms fields wait until it has recorded the original values (a write before that would be taken as the saved value and keep Save grey), and `setNativeFieldValue` asks it to re-check after every write; `withAccordionTemporarilyOpen` now closes its pane after the open animation. Since v2.2 `createUnsavedWatcher` names each field by its label's own text, so notes or buttons placed inside a label (PCM's "(User is online)", the Assign and Post-It buttons) no longer make a saved field look unsaved after a re-render. Since v2.8 `labelText` is that rule for every script: a label's own text, or, when PCM wraps the text in an element of its own (seen after picking an organisation), all its text except buttons, fields and the scripts' own elements; Assign Buttons, PostIt Quick Text and Team Quick Select find their fields with it. New scripts should use these instead of writing their own. Scripts that depend on newer helpers must check for them in their startup guard so a stale cached library fails loudly.

Important: Tampermonkey fetches `@require` content once and caches it. It only re-fetches when the parent script's own `@version` changes, when the script is re-saved in the Tampermonkey editor, or on the Externals update interval. Scripts without code changes are not version-bumped when the library changes; after a library change is pushed, refresh the requiring scripts in Tampermonkey (re-save, or Check for userscript updates). `PCM_DOM.LIB_VERSION` (since lib 2.1) shows the loaded library version in the console, and scripts that need newer helpers fail loudly in their startup guard.

## CI

Two GitHub Actions workflows run automatically:

- `lint_scripts.yml`: on every push and pull request, syntax-checks all userscripts and enforces the repo rules via `tools/lint_scripts.py`: uniform headers (the `==UserScript==` block first, then `@created` and any `@note` lines right under it), a correct `@downloadURL`, version format, no em/en dashes, and a bumped `@version` on every changed script. (The library cascade check was removed in lint 1.2: requiring scripts are refreshed manually instead, see Shared DOM library.)
- `build_script_bundle.yml`: rebuilds the download bundle on script changes (see Installing).

## Energy efficiency rules

All scripts are used on battery-powered laptops with the tab frequently hidden or the window covered, in Chrome, Edge, Opera, and Firefox (note: Firefox does not treat covered windows as hidden, only minimised ones or unselected tabs). The rules:

- No periodic work while `document.hidden` unless background operation IS the feature (Auto_Refresh reloads, New Ticket Notifier alerts). Everything else skips and catches up once on `visibilitychange`, via `createVisibilityGate` where the lib is available.
- Scope MutationObservers as narrowly as possible and never observe attributes on roots the script itself writes classes to (this caused a frame-rate feedback loop in the softphone script once).
- Prefer event-driven over polling; any polling must be bounded.
- Do not rely on browser throttling to save power. Be cheap by construction, identically across all four browsers.
