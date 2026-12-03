# Verification (Pre): Task Size (S / M / L / XL)

- Phase: Pre (no feature changes on `main`; working tree contains only untracked `docs/`)
- Base ref: `main`
- Spec: `docs/task-size/task-size.spec.md`
- Plan: `docs/task-size/task-size.plan.md`
- Verdict: **Not ready**

## Summary

| Gate | Score | Verdict |
|------|-------|---------|
| Spec readiness | 1/2 | Strong ACs, but spec still lists unresolved review findings and conflicts with plan decisions (admin rule, translations) |
| Plan ↔ spec traceability | 1/2 | Every AC maps to a step, but the Project view's task source and the spec's admin/translation wording are not traced |
| Scope control | 1/2 | Scope matches the spec; the i18n bulk change is flagged but has no recorded approval |
| Test strategy | 1/2 | Test-first throughout with rich edge cases; some planned tests would pass on a wrong implementation, and new test infrastructure is unplanned |
| Risk | 1/2 | Thorough risk list, but two material risks are missed (raw whole-object PATCHes, Project endpoint) |
| Architecture fit | 1/2 | Follows module/serializer/store conventions; the stale-save protection and list-update wiring don't match how the views actually save |
| Verifiability | 1/2 | Commands and the `X-Query-Count` evidence are named; typecheck, format check and UI-check evidence are not |

## Commands

| Command | Purpose | Result |
|---------|---------|--------|
| `npm test` | Backend Jest (unit + integration) | planned |
| `npm run frontend:test` | Frontend Jest (component, hook, service, locale-completeness) | planned |
| `npm run lint` | Frontend + backend ESLint | planned |
| `npm run format` | Prettier check (read-only) | planned (not listed in plan step 32) |
| `npx tsc --noEmit` (or `npm run frontend:build`) | TypeScript typecheck for new `Task` fields | planned (not listed in plan step 32) |
| `npm run test:ui` | Playwright, incl. new `e2e/tests/task-size.spec.ts` | planned |
| `npm run test:coverage` | Coverage for changed paths | planned (optional) |
| `X-Query-Count` header on `GET /api/tasks` for 1 vs N tasks | Constant-query budget for `can_edit` | planned (header exists, `backend/modules/tasks/operations/list.js:86`) |

## Gates

### Spec readiness — 1/2

- Checked with: spec sections Expected Behavior, Error Handling, Acceptance Criteria, Assumptions, Open Review Findings; `backend/services/permissionsService.js:17-18`, `backend/services/rolesService.js:3`, `backend/middleware/authorize.js:17-20`.
- Reasoning:
  - ACs are specific and mostly testable; error cases (403/404 vs generic), omission semantics and edge cases are well defined.
  - The spec still says the Open Review Findings (RA-1/2/3/5 and the weak-AC list) "are not yet resolved" and "should be settled before implementation starts". The plan answers them (A3, A5, A10–A12, AC table), but the spec has not been updated, so the spec and plan disagree on what the contract is (e.g. AC-9 invalid-value list, AC-12/AC-14 pass conditions, AC-7 being manual).
  - **Conflict:** the spec's Current Behavior says admins get `admin` on every task, and AC-21 and the Edge Cases section require `can_edit = true` and an editable dropdown for instance admins. The code passes a numeric id into `isAdmin`, which looks users up by uid, so `getAccess` never returns `admin`. The plan (R1, user-confirmed) mirrors the existing behaviour, so the spec's AC-21 admin row would fail as written.
  - **Conflict:** AC-17 requires strings to be *translated* in every locale; plan A15/R10 seeds 24 locales with English and defers translation.
  - AC-1 still lacks the migration reversibility check and the `size: null` key-present condition (these appear only in the plan).
  - The assumption "Kanban and Eisenhower cards have room for the control (not yet verified)" is still open.
