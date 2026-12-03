# Task Size (S / M / L / XL) — Implementation Plan

> Spec: [task-size.spec.md](./task-size.spec.md)

### Confirmed Facts

**Data / model**

- `backend/models/task.js` has no size/effort column. `priority` is a nullable INTEGER defaulting to 0, with `getPriorityValue` silently mapping unknown strings to 0 ("low").
- Migrations use `safeAddColumns` from `backend/utils/migration-utils` with a guarded `removeColumn` in `down` (e.g. `20260630000003-add-color-to-people.js`).
- The test DB is built with `sequelize.sync({ force: true })` (`backend/tests/helpers/setup.js`), so migrations are **not** exercised by the existing test suites; the model definition drives test schema.

**API**

- Routes live in `backend/modules/tasks/routes.js`: `GET /tasks`, `GET /tasks/metrics`, `POST /task`, `GET /task/:uid`, `PATCH /task/:uid`, `GET /task/:uid/subtasks`.
- `POST /task` builds attributes via `buildTaskAttributes` and `PATCH /task/:uid` via `buildUpdateAttributes` (`backend/modules/tasks/core/builders.js`). Both pick an explicit field list, so an unknown body key (e.g. `size`, `can_edit`) is currently ignored.
- In `PATCH /task/:uid`, the `update_parent_recurrence` branch writes the recurring parent **before** any validation runs. Any new validation must run before that branch to satisfy "nothing in the request is saved".
- All task responses go through `serializeTask` / `serializeTasks` (`backend/modules/tasks/core/serializers.js`), which spread every column — so a new column appears automatically. Nested subtasks are serialized inline from `Subtasks`.
- Other `serializeTasks` callers that reach REST clients: grouped Upcoming (`operations/list.js` → `serializeGroupedTasks`), Today dashboard lists (`operations/list.js` → `addDashboardLists`), `/tasks/metrics` (`queries/metrics-computation.js`), subtasks endpoint (`operations/subtasks.js` → `getSubtasks`), and search (`backend/modules/search/service.js`).
- MCP task tools (`backend/modules/mcp/tools/taskTools.js`) call the same `serializeTask` / `serializeTasks`, so a new column leaks into MCP output unless removed.
- Swagger docs for tasks live in `backend/docs/swagger/tasks.js`.

**Permissions**

- `requireTaskReadAccess` / `requireTaskWriteAccess` (`backend/modules/tasks/middleware/access.js`) wrap `hasAccess` (`backend/middleware/authorize.js`), which calls `permissionsService.getAccess(userId, 'task', uid)`.
- `getAccess` (`backend/services/permissionsService.js`) rule for tasks: admin check → task owner = `rw` → if task has a project: project access (owner = `rw`, else project `Permission` row) wins when not `none` → otherwise direct task `Permission` row → else `none`. This is several sequential queries per task.
- `getAccess` calls `isAdmin(userId)` with the **numeric** id, while `rolesService.isAdmin` looks users up by `uid`; in practice the admin branch never matches inside `getAccess`. **Decision (user-confirmed): `can_edit` mirrors the server's actual write rule as-is; the admin bug is tracked separately.**
- Generated Upcoming occurrences (`expandRecurringTasks` in `routes.js`) are copies of the parent with `is_virtual_occurrence: true` and the parent's `id`.

**Backup / MCP**

- `exportUserData` (`backend/services/backupService.js`) writes `task.toJSON()` (all columns). Restore (`Task.create` ~line 409) copies a fixed field list — `size` must be added there.

**Frontend**

