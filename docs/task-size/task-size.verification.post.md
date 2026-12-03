# Verification (Post): Task Size (S / M / L / XL)

- Phase: Post (feature branch `feature/KAN-15-task-size`; no commits ahead of `main`, all changes uncommitted)
- Spec: `docs/task-size/task-size.spec.md`
- Plan: `docs/task-size/task-size.plan.md`
- Diff: `main...HEAD` (empty) + uncommitted changes — 56 modified files, 17 new files
- Pre-implementation report: `docs/task-size/task-size.verification.pre.md`
- Verdict: **Not ready**

## Summary

| Gate | Score | Verdict |
|------|-------|---------|
| Specification compliance | 1/2 | Backend contract fully met and tested; spec still conflicts with the implemented admin and i18n behaviour, and several UI ACs have no run evidence |
| Plan adherence | 1/2 | Core plan followed; some planned tests and E2E scenarios are missing, and the list-state wiring deviates from step 25 without being documented |
| Scope control | 1/2 | Diff is tightly scoped; the authorization refactor and 24-locale English seed touch approval gates without recorded sign-off |
| Test quality | 1/2 | Strong backend tests (permission parity, query count, nothing-saved-on-400); frontend placement, details revalidation and several E2E paths are untested |
| Risk | 1/2 | Main pre-phase risks closed; stale row display after remount and unverified drag/layout remain |
| Maintainability | 1/2 | Clean, convention-following code; one unused hook option and three files fail Prettier |
| Evidence | 1/2 | Jest, lint and typecheck results are green; E2E was not run and there are no UI-check artifacts |

## Commands

| Command | Purpose | Result |
|---------|---------|--------|
| `npm run backend:test` | Backend Jest (unit + integration) | **Pass** — 110/110 suites, 1665/1665 tests (247.9 s). New/changed suites pass: `tasks-size`, `backup-size`, `mcp-tools`, `permissionsService`, `size-validation`, `add-size-to-tasks` migration |
| `npm run frontend:test` | Frontend Jest | **Pass** — 8/8 suites, 111/111 tests. Note: "A worker process has failed to exit gracefully" (open handle, likely `TaskItem.size.test.tsx`) |
| `npm run lint` | Frontend + backend ESLint | **Pass** (exit 0) |
| `npx tsc --noEmit` | TypeScript typecheck | **Pass** (exit 0) |
| `npm run format` | Prettier check | **Fail** (exit 1) — 91 files repo-wide. Among changed files, only 3 are newly unformatted: `frontend/utils/tasksService.ts` (was clean on `HEAD`), `frontend/components/Task/__tests__/TaskItem.size.test.tsx`, `frontend/hooks/__tests__/useTaskSizeUpdate.test.ts` (new). The other 11 changed files were already unformatted on `HEAD`. `backend:format` did not run because `frontend:format` failed first |
| `npm run test:ui` | Playwright incl. `e2e/tests/task-size.spec.ts` | **Not run** — `e2e/bin/run-e2e.sh` deletes and recreates `backend/db/test.sqlite3`, which is outside this check's read-only rule |
| `X-Query-Count` 1 vs N tasks | Constant query budget for `can_edit` | **Pass** (via `tasks-size.test.js` "does not grow the list query count", 2 vs 22 tasks on `GET /api/tasks`; `permissionsService.test.js` asserts ≤ 4 queries) |

## Gates

### Specification compliance — 1/2

- Checked with: spec Expected Behavior, Edge Cases, Error Handling and AC table; the diff; `backend/tests/integration/tasks-size.test.js`; `e2e/tests/task-size.spec.ts`; frontend tests; command results above.
- Reasoning:
  - Backend contract is complete and tested. Create/update accept `size`, omission leaves it unchanged, `null` clears it, and all invalid samples (including `" M"`, `"null"`, `true`, `{}`, `["M"]`) return 400 with nothing saved, including other fields and the recurring parent (`routes.js:430`, `routes.js:602` runs before the `update_parent_recurrence` branch at `routes.js:618`). `size` and `can_edit` are present in list, Today dashboard lists, grouped Upcoming, metrics, details, create, update, subtasks endpoint, search, project details, and nested subtasks. MCP strips both fields; backup restores `size`.
  - **AC-21 (admin) conflicts with the spec as written.** The spec says instance admins get `can_edit: true` and an editable dropdown. The implementation mirrors the server's actual rule, and `tasks-size.test.js` ("denies an instance admin without a share…") asserts admins get 403. This matches plan decision R1 but the spec was not updated.
  - **AC-17 conflicts with the spec as written.** The spec requires strings to be *translated* in every locale; the 24 non-English locales contain the English text (e.g. `public/locales/de/translation.json` `task.size.none = "No size"`). The locale test only checks the keys exist.
  - Spec still contains the "Open Review Findings" section stating findings are unresolved.
  - UI ACs rely on E2E specs that were not run in this verification (AC-2, 3, 5, 7, 18, 20, 26), and some have no test at all (see AC table: AC-13, AC-14 longest locale, AC-19 habit page, AC-22 Kanban/Eisenhower).