- Actions to reach 2:
  - Update the spec so the Open Review Findings are either resolved or explicitly deferred, and fold the plan's sharpened AC wording (AC-1, AC-7, AC-9, AC-10, AC-12, AC-14, AC-17) into the spec's AC table.
  - Make AC-21 and the admin edge case match the decided rule ("matches the server's actual write rule") and correct the Current Behavior statement about admins.
  - Reword AC-17 to match the agreed i18n outcome (keys present with English fallback vs real translations), or obtain i18n approval for real translations.
  - Resolve or explicitly accept the unverified Kanban/Eisenhower room assumption (design for desktop, mobile, compact cards).

### Plan ↔ spec traceability — 1/2

- Checked with: plan Verification table vs spec AC table; plan "Files / Modules Involved"; `frontend/components/Project/ProjectDetails.tsx:238-240`; `backend/modules/projects/service.js:200-236`; `frontend/components/Tag/TagDetails.tsx:231-236`; `frontend/components/ViewDetail.tsx:414-450`.
- Reasoning:
  - Every AC (1–10, 12–27) maps to at least one plan step and test; plan steps trace back to spec requirements.
  - **Gap (AC-13, AC-16, AC-21):** Project view rows load from `GET /api/project/:uid` (`projectData.Tasks`), which is built by `projects/service.js` from `toJSON()` and does not go through `serializeTask`. The plan's `can_edit` wiring covers `/tasks`, metrics, subtasks and search (which handle Tag via `/tasks?tag=` and custom views via search), but not the projects module. Project rows would receive `size` but no `can_edit`. The spec says "Every task returned by the REST API" includes both keys.
  - AC-21 (admin) and AC-17 (translated) are traced to a different requirement than the spec states (see Spec readiness).
  - The plan refers to `frontend/hooks/useProjectMetrics.ts`, but the file is `frontend/components/Project/useProjectMetrics.ts`.
- Actions to reach 2:
  - Add the project details endpoint (and any other non-`serializeTask` REST task output) to the plan's read-path steps and to the AC-16/AC-21 integration tests; add Project rows to AC-13 verification beyond a `TaskHeader` component test.
  - Re-align AC-17 and AC-21 between spec and plan.
  - Correct the `useProjectMetrics.ts` path.

### Scope control — 1/2

- Checked with: spec Out Of Scope; plan Out Of Scope, R1, R10, A15; `AGENTS.md` Approval gates.
- Reasoning:
  - Plan scope matches the spec. Out-of-scope lists are identical in substance, and the `isAdmin` bug fix is correctly split out as a separate approval-gated issue.
  - The API change is additive and the migration is non-destructive, so no breaking-change gate applies.
  - A15 writes new keys into all 25 locale files. `AGENTS.md` gate 6 ("User-facing copy / i18n bulk changes — … after English keys are agreed") applies. R10 flags it, but no approval or agreed English copy is recorded.
  - Changing the `serializeTask(s)` contract affects shared callers (search, metrics, MCP). This is needed, not a drive-by change, but it widens the change surface.
- Actions to reach 2:
  - Record approval (or a linked issue) for the English keys and the locale-file strategy before Phase 9.

### Test strategy — 1/2

- Checked with: plan Implementation Plan steps 1–32; `backend/tests/helpers/setup.js:14`; `backend/tests/unit/migrations/` (empty); `e2e/helpers/testHelpers.ts` (single `login`); `e2e/tests/` (4 specs); `jest.config.js` `testMatch`; call sites listed under Risk.
- Reasoning:
  - Every phase is a test-first → implement pair; edge-case coverage is strong (full invalid-value list, nothing saved including the recurring parent, permission matrix parity, query-count constancy, MCP exclusion, backup round trip, recurrence advance).
  - Test locations follow `AGENTS.md` and `jest.config.js` (`__tests__/` and sibling `*.test.ts`).
  - Step 1 (migration up/down/up) has no existing harness: `tests/unit/migrations/` is empty and the test DB uses `sequelize.sync({ force: true })`. Creating a migration runner for tests is unplanned work.
  - Step 18 asserts that `updateTask` strips `size`. That unit test passes even though most whole-object saves don't use `updateTask` (see Risk), so it would not catch an incorrect AC-22 implementation. Only the E2E would.
  - AC-13 coverage relies on a `TaskHeader` component test, which passes even if a view's data lacks `can_edit` (Project view).
  - E2E needs a second user, project/task sharing, and a recurring task with Upcoming occurrences. Only a single-user `login()` helper exists today; how users and shares are seeded for E2E is not described.