- `Task` type: `frontend/entities/Task.ts` (no `size`, `can_edit`, or `is_virtual_occurrence`).
- Shared row: `frontend/components/Task/TaskItem.tsx` (priority border via `getPriorityBorderClassName`, local `SubtasksDisplay`, undo-completion) + `frontend/components/Task/TaskHeader.tsx` (row click → `onTaskClick`; desktop `TaskStatusControl` absolutely positioned right; mobile status under title).
- Row consumers: `TaskList.tsx`, `GroupedTaskList.tsx` (Upcoming, `isUpcomingView`), `Tasks.tsx`, `TasksToday.tsx`, `ProjectTasksSection.tsx`, `AreaDetails.tsx`, `TagDetails.tsx`, `ViewDetail.tsx`, `Kanban/KanbanBoard.tsx`, `Eisenhower/EisenhowerMatrix.tsx` (both wrap `TaskItem` in a natively `draggable` element).
- Habits: `task.habit_mode`. Habit list/details use `Habits/Habits.tsx`, `HabitCard.tsx`, `HabitDetails.tsx`, and Today renders habits in a custom section — none use `TaskItem` — but a habit task can still appear in shared-row lists.
- Task details: `frontend/components/Task/TaskDetails.tsx` reads `tasksStore.tasks.find(uid)` and fetches only if absent (stale-cache risk, RA-1). Header priority menu is inline in `TaskDetails/TaskDetailsHeader.tsx`; save path is `updateTask(uid, { priority })` → `fetchTaskByUid` → `tasksStore.updateTaskInStore` + toast.
- Subtask lists: `TaskItem.tsx` `SubtasksDisplay`; details `TaskDetails/TaskSubtasksCard.tsx` → `TaskForm/TaskSubtasksSection.tsx`.
- Dropdown precedent without extra deps: `frontend/components/Shared/PriorityDropdown.tsx` (button + `createPortal` fixed menu, click-outside on `mousedown`).
- Service: `frontend/utils/tasksService.ts` `updateTask(uid, Partial<Task>)` sends the payload as-is. `handleAuthResponse` (`frontend/utils/authUtils.ts`) throws a plain `Error` without the HTTP status.
- Whole-object saves (stale-overwrite risk): `Tasks.tsx` `handleTaskUpdate`, `ProjectDetails.tsx`, `useProjectMetrics.ts`, `TagDetails.tsx`, `ViewDetail.tsx`, `KanbanBoard.tsx` (`handleTaskUpdate`, `moveTaskToCol`), `EisenhowerMatrix.tsx` (`handleTaskUpdate`, `moveTaskToQuadrant`), `TasksToday.tsx`, `TaskItem.tsx` undo-completion, `TaskStatusControl.tsx` `handleStatusSelection`.
- Store: `frontend/store/useStore.ts` `tasksStore` (`setTasks`, `updateTaskInStore`). Local list state in `Tasks.tsx`, Kanban, Eisenhower, `ProjectDetails.tsx`, `TagDetails.tsx`, `ViewDetail.tsx`, `AreaDetails.tsx`.
- Toasts: `useToast()` from `frontend/components/Shared/ToastContext.tsx`. i18n: `useTranslation` + `t('key', 'default')`; 25 locale files at `public/locales/<lang>/translation.json`.
- Tests: frontend co-located `__tests__/`; backend `backend/tests/unit/**`, `backend/tests/integration/**` (incl. `permissions-tasks.test.js`, `task-edit-shared-project.test.js`, `mcp/mcp-tools.test.js`, `unit/services/permissionsService.test.js`); E2E `e2e/tests/*.spec.ts` with single-user `login()` in `e2e/helpers/testHelpers.ts`.

### Assumptions