- Actions to reach 2:
  - Bring the spec in line with the decided behaviour for admins (AC-21, Edge Cases, Current Behavior) and i18n (AC-17), or obtain approval for real translations; resolve or remove the Open Review Findings section.
  - Run the Playwright suite and attach the result.
  - Provide evidence for AC-13, AC-14 (longest locale), AC-19 (habit page) and AC-22 (Kanban/Eisenhower stale move).

### Plan adherence — 1/2

- Checked with: plan Implementation Plan steps 1–32 and Files/Modules list vs the diff and new test files.
- Reasoning:
  - Followed: migration + model with allow-list (steps 1–2), validation helper before any write (3–6), permission parity and batch access map (9–10), serializer access map across all REST paths (11–12), project details endpoint added (pre-report action), MCP sanitiser (13–14), backup restore (15–16), swagger in both `backend/docs/swagger/tasks.js` and `backend/config/swagger.js` (17), service payload stripping and `updateTaskSize` with status-bearing `TaskRequestError` (18–19), hook (20–21), portal control with drag/click guards (22–23), row and details integration with revalidate-on-mount (25, 28), locale keys and completeness test (29–30).
  - Deviations:
    - Step 24 planned `TaskHeader.size.test.tsx`; instead `TaskItem.size.test.tsx` mocks `TaskHeader` entirely, so desktop/mobile placement and the absence of the control in `SubtasksDisplay` are not component-tested.
    - Step 25 planned wiring the size save into the parent list's update callback. The hook exposes `onSizeUpdated`, but neither `TaskItem` nor `TaskDetailsHeader` passes it; rows rely on the hook's own confirmed state plus the global store. This avoids the redundant PATCH the pre-report warned about, but the change is not recorded in the plan.
    - Step 26 (per-view verification) and step 27 (revalidate-on-mount test) have no corresponding tests or recorded checks.
    - Step 31 E2E omits: Today-first and Project sync paths (AC-5), Kanban/Eisenhower stale move and undo-completion (AC-22), 404 and network-failure interceptions (AC-26), longest locale at 375px (AC-14), and drag isolation on Kanban (AC-12).
    - Step 32: E2E not run here.
- Actions to reach 2:
  - Record the step 25 decision (no list-callback wiring) and the step 24 test substitution in the plan, or implement them as planned.
  - Add the missing E2E scenarios from step 31 and tests for steps 26–27.

### Scope control — 1/2

- Checked with: `git status`, the diff, spec Out Of Scope, plan Out Of Scope, `AGENTS.md` Approval gates.
- Reasoning:
  - Every changed file maps to a plan step or a pre-report action (projects module, raw `fetch` PATCH sites). No drive-by refactors, no dependency changes, no creation-UI, sorting/filtering, CalDAV or Telegram work. `e2e/helpers/testHelpers.ts` only gains an optional `credentials` argument needed for the two-user test.
  - `backend/services/permissionsService.js` changes the task branch of `getAccess` to run through the new shared `resolveTaskAccessLevels` helper. This is planned (step 10) and covered by a parity test, but it is an authorization code change under `AGENTS.md` gate 2 with no recorded security sign-off.
  - All 25 locale files are edited with English copy (gate 6). The plan flags this (A15, R10); no approval of the English keys is recorded.
- Actions to reach 2:
  - Record reviewer/security approval for the `getAccess` refactor.
  - Record approval of the English `task.size.*` keys and the English-seed strategy for other locales.

