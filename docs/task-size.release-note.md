# Release Readiness: Task size estimate (KAN-15)

- **Jira:** [KAN-15 — MK2/MK6: Task size estimate](https://epam-team-ai-adoption.atlassian.net/browse/KAN-15)
- **Change:** commit `716dd11` on `feature/KAN-15-task-size` — 75 files, +4117 / −148
- **Spec / plan / verification:** `docs/task-size/task-size.{spec,plan,verification.pre,verification.post}.md`
- **Deployment model:** self-hosted single instance, Docker image `chrisvel/tududi`, SQLite only (`backend/config/database.js:29-39`), migrations auto-run forward on start (`backend/cmd/start.sh:91-94`)

## 1. Change Analysis

### Blast radius

| Layer | Changed files | Dependents / consumers | Test coverage |
|-------|---------------|------------------------|---------------|
| Schema / model | `backend/migrations/20261202000001-add-size-to-tasks.js` (nullable `STRING(2)`, `down()` drops column); `backend/models/task.js:46-53` (`size`, `Task.SIZES`) | Every Sequelize task read/write; `validation.js:159-164` | `tests/unit/migrations/add-size-to-tasks.test.js` (up → down → up on SQLite) |
| Task API write path | `backend/modules/tasks/routes.js` (`validateTaskSize` on POST `429-433`, PATCH `601-605`); `utils/validation.js:153-166`; `core/builders.js:167,276-278` | `frontend/utils/tasksService.ts` (`updateTaskSize`, `toTaskUpdatePayload`) | `tests/integration/tasks-size.test.js`, `tests/unit/modules/tasks/size-validation.test.js` |
| Authorization | `backend/services/permissionsService.js:17-153` — new `getPermissionLevelsByUid`, `resolveTaskAccessLevels`, `getTaskAccessMap`, `canWriteAccess`; the task branch of `getAccess` now delegates to `resolveTaskAccessLevels` (`144-153`) | `getAccess` is used by `middleware/authorize.js:17-26` → `requireTaskWriteAccess` (`routes.js:576`), plus attachments, events, notes; batch map is used by serializers and projects | `tests/unit/services/permissionsService.test.js` (parity matrix `424-451`, query budget `470-499`); pre-existing `permissions-tasks.test.js`, `task-edit-shared-project.test.js`, `authorize.test.js` |
| Serialization / read paths | `core/serializers.js:24-52,178-220` (`can_edit` via batched access map); `operations/list.js:31-36,60-72`; `queries/metrics-computation.js:297-318`; `operations/subtasks.js:45-47`; `search/service.js:236-238`; `projects/service.js:188-212` + `controller.js:46-49` | `GET /api/tasks`, `/api/tasks/metrics`, `/api/task/:uid`, subtasks, search, project detail | `tasks-size.test.js` (lists, metrics, grouped, subtasks, project `266-278`, query count `280-324`); pre-existing `tasks-metrics.test.js` |
| MCP | `backend/modules/mcp/tools/taskTools.js:13-29` — `toMcpTask` strips `size` and `can_edit` from every task tool output (intended, spec AC-25) | MCP clients (`FF_ENABLE_MCP`) | `tests/integration/mcp/mcp-tools.test.js:472-542` |
| Backup / restore | `backend/services/backupService.js:409-418` — import keeps valid `size`, coerces anything else to `null` | In-app backup (`FF_ENABLE_BACKUPS`) | `tests/integration/backup-size.test.js` |
| Public API docs | `backend/config/swagger.js:93-105`, `backend/docs/swagger/tasks.js` — additive `size`, `can_edit` | API-key consumers | — |
| Frontend | New `Shared/TaskSizeControl.tsx`, `hooks/useTaskSizeUpdate.ts`, `constants/taskSize.ts`; `entities/Task.ts:13-15`; `utils/tasksService.ts:107-172`; surfaces `TaskItem.tsx:202-218`, `TaskDetailsHeader.tsx`, `TaskDetails.tsx`, `TaskHeader.tsx`; whole-object save sites `Tasks.tsx`, `KanbanBoard.tsx`, `EisenhowerMatrix.tsx`, `ProjectDetails.tsx`, `TagDetails.tsx`, `ViewDetail.tsx` now send via `toTaskUpdatePayload` | All task list/detail views | `TaskSizeControl.test.tsx`, `TaskItem.size.test.tsx`, `useTaskSizeUpdate.test.ts`, `tasksService.size.test.ts`; e2e `e2e/tests/task-size.spec.ts` |
| i18n | 25 × `public/locales/*/translation.json` (`task.size.*`) | All locales | `frontend/constants/__tests__/taskSize.locales.test.ts` |
| Not touched | CalDAV (`backend/modules/caldav`), Telegram (`backend/modules/telegram`) | — | — |

### Impact checklist

| # | Question | True/False | Comment |
|---|----------|------------|---------|
| 1 | Affects critical/core functionality (auth, billing, primary data write paths)? | **True** | Task POST/PATCH gains new validation (`routes.js:429-433`, `601-605`), and the core authorization function `getAccess` task branch is rewritten (`permissionsService.js:144-153`); every task write is gated by it (`routes.js:576` → `authorize.js:17-26`). |
| 2 | Touches multiple user-facing surfaces at once? | **True** | Web UI (10 components), REST API + Swagger (`swagger.js:93-105`), MCP output (`taskTools.js:13-29`), search (`search/service.js:236-238`), project detail (`projects/service.js:188-212`), backup import. CalDAV and Telegram unaffected. |
| 3 | Affects data integrity and backward compatibility? | **True** | Additive nullable column, no DB-level constraint — values are enforced only by `isIn` in the model (`task.js:46-52`) and `validateTaskSize` (`validation.js:153-166`). Six whole-object PATCH sites must strip `size` via `toTaskUpdatePayload` to avoid overwriting a fresh value with a stale one; no test enforces this (`task-size.verification.post.md:83`). Old backups import fine (`backup-size.test.js:41-56`). |
| 4 | Affects security posture? | **True** | Authz refactor, plus `can_edit` now exposes the computed write permission to clients. Server gate unchanged and size validated server-side. Known deviation: `isAdmin(userId)` receives a numeric id but looks up by UID (`permissionsService.js:121,133` vs `rolesService.js:3-8`), so instance admins never resolve as `admin`. This bug **predates** the commit (present in `getAccess` at `716dd11^`), so it is not a regression, but it contradicts spec AC-21 (`task-size.spec.md:214`); the integration test codifies the current 403 behaviour (`tasks-size.test.js:436-457`). |
| 5 | Affects performance/scalability? | **True** | Hot read paths (`GET /api/tasks`, `/tasks/metrics`, search, project detail, subtasks) now run extra batched permission queries (`serializers.js:24-44,190-220`; `metrics-computation.js:297-318`). No N+1: constant query count asserted for 2 vs 22 tasks (`tasks-size.test.js:280-324`), ≤ 4 queries in unit test (`permissionsService.test.js:470-499`). |
| 6 | Affects third-party/external contracts? | **True** | REST/Swagger: additive `size`, `can_edit` (non-breaking). MCP: both fields deliberately excluded (spec AC-25, `taskTools.js:13-29`). Backup JSON: optional `size` on tasks. CalDAV unchanged. |
| 7 | Cleanly reversible without data loss? | **False** | App-only rollback is clean (older model ignores the extra nullable column). Schema rollback runs `down()` → `removeColumn('tasks','size')` (`migration:19-24`), losing every size set after release. JSON backups taken on the new version cannot be restored into the old version (`backupService.js:73-80`). |
| 8 | Covered by existing automated tests? | **True** | Backend 110/110 suites, 1665/1665 tests pass; frontend 111/111 pass; lint and typecheck pass (`task-size.verification.post.md:26-29`). Gaps: **E2E not run** (`:20`); Prettier fails on 3 changed files (`:30`); E2E omits AC-5/12/14/22/26 paths (`:59`); no test that the six raw `fetch` PATCH sites use `toTaskUpdatePayload` (`:83`); `projectsService.getAll` (`projects/service.js:82-182`) returns embedded tasks without `can_edit`. |

## 2. Metrics

### Existing metrics tracked

The repository has minimal operational observability; there is **no** Prometheus/OpenTelemetry/Sentry/Coralogix wiring, no dashboards, alerts or SLOs, and no `eci.yml`.

- **HTTP access log:** Morgan `combined` (`backend/app.js:85`) — method, path, status; **no response time**.
- **Error logging:** `logService` wraps `console` (`backend/services/logService.js:1-9`); task routes call `logError` on failures (e.g. `routes.js:387,405,930`); MCP errors via `console.error` (`mcp/server.js:91`).
- **Health:** `GET /api/health` (`backend/app.js:301-317`) + Docker `HEALTHCHECK` (`Dockerfile:135-136`).
- **Migrations:** runner prints to stdout (`backend/scripts/db-migrate.js:33-48`); a failed migration aborts startup (`start.sh:91-94`). The size migration itself logs nothing.
- **Pre-start DB snapshot:** `start.sh:69-77` copies the SQLite file to `db-backup-<timestamp>.sqlite3` on every start.
- **Dev-only perf headers:** `X-Query-Count`, `X-Response-Time` on task lists (`operations/list.js:80-83`), not emitted in production.
- **Frontend:** toasts on size-save failure, distinguishing 403/404 (`useTaskSizeUpdate.ts:62-73`); no client telemetry or error boundary.
- **Not observable today:** permission denials (`permissionsService.js` and `authorize.js:22-26` don't log), backup import coercions, request latency.

### New metrics to add

No metrics stack exists, so these are proposed as structured, grep-able log lines (stable `event=` prefix) plus SQL checks. Each maps to a risk flagged **True** above.

| ID | Metric / log | Where | Signal | Risk # |
|----|--------------|-------|--------|--------|
| M1 | `event=authz.task_write_denied user_id task_uid access_level route` | `middleware/authorize.js` 403 branch | Count of 403s on `PATCH /api/task/:uid` per hour vs pre-release baseline; a spike means rw users wrongly denied by the refactored `getAccess` | 1, 4 |
| M2 | Task API 5xx rate, split by route (`/api/tasks`, `/api/tasks/metrics`, `/api/task/:uid`, `/api/search`, `/api/project/:uid`) | Saved filter on existing Morgan logs | Any sustained 5xx on these routes after upgrade | 1, 2 |
| M3 | Add `:response-time` to the Morgan format | `backend/app.js:85` | p95 latency of `GET /api/tasks`, `/api/tasks/metrics`, `/api/search`, `/api/project/:uid` vs pre-release baseline | 5 |
| M4 | `event=task.size.validation_rejected value route` | `validateTaskSize` 400 path (`validation.js:153-166`) | Non-zero means the frontend and backend disagree on allowed values | 1, 3 |
| M5 | `event=migration.add_size_to_tasks action=added\|skipped\|removed` | `20261202000001-add-size-to-tasks.js` up/down | Confirms in container logs that the schema change applied (or was undone) | 3 |
| M6 | `event=backup.import.size_coerced count` | `backupService.js:409-418` | Number of imported tasks whose `size` was invalid and nulled | 3, 6 |
| M7 | SQL: `SELECT COUNT(*) FROM tasks WHERE size IS NOT NULL` | Ad-hoc / release checklist | Adoption, and the amount of data a schema rollback would destroy | 3 |
| M8 | SQL: `SELECT COUNT(*) FROM tasks WHERE size IS NOT NULL AND size NOT IN ('S','M','L','XL')` | Ad-hoc / release checklist | Must be 0; non-zero means a write path bypassed validation | 3 |
| M9 | `event=mcp.tool_error tool=<name>` | MCP task tool error path (`mcp/server.js:91`) | MCP task tools failing after the `toMcpTask` wrapping change | 6 |

## 3. Rollback Strategy

### Trigger conditions

Roll back **immediately** on:

- Container fails to start or `HEALTHCHECK` stays unhealthy after upgrade (e.g. migration failure aborts `start.sh:91-94`).
- **Any** confirmed authorization regression: an `ro`/unshared user successfully changes a task (PATCH 200), or an owner / `rw` user gets 403 on a task they could edit before (M1).
- M8 > 0 (invalid size values persisted).

Roll back **after triage (within hours)** on:

- M2: task-route 5xx rate above 1% of requests, or any reproducible 5xx on `GET /api/tasks` or `/api/tasks/metrics`.
- M1: 403 count on task PATCH more than 2× the pre-release baseline without a matching change in sharing.
- M3: p95 latency on task list/metrics/search/project detail more than 1.5× baseline for 30 minutes.
- User reports of size values silently reverting after Kanban/Eisenhower/Today edits (whole-object save overwrite; see risk 3).

### Rollback actions

Prefer an **app-only rollback that keeps the `size` column** — it is nullable and ignored by the previous model, so no data is lost and re-upgrading restores every size (`safeAddColumns` skips existing columns, `backend/utils/migration-utils.js:17-24`).

1. **Freeze and snapshot.** Stop the container and copy `production.sqlite3` from the mounted `tududi_db` volume. (`start.sh` also writes `db-backup-<timestamp>.sqlite3` on each start, `start.sh:69-77`.)
2. **Revert the published image.** Maintainer re-points `latest` to the previous release tag; self-hosters pin the previous tag in `docker-compose.yml` (`image: chrisvel/tududi:<previous>`). No release workflow exists in-repo (`.github/workflows/ci.yml` only), so this is a manual Docker Hub step.
3. **Start the previous image against the same DB.** It runs no pending migrations; the extra `size` column and `SequelizeMeta` row are left in place.
4. **Schema rollback — only if the column itself causes the problem** (accepts loss of all sizes; record M7 first):
   - Run the undo **from the new image, before** switching images — the old image doesn't contain the migration file, so it can't undo it: `npm run migration:undo` (undoes the latest migration, which is `20261202000001-add-size-to-tasks.js`).
   - Last resort: restore the pre-upgrade `db-backup-<timestamp>.sqlite3`. This discards **all** writes made since the upgrade.
5. **Warn users about backups.** In-app JSON backups made on the new version are rejected by the old version (`backupService.js:73-80`); keep them for re-upgrade.
6. **Revert in source control.** `git revert 716dd11` on the release branch (no force push or history rewrite).
7. **Notify stakeholders.** Update the KAN-15 ticket and release notes / GitHub release with the cause, the affected version, and pinning instructions for self-hosters.

### Post-rollback verification

- Container healthy; `GET /api/health` returns 200.
- `GET /api/tasks` returns 200 and task objects no longer contain `can_edit` (confirms the old build is serving); the frontend bundle is the old one (no size dropdown; it is served from the image via `express.static`, and no production service worker caches it).
- Authorization: owner and `rw` share can PATCH, `ro` share gets 403 — re-run `backend/tests/integration/permissions-tasks.test.js` and `task-edit-shared-project.test.js` against the rolled-back tag.
- M2 5xx rate and M3 latency back to pre-release baseline; M1 403 count back to baseline.
- Task row count equals the snapshot from step 1.
- If step 4 ran: `npm run migration:status` shows `20261202000001-add-size-to-tasks` as down, and `PRAGMA table_info(tasks)` has no `size` column.

## 4. Risk Management

- **Feature flag: No.** The schema change is additive and the UI field is optional, so app-only rollback already gives a lossless kill switch. The riskiest part, the `getAccess` refactor, is server-side, always active, and couldn't sit behind a UI flag without keeping two authz implementations. The existing flag system is env-only with three flags (`backend/modules/feature-flags/service.js:7-14`); adding one would put dead branches into ~10 components and fall outside the ticket's scope (AGENTS.md approval gate 4).
- **Rollout recommendation: Release candidate → soak on a real-data instance → versioned GA tag, then move `latest`.** Canary and blue-green don't fit: each self-hosted install is one instance on one SQLite file. Instead:
  1. **Pre-release gates:** fix the 3 Prettier failures; run the full Playwright suite (`npm run test:ui`, not run per `task-size.verification.post.md:20`); confirm with the product owner that instance-admin `can_edit = false` is acceptable for now, or open a follow-up for the pre-existing `isAdmin` id/UID bug (risk 4); add the missing test that whole-object saves never send `size` (risk 3).
  2. **RC tag** (following the existing `v1.2.0-rc.1` pattern via `scripts/create-version.sh`), deployed to a staging/maintainer instance restored from a production-like DB with shared projects (`ro`, `rw`, project-vs-task share precedence). Ship M1, M3 and M5 first so there is a baseline.
  3. **Soak 3–7 days**, watching M1–M4 and running M7/M8 daily.
  4. **GA** as a versioned image tag; move `latest` only after the soak. Release notes tell self-hosters to back up the DB volume and how to pin the previous tag. Publish off-peak.

  Reasoning: the blast radius touches every task read (`can_edit`) and every task write (authz), and schema rollback loses data (risk 7 is False). The safest rollout is one where problems surface on a controlled instance before `latest` moves, and the default rollback is a lossless image pin.