- **A1 — Storage:** `size` is a nullable short string column on `tasks` (values `S`/`M`/`L`/`XL`, default `null`), with a model-level allow-list validator as defence in depth. No DB-level enum/CHECK (SQLite + existing conventions).
- **A2 — Validation location:** request-level validation in a dedicated task validation helper (alongside `utils/validation.js`), invoked at the very top of `POST /task` and `PATCH /task/:uid` (before the recurring-parent branch, attachments, tags, subtasks). Error body follows the existing shape: `{ error: "<message>" }` with status 400; message names the allowed values.
- **A3 — Accepted values:** key absent → no change (update) / `null` (create); JSON `null` → clear; exactly `"S" | "M" | "L" | "XL"` → set. Everything else (`"XXL"`, `"m"`, `" M"`, `""`, `"null"`, numbers, booleans, objects, arrays) → 400.
- **A4 — `can_edit` rule:** computed by a new batch function in `permissionsService` that reproduces `getAccess` for tasks exactly (including the current admin-check behaviour, project-share precedence, and project-owner inheritance). `can_edit = access ∈ {rw, admin}`. Both functions share the same rule helper so they cannot drift.
- **A5 — Query budget:** the batch function uses a fixed number of queries per request (admin check, projects by id, project permissions for the user, task permissions for the user — ≈4) regardless of task count, including nested subtasks and dashboard lists. Results may be cached per request.
- **A6 — Serializer contract:** `serializeTask(s)` gains an optional access map; REST routes always pass one, so `can_edit` is always present (`false` when a task is missing from the map). Virtual occurrences inherit their parent's `can_edit`; the frontend forces read-only via `is_virtual_occurrence`.
- **A7 — MCP exclusion:** MCP task tools strip `size` and `can_edit` from serialized output (single helper applied to all task tool responses, including subtasks).
- **A8 — Stale-save protection is client-side:** the generic frontend `updateTask` always drops `size` and `can_edit` from its payload; a dedicated `updateTaskSize(uid, size)` sends only `{ size }`. The server keeps standard semantics (explicit `size` in body is honoured). This satisfies "only the size control changes size" for the app while third-party API clients keep full control.
- **A9 — Error status surfacing:** the size save path needs the HTTP status to choose the 403/404 vs generic toast; a small typed error (status-bearing) is introduced for this service call rather than changing `handleAuthResponse` globally.
- **A10 — Sync strategy (RA-1):** after a successful size save, the server response is written to `tasksStore` (`updateTaskInStore`) **and** propagated to the owning list's local state via the existing `onTaskUpdate`-style callback. Task details always revalidates the task from the server on mount even when a cached copy exists (show cache, then replace), closing the stale-details path.
- **A11 — Kanban / drag (RA-3):** the control stops `click`, `mousedown`, `pointerdown`, `touchstart` and `dragstart` propagation and its trigger is marked non-draggable; the menu renders in a portal (like `PriorityDropdown`) so scrolling columns cannot clip it.
- **A12 — Layout (RA-5):** compact pill styled like existing controls; placeholder truncates with ellipsis and a minimum 24×24px touch target. Desktop: placed in the row's right-hand control cluster next to the status control (and visible in Upcoming/Kanban where the status control is hidden). Mobile: placed in the secondary line under the title next to status.
- **A13 — Visibility rules:** control hidden when `task.habit_mode` is true and in `SubtasksDisplay` / `TaskSubtasksSection`. A subtask's own details page renders it because it is the same `TaskDetails` component.
- **A14 — Recurrence:** completing a recurring task updates the same row, so `size` is preserved without extra work; this is verified by a test, not new logic.
- **A15 — i18n:** new keys under a `task.size.*` namespace (placeholder, option labels, aria labels, success/two error toasts). English copy is authored; other 24 locales receive the English text as initial values (fallback remains English). Bulk translation is a follow-up under the i18n approval gate.
- **A16 — Plan file location:** placed next to the spec in `docs/task-size/` (repo convention for this feature) rather than `docs/task-size.plan.md`.

### Files / Modules Involved

**Backend — modify**

- `backend/migrations/<timestamp>-add-size-to-tasks.js` (new)
- `backend/models/task.js` — `size` attribute + allowed-values constant
- `backend/modules/tasks/utils/validation.js` (or a sibling) — size validation helper
- `backend/modules/tasks/core/builders.js` — include `size` in create/update attributes only when present
- `backend/modules/tasks/routes.js` — early validation in POST/PATCH; compute and pass access map in list, details, create, update
- `backend/modules/tasks/core/serializers.js` — emit `can_edit` for task and nested subtasks from an access map
- `backend/modules/tasks/operations/list.js`, `operations/subtasks.js`, `queries/metrics-computation.js` — pass access map
- `backend/modules/search/service.js` — pass access map (REST task output)
- `backend/services/permissionsService.js` — batch task access function sharing the `getAccess` task rule
- `backend/modules/mcp/tools/taskTools.js` — strip `size` / `can_edit`
- `backend/services/backupService.js` — restore `size`
- `backend/docs/swagger/tasks.js` — document `size` and `can_edit`

**Backend — tests (new/extended)**