### Test quality — 1/2

- Checked with: `backend/tests/integration/tasks-size.test.js`, `backup-size.test.js`, `mcp/mcp-tools.test.js`, `unit/services/permissionsService.test.js`, `unit/modules/tasks/size-validation.test.js`, `unit/migrations/add-size-to-tasks.test.js`; frontend `TaskSizeControl.test.tsx`, `useTaskSizeUpdate.test.ts`, `tasksService.size.test.ts`, `TaskItem.size.test.tsx`, `taskSize.locales.test.ts`; `e2e/tests/task-size.spec.ts`.
- Reasoning:
  - Backend tests would fail on incorrect implementations: invalid values assert that `name` and `priority` in the same request are not saved; the recurring parent is checked; the permission matrix compares the batch function to `getAccess` for every case including subtasks and admin; query count is asserted constant; the migration runs up → down → up → up on an in-memory DB with existing rows; MCP checks every task tool including nested subtasks; backup covers `S`, `XL`, unset and a tampered value.
  - Frontend hook tests cover same-value no-op, pending state, server-confirmed value, 403/404 vs generic vs network errors, and stale props. Control tests cover click and drag propagation.
  - Gaps:
    - No test proves the six raw `fetch` PATCH sites (`Tasks.tsx`, `KanbanBoard.tsx`, `EisenhowerMatrix.tsx`, `ProjectDetails.tsx`, `TagDetails.tsx`, `ViewDetail.tsx`) use `toTaskUpdatePayload`; removing it from any of them would not fail a test. The E2E stale test only exercises completion through `updateTask`.
    - Revalidate-on-mount in `TaskDetails.tsx` is untested, and the E2E sync test cannot catch it because it navigates with `page.goto` (full reload, empty store).
    - `TaskHeader` placement (desktop `-desktop`, mobile `-mobile`) and `SubtasksDisplay` exclusion are not component-tested.
    - The E2E subtask-list assertion (`getByText(/^S$/)` count 0) and the Upcoming locator (`page.locator('div').filter(...)`) are fragile; the latter uses a structural locator against `.cursor/rules/playwright-e2e.mdc`.
    - Frontend Jest reports a worker that did not exit cleanly.
- Actions to reach 2:
  - Add tests that fail if any whole-object save path sends `size`.
  - Add a test for details revalidation when a cached copy exists, and an E2E that reaches details through in-app navigation after visiting Today.
  - Cover `TaskHeader` placement and subtask-list exclusion; replace structural/fragile E2E locators.

### Risk — 1/2

- Checked with: diff of `permissionsService.js`, `serializers.js`, `projects/service.js`, `TaskSizeControl.tsx`, `useTaskSizeUpdate.ts`, `TaskItem.tsx`, `TaskDetails.tsx`; all `method: 'PATCH'` call sites under `frontend/`.
- Reasoning:
  - Closed since pre-phase: every whole-object task PATCH in `frontend/` now strips `size` and `can_edit`; project details returns `can_edit`; validation runs before any write; list access is computed in a fixed number of queries; backup sanitises unknown sizes; migration is additive and reversible.
  - Authorization: the `getAccess` task branch is now implemented by the shared helper. The parity test passes, and the logic matches the original (owner → project access when not none → direct share → none). Residual risk is limited to untested resource shapes.
  - Stale display (Medium): list-local task copies are not updated after a size save. A row that remounts within the same view (e.g. after re-sorting or regrouping on `/tasks`) is initialised from the stale copy and shows the old size until the list reloads. Generated Upcoming occurrences also keep the old size until reload.
  - Display default: `can_edit !== false` treats a missing flag as editable. This affects display only; the server still rejects writes.
  - Drag and clipping (R6), layout in the longest locale and dark mode (R7), and the query budget on Today/grouped/project endpoints are unverified.
- Actions to reach 2:
  - Show that remounted rows within a view and Upcoming occurrences display the saved size, or record this as an accepted limitation in the spec.
  - Verify Kanban/Eisenhower drag on mouse and touch, and layout in light/dark at desktop and 375 px in the longest locale.

### Maintainability — 1/2