- Actions to reach 2:
  - Define how the migration test executes the real migration against a schema (harness and location).
  - Add per-view tests (or E2E) proving that each whole-object save path leaves `size` unchanged, not only `updateTask`.
  - Specify E2E data setup for the second user, sharing (`ro` project, project `ro` + direct `rw`) and recurring tasks.

### Risk — 1/2

- Checked with: plan Risks R1–R10; `frontend/components/Kanban/KanbanBoard.tsx:203,230`; `frontend/components/Eisenhower/EisenhowerMatrix.tsx:91,118`; `frontend/components/Tasks.tsx:383`; `frontend/components/Project/ProjectDetails.tsx:331-338`; `frontend/components/Tag/TagDetails.tsx:295`; `frontend/components/ViewDetail.tsx:502`; `frontend/components/Task/TaskItem.tsx:375-386`.
- Reasoning:
  - Risks around admin mismatch, rule drift, list performance (with a concrete ~4-query budget), state fragmentation, drag/clipping, layout, migration coverage, validation ordering and i18n are identified with mitigations.
  - **Missed (High):** A8's stale-save protection relies on the generic `updateTask` stripping `size`. Kanban, Eisenhower, `/tasks`, Project, Tag and custom-view handlers PATCH `JSON.stringify(updatedTask)` directly with `fetch`, bypassing `updateTask`. As planned, a stale Kanban/Eisenhower move would still send the old `size`, breaking AC-22 and the spec's "only the size control changes size" rule.
  - **Missed (Medium):** Step 25 wires the size save to "the existing parent update callback … without a second PATCH". In several views that callback *is* the whole-object PATCH handler (e.g. `TaskItem` already calls `onTaskUpdate(updatedTaskData)` after refetch, which in those views triggers a PATCH). Reusing it would cause a redundant write and reintroduce the stale-overwrite path.
  - **Missed (Medium):** Project view rows lack `can_edit` (see Traceability). Depending on the frontend default, editors would see read-only labels or read-only users would see dropdowns that fail on save.
- Actions to reach 2:
  - Add a risk and mitigation covering every whole-object PATCH call site (not only `updateTask`) and require tests per path.
  - Define a list-state update path for size that does not trigger the view's PATCH handler.
  - Add a risk for task outputs that don't go through the task serializer (projects module).

### Architecture fit — 1/2

- Checked with: `AGENTS.md` repository map; `backend/modules/tasks/{routes.js,core/builders.js,core/serializers.js,utils/validation.js,middleware/access.js}`; `backend/services/permissionsService.js`; `backend/modules/mcp/tools/taskTools.js:5-7`; `backend/services/backupService.js:409-416`; `frontend/components/Shared/PriorityDropdown.tsx`; `frontend/store/useStore.ts`; `frontend/entities/Task.ts`.
- Reasoning:
  - The referenced backend files and patterns exist as described: the explicit-field builders, serializer spread, the `update_parent_recurrence` write before validation (`routes.js:595-637` vs `640-665`), MCP using the shared serializer, the backup restore field list, and the `safeAddColumns` migration precedent.
  - The proposals fit existing conventions: a shared permission-rule helper in `permissionsService`, validation in `modules/tasks/utils/validation.js`, a portal dropdown following `PriorityDropdown` with no new dependency, Zustand `tasksStore`, and types in `frontend/entities/Task.ts`.
  - The frontend save architecture assumes a single service chokepoint (`updateTask`) that the views don't actually use (see Risk), and the projects module is outside the planned read path.
