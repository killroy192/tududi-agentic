# Task Size (S / M / L / XL) — Specification

> **Story:** As a user I want to set a task's size (S / M / L / XL) from the task list or task details via a dropdown, so that I can quickly estimate effort while planning my work.

## Business Goal

**Problem / pain description**

Users plan their work with priority and due dates, but cannot record how much effort a task takes. While planning they cannot tell quick wins from large pieces of work at a glance, and collaborators in shared projects cannot see each other's estimates.

**Proposed solution**

An optional, relative T-shirt size (S, M, L, XL) for each task. It is visible on task rows and task details, can be changed with a single dropdown selection by anyone allowed to edit the task, and is visible (read-only) to anyone who can view the task. Size carries no time meaning and is independent of priority.

## Current Behavior

### Data

- Tasks have no size, estimate, or effort field.
- Priority is an optional integer 0–2 (low / medium / high), defaulting to 0, independent of status.

### Backend / API

- `GET /api/tasks` lists tasks the user owns, tasks shared with them directly, and tasks in projects shared with them. Subtasks are excluded from top-level lists.
- `GET /api/task/:uid` requires read access. `PATCH /api/task/:uid` requires write access. `POST /api/task` requires write access only on the project it attaches to.
- Access levels are `none`, `ro`, `rw`. The task owner has `rw`. Instance administrators get `admin` on every task — this is a global role, not a share level. A project share takes precedence over a direct task share.
- A missing or deleted task returns 403 (not 404) to non-admin users.
- Task responses do not tell the client whether the current user can edit the task.
- Task responses include every task column, so any new column automatically appears in REST and MCP output.
- Unknown priority strings are silently saved as "low".
- The update endpoint returns 400 for any failure, including database errors.

### Recurring tasks

- A recurring task is a single task that advances to its next date when completed.
- The Upcoming view additionally shows generated future occurrences of recurring tasks. These are not stored as separate tasks and reuse the original task's identifier.

### Frontend

- The following views render the same shared task row: `/tasks`, Upcoming, Today, Project, Area, Tag, custom views, Kanban, Eisenhower, and habits. Inbox and Calendar use their own components.
- On rows, priority is shown only as a coloured left border (the priority icon is hidden); completed tasks replace the border with green. Rows have no inline priority editing.
- Subtasks are shown inside the parent's row by a separate component; clicking a subtask opens the parent task. A subtask's own details page is reachable only via universal search, notifications, People, Life Radar, or a direct URL.
- Task details has a priority dropdown in its header. It is not gated by permission: a read-only user only gets an error toast after the server rejects the change.
- Task state is fragmented: `/tasks`, Kanban, Eisenhower and Project keep their own local copies; Today and Area write into a shared global store; task details reads from that store and fetches the task only if it is not already cached, so it can show a stale copy.
- Kanban moves, Eisenhower moves, undo-completion and several other actions save by sending the whole local task object back to the server.
- There is no cross-tab or real-time sync.
- 25 locale folders exist (English plus 24 others).

### Other channels

- MCP tools, search, sort/filter, CalDAV and the activity timeline handle priority.
- Backup export writes every task column; restore copies only a fixed list of fields.

## Expected Behavior

### Size value

- Every task has a size: S, M, L, XL, or unset. Existing and newly created tasks start unset.
- Size is independent of priority: changing one never changes the other.
- Size has no time meaning; there are no totals or capacity calculations.

### Where the size control appears