- `backend/tests/unit/modules/tasks/` — size validation, builders
- `backend/tests/unit/services/permissionsService.test.js` — batch vs single-task parity matrix, query count
- `backend/tests/unit/migrations/` — add-size migration up/down/up
- `backend/tests/integration/tasks-size.test.js` (new) — CRUD, validation, omission, priority independence, recurring advance
- `backend/tests/integration/permissions-tasks.test.js` / `task-edit-shared-project.test.js` — `can_edit` matrix, `ro` update rejected
- `backend/tests/integration/mcp/mcp-tools.test.js` — no `size` / `can_edit`
- `backend/tests/integration/backup-size.test.js` (new) — round trip

**Frontend — modify / add**

- `frontend/entities/Task.ts` — `size`, `can_edit`, `is_virtual_occurrence`, `TaskSize` type
- `frontend/utils/tasksService.ts` — strip derived fields in `updateTask`; new `updateTaskSize`; typed status-bearing error
- `frontend/components/Shared/TaskSizeControl.tsx` (new) — editable/read-only control, portal menu, loading state
- `frontend/hooks/useTaskSizeUpdate.ts` (new) — save flow: same-value guard, pending state, toasts, store + callback propagation
- `frontend/components/Task/TaskHeader.tsx` — desktop/mobile placement, habit gating
- `frontend/components/Task/TaskItem.tsx` — wire update callback; ensure `SubtasksDisplay` excludes the control
- `frontend/components/Task/TaskDetails/TaskDetailsHeader.tsx`, `frontend/components/Task/TaskDetails.tsx` — details control; revalidate on mount
- `frontend/components/Kanban/KanbanBoard.tsx`, `frontend/components/Eisenhower/EisenhowerMatrix.tsx` — confirm drag isolation / compact layout
- Row consumers that own local state (`Tasks.tsx`, `ProjectDetails.tsx`, `TagDetails.tsx`, `ViewDetail.tsx`, `AreaDetails.tsx`, `TasksToday.tsx`, Kanban, Eisenhower) — receive size updates via existing update callback without issuing a second PATCH
- `public/locales/*/translation.json` (25 files)

**Frontend — tests**

- `frontend/components/Shared/__tests__/TaskSizeControl.test.tsx`
- `frontend/hooks/__tests__/useTaskSizeUpdate.test.ts`
- `frontend/utils/__tests__/tasksService.size.test.ts` (or sibling)
- `frontend/components/Task/__tests__/TaskHeader.size.test.tsx`
- A locale-completeness test (script or Jest) asserting the new keys exist in all 25 locale files
- `e2e/tests/task-size.spec.ts` (new) + a second-user helper in `e2e/helpers/`

### Implementation Plan

Each pair is "test first → implement". Every step leaves the app working.

**Phase 1 — Data model**

1. **Test:** migration test applies the new migration on an empty schema with existing task rows: column added, existing rows `null`; `down` removes it; `up` again succeeds (idempotent via `safeAddColumns`).
2. **Implement:** migration adding nullable `size` to `tasks`; model attribute `size` (nullable, default `null`, allow-list validator) and an exported allowed-values constant for reuse.

**Phase 2 — Write path (create / update / validation)**

3. **Test (unit):** size validation helper — accepts absent, `null`, and the four codes; rejects every invalid sample from A3 with a consistent error message.
4. **Implement:** validation helper.
5. **Test (integration):** `POST /task` with valid size stores it; without size → `null`; with invalid size → 400 and no task row created. `PATCH` with valid size updates; `null` clears; omitted size leaves it unchanged (name-only update); invalid size → 400 and **no field** changes — including `name` in the same body and a recurring parent when `update_parent_recurrence` is set. Size and priority changes are mutually independent.
6. **Implement:** call validation at the very top of both handlers (before any write, including the recurring-parent branch); builders include `size` only when the key is present in the body (`buildTaskAttributes` defaults to `null` on create).
7. **Test (integration):** read-only user (`ro` direct share; project `ro` + direct task `rw`) PATCHing size gets 403 and size is unchanged. Completing a recurring task that has a size advances to its next date with size intact.
8. **Implement:** no new logic expected (existing middleware and recurrence path); fix only if tests reveal gaps.

**Phase 3 — Read path (`size` + `can_edit`)**