- Checked with: new and changed source files; `npm run lint`; Prettier check.
- Reasoning:
  - Code follows existing conventions: validation in `modules/tasks/utils/validation.js`, a shared permission helper, access map passed through serializers (`serializeTaskLists` removes duplicated loops in `list.js` and `metrics-computation.js`), portal dropdown modelled on `PriorityDropdown`, Zustand store, shared types in `frontend/entities/Task.ts`, JSDoc on new functions.
  - `onSizeUpdated` in `useTaskSizeUpdate` is documented but has no callers.
  - `projects/service.js` defines its own `withCanEdit` alongside the one in `serializers.js`.
  - Three changed files fail Prettier (see Commands).
- Actions to reach 2:
  - The three listed files pass Prettier.
  - `useTaskSizeUpdate` exposes no unused options, or the option is used as the plan intended.

### Evidence — 1/2

- Checked with: command results above; repository for screenshots or UI-check notes.
- Reasoning:
  - Backend and frontend Jest, lint and typecheck results let a reviewer trust the API contract, validation, permissions, MCP, backup and migration without re-reading code.
  - No Playwright run result, and no screenshots or checklist for the plan's UI checks (light/dark, < 768 px, longest locale, Kanban/Eisenhower touch drag).
- Actions to reach 2:
  - Attach a Playwright run including `task-size.spec.ts`.
  - Attach UI-check evidence per theme, viewport and locale, plus the touch drag result.

## AC traceability

| AC | Plan step | Code | Test | Status |
|----|-----------|------|------|--------|
| AC-1 | 1–2, 11, 24, 30 | migration `20261202000001-add-size-to-tasks.js`; `models/task.js`; `TaskSizeControl` placeholder | migration test; `tasks-size` "key present"; `TaskItem.size` placeholder; E2E row "No size" | Met (E2E not run) |
| AC-2 | 23–25, 31 | `TaskItem.tsx`, `TaskHeader.tsx`, `useTaskSizeUpdate.ts` | E2E "row: set size on /tasks…" | Not run |
| AC-3 | 27–28, 31 | `TaskDetailsHeader.tsx` | E2E "details: set and clear…" | Not run |
| AC-4 | 5–6, 31 | `builders.js`, `validation.js` | `tasks-size` "clears the size with null"; hook "can clear"; E2E details clear | Met (E2E not run) |
| AC-5 | 25, 28, 31 | `TaskDetails.tsx` revalidate; hook confirmed state; store update | E2E "sync" (`/tasks` only, via `page.goto`) | Partial — Today-first and Project paths untested |
| AC-6 | 5 | `buildUpdateAttributes` | `tasks-size` "keeps size and priority independent" | Met |
| AC-7 | 22, 24, 31 | `TaskSizeControl` read-only; `can_edit` from API | control + `TaskItem.size` tests; two-user E2E | Met (E2E not run) |
| AC-8 | 7 | existing `requireTaskWriteAccess` | `tasks-size` ro + project-ro/direct-rw → 403, size unchanged | Met |
| AC-9 | 3–6 | `validateTaskSize` at `routes.js:430`, `:602` | unit validation; integration create/update incl. recurring parent | Met |
| AC-10 | 20, 22, 31 | hook `isSaving`; control spinner/disabled | hook + control tests; E2E same-value no request | Met (E2E not run) |
| AC-12 | 22–23, 31 | `stopPropagation`, `preventDrag` in `TaskSizeControl` | control propagation/drag tests; E2E URL unchanged | Partial — Kanban drag not tested in browser |
| AC-13 | 24–26 | shared `TaskItem`/`TaskHeader`; `can_edit` on all list sources | none per view | Not evidenced |
| AC-14 | 23, 31 | pill `h-[24px] min-w-[24px]`, truncation | E2E mobile 375 px (English only) | Partial — longest locale untested |
| AC-15 | 5–6 | `buildTaskAttributes` | `tasks-size` create with/without size | Met |
| AC-16 | 11–12 | `serializers.js`, `projects/service.js`, `search/service.js`, `metrics-computation.js`, `subtasks.js` | `tasks-size` "responses include size and can_edit" (4 tests) | Met |
| AC-17 | 29–30 | 25 locale files | `taskSize.locales.test.ts` (keys exist) | Conflicts with spec ("translated") |
| AC-18 | 24, 31 | `isSizeEditable` uses `is_virtual_occurrence` | `TaskItem.size` virtual test; `tasks-size` virtual size; E2E Upcoming | Met (E2E not run) |
| AC-19 | 24 | `habit_mode` hides control in `TaskItem` and `TaskDetailsHeader` | `TaskItem.size` habit test | Partial — habit page not checked |
| AC-20 | 24, 27, 31 | `TaskDetailsHeader`; `SubtasksDisplay` unchanged | E2E subtask details | Partial (E2E not run; list exclusion weakly asserted) |
| AC-21 | 9–12 | `getTaskAccessMap`, `canWriteAccess`, `resolveTaskAccessLevels` | parity matrix; `tasks-size` permissions; admin → 403 | Met per plan R1; conflicts with spec admin row |
| AC-22 | 18–19, 31 | `toTaskUpdatePayload` in `updateTask` and 6 raw PATCH sites | `tasksService.size` unit; E2E stale completion | Partial — Kanban/Eisenhower move and undo-completion untested |
| AC-23 | 5–6 | `buildUpdateAttributes` only sets size when present | `tasks-size` "leaves size unchanged when the update omits it" | Met |
| AC-24 | 15–16 | `backupService.js` restore | `backup-size.test.js` | Met |
| AC-25 | 13–14 | `toMcpTask` in `taskTools.js` | `mcp-tools` "size exclusion" | Met |
| AC-26 | 18–20, 31 | `TaskRequestError`; hook error branches | hook 403/404/generic/network; E2E 500 and 403 | Partial — 404 and network not in E2E; E2E not run |
| AC-27 | 7 | existing recurrence path | `tasks-size` "keeps the size when a recurring task advances" | Met |