- **Shown:** every shared-row view (`/tasks`, Upcoming, Today, Project, Area, Tag, custom views, Kanban, Eisenhower), task details, and a subtask's own details page.
- **Not shown:** habit rows and the habit page, Inbox, Calendar, and subtask lists (inside a parent row or in the parent's details page).
- The control is always visible, at every screen width including mobile. When the size is unset it shows a translated "No size" placeholder.
- The codes S, M, L, XL are the same in every language; the placeholder, menu labels and toasts are translated.

### Editing

- **Users with edit permission** (owner, `rw` share, instance admin) see a dropdown with "No size", S, M, L, XL, with the current value indicated. Choosing a different value saves it. Choosing the current value does nothing (no request, no toast). Choosing "No size" clears the size.
- **Users without edit permission** see the same value as a static, non-interactive label with no dropdown affordance.
- **Generated future occurrences in Upcoming** show the recurring task's size as a read-only label, even for users who can edit.
- Size can be changed on completed and archived tasks.
- Interacting with the control on a row never opens the task, navigates, or starts a drag or reorder.
- **Only the size control changes size.** Kanban and Eisenhower moves, undo-completion, and any other save leave the stored size unchanged, even when their local copy is stale.

### Saving

- Saving is confirmed by the server before the new value is shown (no optimistic update).
- While a save is in progress, that task's control is disabled and shows a loading indicator; the rest of the page stays usable.
- On success, the control shows the new value and a "Size updated" toast appears.
- On failure, the control keeps the previous value, is re-enabled, and an error toast appears (see Error Handling).

### Sync

- After a size change in any view, any other view the user navigates to in the same session (including browser Back) shows the new value without a manual refresh.
- Other tabs, devices and users see the new value on their next load. There is no real-time push.

### API

- Every task returned by the REST API includes:
  - `size`: `"S"`, `"M"`, `"L"`, `"XL"`, or `null` (key always present);
  - a "can edit" flag: `true` / `false` (key always present), following exactly the server's existing write rule, including project-share precedence and instance admins.
- This applies to list responses (including grouped and Today lists), details, create and update responses, and nested subtasks.
- Create and update accept an optional `size`:
  - omitted on update → size unchanged; omitted on create → unset;
  - `null` → clears the size;
  - only the exact uppercase values `S`, `M`, `L`, `XL` are accepted; anything else returns 400 and nothing in the request is saved.
- An update from a user without edit permission is rejected (existing behaviour) and nothing changes.

### Other channels

- A backup followed by a restore preserves each task's size (including unset).
- MCP tool output does not include size.

### User Flow

1. The owner opens Tasks. Every row shows "No size".
2. The owner clicks the size control on a row. The menu opens; the task does not.
3. The owner selects M. The control shows a loading indicator, then M, and a "Size updated" toast appears.
4. The owner opens the task. Task details shows M.
5. The owner changes it to L in details and navigates back. The row shows L.
6. The owner selects "No size". The placeholder returns.
7. A collaborator with read-only access to the shared project sees L as a static label on rows and in details, and cannot open a menu.

### Edge Cases

- **Same value selected:** no request, no toast.
- **Completed / archived tasks:** size is editable.
- **Subtasks:** have their own size, editable only on the subtask's own details page, with the subtask's own edit rights. Not shown in subtask lists; no roll-up to the parent. Known limitation: the subtask details page is rarely reached through normal navigation.
- **Recurring task:** keeps its size each time it advances to its next date. Generated future occurrences in Upcoming show that size read-only. Legacy separate instance rows (from older versions) have their own independent size.
- **Habits:** no size control. The API does not special-case habits.
- **Instance admin:** gets an editable dropdown on every task they can see.
- **Project `ro` share combined with a direct task `rw` share:** the project share wins; the user sees a static label.
- **Concurrent edits:** last write wins; no conflict warning.
- **Stale Kanban / Eisenhower page:** moving a card does not undo a size set elsewhere.
- **Task deleted or access revoked during the session:** the save fails, the row keeps its previous value, and the row disappears or updates on the next list refresh (no automatic refresh).
- **Permission granted or revoked during the session:** the UI reflects it on the next load; the server is always authoritative.
- **Kanban / Eisenhower compact cards:** the control is still shown.
- **Long translated placeholder on mobile:** must not break the row layout.
- **Updates to other fields that omit size:** never change size.

### Error Handling

- **403 or 404 on save** (no access, or the task no longer exists): the previous value stays, the control is re-enabled, and a toast says the user can't change this task's size because they don't have access or it no longer exists.
- **Any other failure** (network error, timeout, 400, 5xx): the previous value stays, the control is re-enabled, and a "Couldn't update size, try again" toast appears.
- **API validation error** (invalid size): 400; nothing in the request is saved.
- **Unauthenticated / expired session:** existing session-expiry behaviour applies.

## Out Of Scope

- Setting size in any creation UI (new task form, quick add, Inbox quick capture).
- Sorting, filtering, searching, or grouping by size.
- Size in subtask lists (inside a parent row or the parent's details page) — follow-up story.
- Size on habits.
- Editing size on generated future occurrences in Upcoming.
- MCP features for size (MCP output must not include size).
- CalDAV, Telegram and AI-assistant handling of size.
- Backup changes beyond preserving size in a backup/restore round trip.
- Activity timeline events for size changes.
- Mapping sizes to time, totals, or capacity planning.
- Propagating size to legacy recurring instances; rolling up subtask sizes to the parent.
- Permission-aware (read-only) display for any task field other than size.
- Real-time or cross-tab sync.
- Keyboard accessibility for the size control (mouse and touch are sufficient).
- Error messages more granular than the two described above.
- Inbox and Calendar views.
- Bulk editing of size.

## Technical Scope

- **Data model:** a new optional size attribute on tasks, introduced via a schema migration; existing tasks start unset.
- **API:**
  - create and update accept and validate size;
  - all task responses return size and a per-task "can edit" flag (including nested subtasks);
  - saves that do not explicitly include size never change it;
  - API documentation updated.
- **Backup:** size included in the backup/restore round trip.
- **MCP:** size excluded from MCP output.
- **Frontend:**
  - a reusable size control with editable and read-only modes, used in the shared task row, task details, and a subtask's own details page;
  - read-only mode for users without edit permission and for generated Upcoming occurrences; hidden for habits;
  - keeping list and details state in sync within the session;
  - the two error messages and the success toast;
  - translation strings in every locale.
- **Tests:** backend unit and integration tests (validation, permissions, defaults, backup round trip, MCP exclusion) and end-to-end tests.

## Non-functional Requirements and Constraints

- Use only the existing stack (Express, Sequelize, SQLite, React, TypeScript, Tailwind, Zustand). No new runtime dependency for the dropdown.
- The migration must be reversible and non-destructive; existing tasks change only by gaining an unset size.
- API changes must be additive and backward compatible; existing clients keep working. An update without `size` never changes the stored size.
- Server-side permission checks are authoritative; the client's "can edit" flag is used for display only.
- The "can edit" flag must follow the same rule as the server-side write check, so UI and server always agree.
- Computing the "can edit" flag for a list must add a fixed number of database queries per request regardless of how many tasks are returned — no per-task permission lookups, and no extra per-task requests from the client.
- Every new string exists in every locale and falls back to English when missing.
- Works in light and dark themes and below 768px, styled consistently with existing controls.
- All existing tests keep passing.

## Acceptance Criteria

| ID | Acceptance Criterion | Verifiable By |
|---|---|---|
| AC-1 | New and existing tasks have no size and show "No size" on rows and in details | Automated Test, UI Check |
| AC-2 | A user with edit permission selects S, M, L or XL from a row dropdown on the Tasks page; the value is saved and still shown after a reload | Automated Test (E2E) |
| AC-3 | A user with edit permission selects S, M, L or XL from the dropdown in task details; the value is saved and still shown after a reload | Automated Test (E2E) |
| AC-4 | Selecting "No size" clears the size; the placeholder is still shown after a reload | Automated Test |
| AC-5 | A size changed in details is shown on the list after navigating back, without a manual refresh, and a size changed on the list is shown in details when the task is opened | Automated Test (E2E) |
| AC-6 | Changing size does not change priority, and changing priority does not change size | API Check |
| AC-7 | A read-only user sees the size on rows and in details as a static label and cannot open a dropdown | Manual Test, UI Check |
| AC-8 | An update including size from a read-only user is rejected and the size is unchanged | Integration Test |
| AC-9 | Invalid size values (e.g. `"XXL"`, `"m"`, `3`, `""`) are rejected with 400 on create and update, and nothing in the request is saved | API Check |
| AC-10 | While a save is in progress the control is disabled with a loading indicator; a "Size updated" toast appears after success | UI Check |
| AC-12 | Clicking the control or an option on a row does not navigate, open the task, or start a drag | UI Check |
| AC-13 | The control appears on rows in Today, Project, Area, Tag, custom views, Kanban and Eisenhower | UI Check |
| AC-14 | The control is visible and tappable at mobile width without breaking the row layout | UI Check |
| AC-15 | Creating a task via the API with a valid size stores it; creating one without size leaves it unset | API Check |
| AC-16 | Every task in list and details responses includes `size` and the "can edit" flag | API Check |
| AC-17 | The placeholder, menu labels and toasts are translated in every supported locale; the codes S, M, L, XL are identical everywhere | Manual Test |
| AC-18 | In Upcoming, rows for real tasks have an editable size control; generated future occurrences of a recurring task show the size read-only | Automated Test (E2E) |
| AC-19 | Habit rows and the habit page show no size control | UI Check |
| AC-20 | A subtask's size can be set on its own details page and is still shown after a reload; subtask lists show no size | Automated Test (E2E) |
| AC-21 | The "can edit" flag is `true` for the owner, an `rw` share and an instance admin, and `false` for an `ro` share and for project `ro` combined with direct task `rw`; it is present on every task in list, details, create and update responses and nested subtasks | Integration Test |
| AC-22 | After a size is set elsewhere, moving the card on a stale Kanban or Eisenhower page, or undoing a completion, leaves the size unchanged | Automated Test (E2E) |
| AC-23 | An update that omits size (e.g. only a new name) leaves the size unchanged | API Check |
| AC-24 | A backup followed by a restore preserves every task's size, including unset | Integration Test |
| AC-25 | MCP tool output for tasks does not include size | Integration Test |
| AC-26 | A 403/404 on save shows the "no access or no longer exists" message; any other failure shows the generic "try again" message; in both cases the previous value stays and the control is re-enabled | Automated Test (E2E with intercepted requests) |
| AC-27 | Completing a recurring task keeps its size when it advances to the next date | Integration Test |

> AC-11 was superseded by AC-26.

## Assumptions

- "Edit permission" means the existing task write access: owner, `rw` share, or instance admin.
- The "can edit" flag is named `can_edit` in the API and is also excluded from MCP output, since it exists only to drive the UI.
- No historical data is migrated or backfilled.
- The app runs as a single self-hosted instance; a short migration during upgrade is acceptable.
- Sizes are relative to each user or team; no shared definition is needed.
- A success toast on every list edit is acceptable even if edits are frequent.
- Kanban and Eisenhower cards have room for the control (not yet verified).
- Legacy recurring instance rows are rare and need no special handling beyond keeping their own size.
- Reaching a subtask's own details page only through search, notifications, People, Life Radar or a direct URL is acceptable for this story.

## Open Review Findings

These came out of the spec review and are not yet resolved. They should be settled before implementation starts.

### Risky assumptions

- **RA-1 (High) — List-to-details sync is not automatic.** Task details shows a cached copy if one exists (for example after visiting Today), so a size changed on `/tasks` may not appear in details. The size change must update the shared state used by details, or details must refresh the task when opened.
- **RA-2 (High) — "Can edit" flag may slow lists.** Each permission check today runs several queries, and lists can return up to 10,000 tasks. The flag must be computed for all tasks at once (see Non-functional Requirements); a measurable budget should be agreed and checked.
- **RA-3 (High) — Kanban dragging conflicts with the control.** Kanban cards are natively draggable inside scrolling columns, so pressing the control can start a drag and the menu can be clipped. Needs verification on mouse and touch.
- **RA-5 (Medium) — Room for the control is unverified.** Desktop rows already reserve space for the status control, mobile and Kanban use different layouts, and "No size" must fit in 25 languages. A design for desktop, mobile and compact cards is needed.

### Weak acceptance criteria

- **AC-9 / AC-15:** the invalid-value list should also cover `" M"`, `true`, `{}`, `["M"]` and the string `"null"`, define the error response body, and confirm that other fields sent in the same request (including a recurring parent update) are not saved.
- **AC-5:** should spell out both navigation paths, including visiting Today first, and repeat from at least one other view (e.g. Project).
- **AC-7 / AC-8:** AC-7 is manual; it should be covered by an E2E test with two users that confirms the label has no button/listbox role and nothing opens on click.
- **AC-10:** "loading indicator" should be defined, and "selecting the current value sends no request" should be automated.
- **AC-12 / AC-13 / AC-14:** need explicit pass conditions — URL unchanged, no drag started, no horizontal scroll at 375px in the longest locale, touch target at least 24×24px.
- **AC-1 / AC-17:** should verify the migration leaves existing rows unset and can be reversed and re-run, that the API returns `size: null` with the key present, and that the new translation keys exist in all 25 locale files (automated check).