9. **Test (unit):** batch task access function returns the same level as `getAccess` for every case in the matrix — owner, project owner, project `rw`, project `ro`, direct `rw`, direct `ro`, project `ro` + direct `rw`, no access, admin user (current behaviour), subtasks. Assert a constant query count for 1 vs N tasks.
10. **Implement:** extract the task-access rule from `getAccess` into a shared helper; add the batch function (fixed queries, request-scoped cache optional).
11. **Test (integration):** every task in `GET /tasks` (plain, `type=today` with `include_lists=true`, `type=upcoming&groupBy=day` grouped, paginated), `GET /tasks/metrics` lists, `GET /task/:uid`, `POST /task`, `PATCH /task/:uid`, `GET /task/:uid/subtasks`, search results, and nested `subtasks[]` contains `size` (key present, `null` when unset) and boolean `can_edit` matching the matrix. Virtual occurrences carry the parent's `size`. `X-Query-Count` for a list does not grow with the number of tasks.
12. **Implement:** serializer accepts an access map and emits `can_edit` for the task and its nested subtasks; each REST entry point computes the map once from all tasks (and subtasks) in the response and passes it through list, grouping, dashboard, metrics, subtasks, and search paths.

**Phase 4 — Other channels and docs**

13. **Test (integration):** MCP `list_tasks`, `get_task`, `create_task`, `update_task`, and subtask tools return no `size` or `can_edit` keys.
14. **Implement:** MCP response sanitiser applied to all task tool outputs.
15. **Test (integration):** export → restore into a fresh user preserves each task's `size` (`S`, `XL`, `null`).
16. **Implement:** add `size` to the restore field list.
17. **Docs:** swagger task schema and create/update request bodies describe `size` (enum + nullable, omission semantics, 400 on invalid) and read-only `can_edit`.

**Phase 5 — Frontend data layer**

18. **Test (unit):** `updateTask` never sends `size` or `can_edit` even when present on the input object; `updateTaskSize` sends exactly `{ size }`; a 403/404 response produces an error carrying that status; network failure produces a status-less error.
19. **Implement:** `Task` type fields; payload sanitising in `updateTask`; `updateTaskSize`; typed status-bearing error.
20. **Test (unit):** `useTaskSizeUpdate` — same value → no request, no toast; pending flag true while in flight; success → store updated with server response, callback invoked, success toast; 403/404 → "no access or no longer exists" toast, value unchanged; other failures → generic toast, value unchanged; pending cleared in all cases.
21. **Implement:** the hook (no optimistic update; value shown is always from the server response).

**Phase 6 — Size control component**

22. **Test (component):** editable mode renders a button + menu with "No size", S, M, L, XL and marks the current value; read-only mode renders a static label without button/listbox roles and nothing opens on click; loading mode disabled with spinner; placeholder translated; clicks on trigger/options do not propagate to a parent `onClick` and do not trigger `dragstart` on a draggable ancestor.
23. **Implement:** `TaskSizeControl` following the `PriorityDropdown` portal/click-outside pattern, with propagation guards (A11), truncation and 24×24px minimum target (A12), light/dark styles.

**Phase 7 — Integrate into shared row**

24. **Test (component):** `TaskHeader` shows the control on desktop and mobile layouts; read-only when `can_edit` is false or `is_virtual_occurrence` is true; hidden when `habit_mode` is true; `SubtasksDisplay` renders no control.
25. **Implement:** place the control in `TaskHeader` (desktop right cluster and mobile secondary line), wire `TaskItem` to the hook and to the existing parent update callback so list-local state receives the server task without a second PATCH.
26. **Verify:** each row consumer (`Tasks`, Today, Upcoming, Project, Area, Tag, custom view, Kanban, Eisenhower) reflects a size change in its local list; Kanban/Eisenhower compact cards fit the control and dragging from the control does not start a card drag.

**Phase 8 — Task details**

27. **Test (component/E2E-ready):** details header shows the control (editable/read-only per `can_edit`), including for a subtask opened via direct URL; details revalidates from the server on mount when a cached copy exists.
28. **Implement:** add control to `TaskDetailsHeader`; save via the same hook; revalidate-on-mount in `TaskDetails` (A10).