- Actions to reach 2:
  - Align A8 and step 25 with how views actually save (direct `fetch` PATCHes in view components), and include the projects module in the read-path design.

### Verifiability — 1/2

- Checked with: plan step 32 and Verification table; root `package.json` scripts.
- Reasoning:
  - The plan names backend Jest, frontend Jest, lint, Playwright, the `X-Query-Count` budget, and E2E assertions with explicit pass conditions (URL unchanged, ≥24×24px, no horizontal scroll at 375px).
  - Missing: a typecheck step (`tsc --noEmit` runs only inside `frontend:build`/`frontend:start`) and a format check.
  - UI Checks (light/dark, <768px, longest locale, Kanban/Eisenhower touch drag per R6/R7) have no defined evidence such as screenshots or a checklist with viewports and locales.
- Actions to reach 2:
  - Add typecheck and format-check commands to the regression step.
  - Define the evidence for each UI/manual check (screenshots per theme/viewport/locale, touch-device drag result).

## AC traceability

| AC | Plan step | Code | Test |
|----|-----------|------|------|
| AC-1 | 1–2, 11, 24, 30 | planned | Migration test; integration (`size: null` present); component placeholder |
| AC-2 | 23–25, 31 | planned | E2E row set + reload |
| AC-3 | 27–28, 31 | planned | E2E details set + reload |
| AC-4 | 5–6, 31 | planned | Integration `size: null`; E2E |
| AC-5 | 25, 28 (A10), 31 | planned | E2E list↔details, Today-first, Project |
| AC-6 | 5 | planned | Integration size/priority independence |
| AC-7 | 22, 24, 31 | planned | Component read-only; two-user E2E |
| AC-8 | 7 | planned | Integration `ro` → 403, unchanged |
| AC-9 | 3–6 | planned | Unit validation; integration incl. recurring parent |
| AC-10 | 20, 22, 31 | planned | Hook + component tests; E2E no-request |
| AC-12 | 22–23, 31 | planned | Component propagation; E2E URL unchanged |
| AC-13 | 24–26 | planned | `TaskHeader` component test; manual verify — **Project data path not covered** |
| AC-14 | 23, 31 | planned | E2E 375px |
| AC-15 | 5–6 | planned | Integration create with/without size |
| AC-16 | 11–12 | planned | Integration all REST entry points — **`GET /project/:uid` missing** |
| AC-17 | 29–30 | planned | Locale-completeness test — **"translated" vs English seed** |
| AC-18 | 24, 31 | planned | Component + E2E Upcoming |
| AC-19 | 24 | planned | Component `habit_mode` hidden |
| AC-20 | 24, 27, 31 | planned | E2E subtask details; component `SubtasksDisplay` |
| AC-21 | 9–12 | planned | Unit parity matrix; integration — **admin row diverges from spec** |
| AC-22 | 18–19, 31 | planned | Unit `updateTask` strip; E2E — **raw-fetch save paths not covered** |
| AC-23 | 5–6 | planned | Integration name-only update |
| AC-24 | 15–16 | planned | Integration backup round trip |
| AC-25 | 13–14 | planned | Integration MCP tools |
| AC-26 | 18–20, 31 | planned | Hook unit; E2E intercepted requests |
| AC-27 | 7 | planned | Integration recurring advance |

## Blocking items

1. Spec still lists unresolved Open Review Findings; update the spec to reflect the resolutions the plan adopts.
2. Spec AC-21/Edge Cases (admin editable) conflict with the decided "mirror the server" rule; align the spec.
3. Spec AC-17 ("translated") conflicts with plan A15 (English seed); align the spec or obtain i18n approval, and record approval for the English keys (`AGENTS.md` gate 6).
4. The plan's stale-save protection does not cover the direct `fetch` whole-object PATCHes in Kanban, Eisenhower, `/tasks`, Project, Tag and custom views; AC-22 cannot be met as planned.
5. `GET /api/project/:uid` task output (used by Project view rows) is not in the `can_edit` read path; AC-13/AC-16/AC-21 are at risk.