## Delta vs pre-implementation

| Pre-phase blocking item / action | Status |
|----------------------------------|--------|
| 1. Spec still lists unresolved Open Review Findings | **Unresolved** — section unchanged |
| 2. Spec AC-21 admin row conflicts with "mirror the server" | **Unresolved** — implementation and test follow the plan; spec unchanged |
| 3. Spec AC-17 "translated" vs English seed; i18n approval | **Unresolved** — English seed implemented; no approval recorded |
| 4. Stale-save protection misses raw `fetch` PATCHes | **Resolved** — all 6 sites use `toTaskUpdatePayload`; no other whole-object task PATCH remains in `frontend/` |
| 5. `GET /api/project/:uid` lacks `can_edit` | **Resolved** — `projects/service.js` computes the access map; integration test added |
| Traceability: fix `useProjectMetrics.ts` path | Not applicable — file not changed |
| Test strategy: migration harness | **Resolved** — in-memory SQLite harness in `tests/unit/migrations/` |
| Test strategy: per-path tests for whole-object saves | **Unresolved** — code fixed, no per-path tests |
| Test strategy: E2E second-user and sharing setup | **Resolved** — `e2e/helpers/taskSizeHelpers.ts`, `login()` credentials |
| Risk: list-state update without triggering the view's PATCH | **Resolved differently** — no callback wiring; introduces the stale-remount risk above |
| Verifiability: add typecheck and format check | **Partially resolved** — both run here; format fails on 3 changed files |
| Verifiability: UI-check evidence | **Unresolved** |

Unplanned deviations: `TaskHeader.size.test.tsx` replaced by `TaskItem.size.test.tsx`; `onSizeUpdated` added but unused; `backend/config/swagger.js` schema also updated (in keeping with step 17).

## Blocking items

1. Spec is out of date with the implemented behaviour: AC-21 admin row, AC-17 "translated", and the Open Review Findings section.
2. Playwright suite (including `e2e/tests/task-size.spec.ts`) has not been run; UI ACs have no run evidence.
3. Missing coverage for AC-13 (per-view), AC-22 (Kanban/Eisenhower move, undo-completion), AC-5 (Today-first and Project paths), AC-14 (longest locale) and AC-26 (404/network in E2E).
4. No recorded approval for the `getAccess` authorization refactor (`AGENTS.md` gate 2) or the English locale seed (gate 6).
5. Three changed files fail Prettier: `frontend/utils/tasksService.ts`, `frontend/components/Task/__tests__/TaskItem.size.test.tsx`, `frontend/hooks/__tests__/useTaskSizeUpdate.test.ts`.