**Phase 9 — i18n**

29. **Test:** locale-completeness check fails until every `task.size.*` key exists in all 25 locale files.
30. **Implement:** English strings + initial values in the other 24 locales (A15).

**Phase 10 — End-to-end**

31. **E2E (Playwright, `e2e/tests/task-size.spec.ts`):**
    - Row set on `/tasks` → reload persists (AC-2); details set → reload persists (AC-3); "No size" clears (AC-4).
    - Sync paths: list → details; details → Back → list; visit Today first, then `/tasks` → details; repeat from Project (AC-5).
    - Two users (second-user helper): `ro` collaborator sees static label with no button/listbox role (AC-7).
    - Upcoming: real task editable, generated occurrence read-only (AC-18). Subtask details page editable and persists; subtask lists show nothing (AC-20).
    - Stale Kanban/Eisenhower move and undo-completion keep the size set elsewhere (AC-22).
    - Intercepted 403/404 and 500/network responses show the right toast and keep the old value (AC-26); selecting the same value sends no request (AC-10).
    - Mobile viewport (375px, longest locale): control visible, ≥24×24px, no horizontal scroll (AC-14); row click on the control keeps URL unchanged (AC-12).
32. **Regression:** run backend Jest, frontend Jest, lint, and the existing Playwright suite.

### Risks

- **R1 — Admin rule mismatch (High, decided):** `getAccess` effectively ignores instance admins due to the numeric-id/uid mismatch. `can_edit` mirrors this, so admins see edit controls only where the server truly permits. AC-21's admin row must be interpreted as "matches the server". Recommend a separate, approval-gated issue to fix `isAdmin` usage; once fixed, `can_edit` follows automatically because it shares the rule helper.
- **R2 — Rule drift (Medium):** any future change to `getAccess` must also apply to the batch path. Mitigated by a shared helper and a parity test matrix.
- **R3 — List performance (Medium, RA-2):** lists can return up to 10,000 tasks; the batch function must stay at a fixed query count and avoid O(N²) in-memory lookups. The serializer already does per-task queries (move counts are batched, but recurring-parent uid lookups are per task) — out of scope but noted for perf measurements. Budget: no more than ~4 additional queries per list request, verified via `X-Query-Count`.
- **R4 — Stale overwrite via third-party clients:** server honours an explicit `size` in any PATCH; only the app strips it. External clients that echo full objects can still overwrite size (consistent with every other field).
- **R5 — Store/local-state fragmentation (High, RA-1):** many views keep local copies; missing a consumer means a stale row after navigation. Mitigated by revalidate-on-mount in details and E2E coverage of the listed paths.
- **R6 — Drag and clipping (High, RA-3):** native `draggable` wrappers in Kanban/Eisenhower can hijack pointer events; mobile touch may differ from mouse. Requires manual check on touch devices in addition to E2E.
- **R7 — Layout (Medium, RA-5):** desktop rows reserve space for an absolutely positioned status control; adding a second control may collide with long titles. Needs a visual check in light/dark, desktop/mobile, and the longest locale.
- **R8 — Migration not covered by sync-based tests:** dedicated migration test required; production upgrade runs the migration at startup.
- **R9 — Validation ordering:** forgetting to validate before the `update_parent_recurrence` branch would partially save; covered by an explicit integration test.
- **R10 — i18n gate:** filling 24 locales with English placeholders is acceptable for fallback but real translations require the i18n approval gate.

### Out Of Scope

- Setting size in any creation UI (new task form, quick add, Inbox quick capture).
- Sorting, filtering, searching, or grouping by size.
- Size in subtask lists (parent row or parent details) and subtask roll-ups.
- Size on habits (rows, habit page, Today habit section).
- Editing size on generated Upcoming occurrences; propagating size to legacy recurring instances.
- MCP features for size (MCP output excludes `size` and `can_edit`).
- CalDAV, Telegram, AI assistant handling of size; activity timeline events for size.
- Backup changes beyond the `size` round trip.
- Mapping sizes to time, totals, or capacity.
- Permission-aware display for any field other than size.
- Real-time / cross-tab sync; bulk editing; keyboard accessibility for the control.
- Error messages beyond the two specified.
- Inbox and Calendar views.
- Fixing the `isAdmin` numeric-id/uid mismatch in `getAccess` (separate approval-gated issue).
- Professional translations for non-English locales.

### Verification

| ID | Acceptance Criterion | Verifiable By |
|---|---|---|
| AC-1 | New and existing tasks have no size and show "No size" on rows and in details | Automated Test (migration test: existing rows `null`, down/up re-run), API Check (`size: null` key present), UI Check |
| AC-2 | Edit-permitted user sets S/M/L/XL from a row on Tasks; persists after reload | Automated Test (E2E) |
| AC-3 | Edit-permitted user sets S/M/L/XL in task details; persists after reload | Automated Test (E2E) |
| AC-4 | "No size" clears the size; placeholder persists after reload | Integration Test (PATCH `size: null`), Automated Test (E2E) |
| AC-5 | Size changed in details shows on list after Back; size changed on list shows in details (incl. visiting Today first, and from Project) | Automated Test (E2E) |
| AC-6 | Changing size does not change priority and vice versa | API Check (integration test) |
| AC-7 | Read-only user sees a static label on rows and details; no dropdown | Automated Test (component test + two-user E2E: no button/listbox role, nothing opens), UI Check |
| AC-8 | Read-only user's size update is rejected; size unchanged | Integration Test |
| AC-9 | Invalid sizes (`"XXL"`, `"m"`, `" M"`, `""`, `"null"`, `3`, `true`, `{}`, `["M"]`) → 400 on create and update; nothing saved, incl. other fields and recurring parent | Automated Test (unit validation), Integration Test, API Check |
| AC-10 | Control disabled with loading indicator during save; "Size updated" toast on success; same value sends no request | Automated Test (hook + component tests, E2E request assertion), UI Check |
| AC-12 | Clicking control/option on a row does not navigate, open the task, or start a drag | Automated Test (component propagation test, E2E URL unchanged), UI Check |
| AC-13 | Control appears on rows in Today, Project, Area, Tag, custom views, Kanban, Eisenhower | UI Check, Automated Test (component test on `TaskHeader`) |
| AC-14 | Visible and tappable at mobile width without breaking layout | Automated Test (E2E at 375px: ≥24×24px, no horizontal scroll, longest locale), UI Check |
| AC-15 | Create via API with valid size stores it; without size leaves it unset | API Check (integration test) |
| AC-16 | Every task in list and details responses includes `size` and `can_edit` | Integration Test, API Check |
| AC-17 | Placeholder, menu labels, toasts exist in every locale; codes identical everywhere | Automated Test (locale-completeness check), Manual Test |
| AC-18 | Upcoming: real tasks editable; generated occurrences read-only | Automated Test (component test + E2E) |
| AC-19 | Habit rows and habit page show no size control | Automated Test (component test: `habit_mode` hides control), UI Check |
| AC-20 | Subtask size set on its own details page persists; subtask lists show no size | Automated Test (E2E + component test on `SubtasksDisplay`) |
| AC-21 | `can_edit` true for owner and `rw` share, false for `ro` and project `ro` + direct `rw`; admin value matches the server's actual write rule; present on all responses and nested subtasks | Integration Test, Automated Test (unit parity matrix vs `getAccess`) |
| AC-22 | Stale Kanban/Eisenhower move or undo-completion leaves size unchanged | Automated Test (E2E), Automated Test (unit: `updateTask` strips `size`) |
| AC-23 | Update omitting size leaves it unchanged | API Check (integration test) |
| AC-24 | Backup + restore preserves every task's size, incl. unset | Integration Test |
| AC-25 | MCP tool output for tasks excludes size | Integration Test (also asserts `can_edit` absent) |
| AC-26 | 403/404 → "no access or no longer exists" toast; other failures → generic toast; previous value kept, control re-enabled | Automated Test (hook unit tests + E2E with intercepted requests) |
| AC-27 | Completing a recurring task keeps its size when it advances | Integration Test |

Non-functional checks: list query count constant across task counts (Integration Test via `X-Query-Count`); light/dark and <768px styling (UI Check); full existing Jest + Playwright suites green (Automated Test).
