# KAN-18: Split TaskDetails.tsx into sub-components (refactoring plan)

Source: [KAN-18](https://epam-team-ai-adoption.atlassian.net/browse/KAN-18).

This plan refactors the 1408-line `TaskDetails.tsx` page into the seven `TaskDetails*` sub-components that KAN-18 asks for, by merging the existing presentational cards with the logic the parent holds today. Shared state goes through a `TaskDetailsContext` and a `useTaskMutation` hook. The parent ends up with zero `useEffect` calls, and the `any` types and whole-slice `useStore` subscriptions are removed. Observable behavior stays unchanged.

Decisions confirmed during planning:

- The ticket's `TaskDetails*` files are created by renaming the existing `*Card` files and merging logic from the parent into them.
- Shared plumbing goes through a React context plus a `useTaskMutation` hook.

## Stage checklist

- [ ] Stage 1: Add characterization tests for the TaskDetails page (lifecycle, mutations, recurrence and dates, header and AI) against unmodified code
- [ ] Stage 2: Extract `types.ts` and `taskDetailsLinks.ts` (with unit tests)
- [ ] Stage 3: Add `useTaskMutation` with explicit write modes (with tests); migrate parent handlers
- [ ] Stage 4: Add `TaskDetailsContext` and page-level hooks; parent has zero `useEffect`
- [ ] Stage 5: Move the overdue bubble and header actions into `TaskDetailsHeader`; drop the dead actions-menu state; type the link props
- [ ] Stage 6: `git mv` and merge the cards into `TaskDetailsSubtasks`, `TaskDetailsPeople`, `TaskDetailsTags`, `TaskDetailsAttachments` and `TaskDetailsRecurrence`; update `index.ts`
- [ ] Stage 7: Add the `TaskDetailsAI` wrapper
- [ ] Stage 8: Remove all `any` and whole-slice `useStore` usage; run tsc, lint, frontend tests and a manual smoke test

## 1. Change type and goal

- **Type:** a structural refactor of one React page that does not change behavior. It extracts components and hooks, consolidates duplicated logic, and tightens types.
- **Improves:** [frontend/components/Task/TaskDetails.tsx](../frontend/components/Task/TaskDetails.tsx) is 1408 lines today, with 14 `useEffect` calls, about 20 handlers, and 13 copies of the "update the task, re-fetch it, write it back to the store" sequence. It also has five `useStore((state: any) => …)` subscriptions to entire store slices. After the refactor, the parent is a thin shell with no `useEffect`, and each concern lives in a focused file.
- **Ticket file mapping** (all in [frontend/components/Task/TaskDetails/](../frontend/components/Task/TaskDetails/)):
  - `TaskDetailsHeader.tsx`: already exists. It takes over the overdue-bubble state, its click-outside handling, and the header actions (title, status, priority, completion toggle).
  - `TaskDetailsSubtasks.tsx`: renamed from `TaskSubtasksCard.tsx`.
  - `TaskDetailsTags.tsx`: renamed from `TaskTagsCard.tsx`, and takes over the tags update handler.
  - `TaskDetailsPeople.tsx`: renamed from `TaskAssignedToCard.tsx`, and takes over the assign handler.
  - `TaskDetailsRecurrence.tsx`: renamed from `TaskRecurrenceCard.tsx`, and reads its recurrence data from the context.
  - `TaskDetailsAttachments.tsx`: renamed from `TaskAttachmentsCard.tsx`, and reports the attachment count to the context.
  - `TaskDetailsAI.tsx`: new. It wraps [frontend/components/AI/TaskAIInsights.tsx](../frontend/components/AI/TaskAIInsights.tsx) and reads `aiAssistantEnabled` and the task's project through narrow selectors.
- **New supporting files** in the same folder:
  - `TaskDetailsContext.tsx`: the provider plus a `useTaskDetailsContext` hook that throws a typed error when used outside the provider.
  - `types.ts`: the recurrence form state, the recurrence field union, and a subtask draft type carrying the `_isNew`, `_isEdited` and `_statusChanged` flags.
  - `taskDetailsLinks.ts`: pure helpers for project, tag and area links.
  - `hooks/`: `useTaskMutation`, `useNewTaskGuard`, `useTaskLoader`, `useTaskReferenceData`, `useTaskAttachmentCount`, `useTaskSubtasks`, `useTaskRecurrence`, `useTaskDateEditing`, `useTaskHeaderActions`.
- **Out of scope:**
  - The content, project, area, due-date and defer-until cards keep their files and props. Only the parent's handlers for them move onto `useTaskMutation`.
  - [frontend/components/Task/TaskForm/TaskSubtasksSection.tsx](../frontend/components/Task/TaskForm/TaskSubtasksSection.tsx) keeps its `as any` casts because it lives outside the folder.
  - The slug logic duplicated across 18 other files is not consolidated.
  - [frontend/store/useStore.ts](../frontend/store/useStore.ts) is not edited.
  - No backend, API, i18n or copy changes. The hard-coded English strings "Assigned To" and "Failed to update assignment" stay as they are.

```mermaid
flowchart TD
    Route["App route /task/:uid"] --> Page["TaskDetails.tsx shell"]
    Page --> Guard[useNewTaskGuard]
    Page --> Loader[useTaskLoader]
    Page --> RefData[useTaskReferenceData]
    Page --> PageState["useTaskSubtasks / useTaskRecurrence / useTaskDateEditing / useTaskAttachmentCount"]
    Page --> Provider[TaskDetailsContext]
    Provider --> Header[TaskDetailsHeader]
    Provider --> AI[TaskDetailsAI]
    Provider --> Subtasks[TaskDetailsSubtasks]
    Provider --> Recurrence[TaskDetailsRecurrence]
    Provider --> Tags[TaskDetailsTags]
    Provider --> People[TaskDetailsPeople]
    Provider --> Attachments[TaskDetailsAttachments]
    Provider --> Untouched["Content / Project / Area / DueDate / DeferUntil cards (unchanged)"]
    Header --> Mutation[useTaskMutation]
    Tags --> Mutation
    People --> Mutation
    PageState --> Mutation
```

## 2. Current behavior map (from TaskDetails.tsx)

**Boundary and entry points**

- The only caller is [frontend/App.tsx](../frontend/App.tsx), through the import of `./components/Task/TaskDetails` (line 25) and the route `/task/:uid` (line 211). Webpack resolves the `.tsx` file before the folder's `index.ts`, so the folder must never gain a default export.
- Inputs: the `uid` route parameter, plus `location.state.isNew` and `location.state.from`.
- The existing `*Card` components are imported only by the parent (confirmed by grep), so renaming them is safe.

**Lifecycle effects**

- If `isNew` is set, the page clears it from the navigation state with a replace navigation.
- **Abandoned new-task cleanup.** On unmount or uid change, if the task was new and never modified, the page calls `deleteTask(uid)` and removes the task from `tasksStore`. Every mutation path sets `taskModifiedRef`, including subtask saves and the delete confirm.
- If the task is not in the store, the page fetches it, appends it to `tasks`, and shows `LoadingScreen` while loading. It shows the not-found view with a "Go to Today" button when there is no uid or the fetch fails.
- Tags and areas are loaded if they have not been loaded yet and are not currently loading.
- The attachment count is fetched for the dot on the header's Attachments pill.
- **Subtasks.** They are fetched when the task has none and has not loaded them yet, or when they disappeared after previously existing. The result is written with `{...task, subtasks}`. `pendingSubtasks` mirrors `task.subtasks`.
- **Recurrence parent and iterations.** The parent task is fetched through `recurring_parent_uid`. Next iterations are fetched for a template task, fetched through the parent for a recurring child, and cleared otherwise. The dependency arrays matter here: the iterations effect includes `task.due_date` but not `uid`.
- **Value syncs.** `editedDueDate` is re-synced from `task.due_date`, and `recurrenceForm` is re-synced from the recurrence fields. There is deliberately no equivalent sync for defer-until.
- **Overdue bubble.** It is hidden when the task stops being overdue. A document `mousedown` listener closes it unless the click lands on an element marked `data-overdue-toggle`.
- **Dead code.** The parent's `actionsMenuOpen` and `actionsMenuRef` are never set to true or attached to the DOM. The header has its own working copy.

**Mutations: shared shape and per-handler differences**

- Shared shape: guard on `task.uid`, set modified, call `updateTask`, re-fetch with `fetchTaskByUid`, write to the store, show a toast, and increment `timelineRefreshKey`.
- Store write modes differ by handler:
  - **Replace by index, only if present:** recurrence, due date, defer until, subtasks, project select, project clear, project create, status, title, content.
  - **Replace with a subtask fallback:** tags.
  - **Merge through `updateTaskInStore`:** area select, area clear, assign, priority. Priority uses `uid!` without an `if (uid)` guard.
  - **Completion toggle:** no re-fetch. It merges the response locally, writes it, and then calls `refreshRecurringSetup`.
- Error handling differs by handler:
  - Title, content, project create, tags and priority rethrow the error.
  - Defer until shows `error.message` in its toast.
  - Tags joins `error.details` into its toast.
  - Assign shows a hard-coded English error and no success toast.
- No-op guards:
  - Due date and defer until skip unchanged values.
  - Title skips empty or unchanged values.
  - Content compares trimmed text.
  - Tags compares ordered names.
  - Subtasks skip saving unless something changed, judged by length, name, status and the draft flags.
- **Validation:**
  - A due date before defer-until is rejected (end-of-day UTC comparison).
  - A past due date shows a warning toast but still saves.
  - A defer-until after the due date is rejected, except for recurring instances.
  - Changing the recurrence type to monthly defaults `month_day` to today.
  - The recurrence save payload sets fields that don't apply to the chosen type to null.
- **Delete:** a confirm dialog, then `deleteTask`, a toast, and navigation to `location.state.from` or `/today`.
- **Rendering:**
  - The pills are overview, attachments and activity. Overview content unmounts when you switch pills, but the parent-held state survives.
  - The AI block renders only when `aiAssistantEnabled` is on.
  - `canEdit` for recurrence is `!task.recurring_parent_id`.

**Flags and configuration that change behavior:** `aiAssistantEnabled`, `location.state.isNew`, `location.state.from`, `task.recurrence_type`, `task.recurring_parent_id`/`recurring_parent_uid`, and `isTaskOverdueInTodayPlan`/`isTaskPastDue`.

**Existing coverage:** only [frontend/components/Task/TaskDetails/\_\_tests\_\_/TaskContentCard.test.tsx](../frontend/components/Task/TaskDetails/__tests__/TaskContentCard.test.tsx). Nothing tests the page or the other cards, and no e2e test visits `/task/:uid`. **Every behavior above is currently uncovered.**

**Baseline:** ESLint is clean on these files and `tsc --noEmit` reports 0 errors. Note that [eslint.config.mjs](../eslint.config.mjs) sets `no-explicit-any: off` and has no `react-hooks` plugin. Lint will therefore catch neither `any` nor dependency-array drift.

## 3. Context pack

- **Will change:**
  - [frontend/components/Task/TaskDetails.tsx](../frontend/components/Task/TaskDetails.tsx)
  - the [frontend/components/Task/TaskDetails/](../frontend/components/Task/TaskDetails/) folder: `index.ts`, `TaskDetailsHeader.tsx`, the five renamed cards, and the new files listed in section 1.
- **Guards:**
  - new characterization tests under `frontend/components/Task/__tests__/`
  - the existing `TaskContentCard.test.tsx`
  - `tsc --noEmit`
  - `npm run lint`
  - `npm run frontend:test`
- **Consult only if surprised:**
  - [frontend/store/useStore.ts](../frontend/store/useStore.ts): the `TasksStore` interface at lines 58-76, `setTasks` at line 398, `updateTaskInStore` at line 611.
  - [frontend/utils/tasksService.ts](../frontend/utils/tasksService.ts)
  - [frontend/entities/Task.ts](../frontend/entities/Task.ts)
  - [frontend/entities/Tag.ts](../frontend/entities/Tag.ts)
  - `TaskSubtasksSection.tsx`
  - `TaskAIInsights.tsx`
  - [frontend/utils/dateUtils.ts](../frontend/utils/dateUtils.ts)
- **Ignore:** the backend, other pages that use similar slug code, and [frontend/components/Task/TaskHeader.tsx](../frontend/components/Task/TaskHeader.tsx), which is a different component.

## 4. Staged plan

Each stage is a separate commit, and the repo is green after each one. The gate for every stage is `tsc --noEmit`, `npm run lint` and `npm run frontend:test`, plus the extra check named in the stage.

1. **Characterization tests, with no production change.**
   - Add page-level tests next to the parent, split by concern: lifecycle, mutations, recurrence and dates, header and AI.
   - Render through a router with a `/task/:uid` route and location state, against the real Zustand store reset in `beforeEach`.
   - Mock the tasks, projects, attachments, people and AI services, plus the toast context and `react-i18next`.
   - Cover every row of the section 5 map, including that recurrence edit state survives a pill switch.
   - Gate: all new tests pass against the unmodified code.
2. **Extract pure pieces.**
   - Add `types.ts` and `taskDetailsLinks.ts`, with unit tests for the link helpers covering the uid and fallback branches.
   - Point the parent at them.
   - Gate: the standard checks.
3. **Add `useTaskMutation`.**
   - Explicit store-write modes: replace if present, replace with a subtask fallback, and merge through `updateTaskInStore`.
   - Per-call options for the success toast, the error toast, error-detail formatting and rethrow.
   - It always marks the task modified and bumps the timeline key.
   - Add unit tests for the hook.
   - Migrate the parent's handlers one write mode at a time.
   - Gate: the characterization tests stay green, and the handler-level assertions on store contents still hold.
4. **Context and page-level hooks.**
   - Add `TaskDetailsContext` and move effects into these hooks: `useNewTaskGuard`, `useTaskLoader`, `useTaskReferenceData`, `useTaskAttachmentCount`, `useTaskSubtasks`, `useTaskRecurrence` and `useTaskDateEditing`.
   - Copy every dependency array verbatim.
   - The parent calls the hooks before any early return and provides their values through the context.
   - Gate: the standard checks, and a search for `useEffect` in `TaskDetails.tsx` returns nothing.
5. **Header.**
   - Move the overdue-bubble state, its reset, and the click-outside listener into `TaskDetailsHeader`.
   - Add `useTaskHeaderActions` for title, status, priority and completion toggle. It uses the context's `refreshRecurringSetup`.
   - Delete the dead `actionsMenuOpen`/`actionsMenuRef` code from the parent.
   - Type `getProjectLink` and `getTagLink` with `Project` and `Tag`.
   - Gate: the standard checks, plus the overdue-bubble tests.
6. **Rename and merge the cards, one per commit.**
   - Order: Subtasks, People, Tags, Attachments, Recurrence.
   - Use `git mv` to keep file history.
   - Update `index.ts` without adding a default export.
   - Move each card's stateless handlers in (tags update, assign) and read context or narrow store selectors.
   - Replace `any` with `Tag` and the recurrence field union.
   - Gate: the standard checks, run after each card.
7. **Add `TaskDetailsAI`.**
   - It forwards the ref to `TaskAIInsights`.
   - It returns nothing when AI is disabled.
   - It keeps the wrapper spacing classes.
   - The parent keeps `aiInsightsRef` and the active state (refs and state only, no effects) and passes them to the header and the AI section.
   - Gate: the AI tests.
8. **Typing and store sweep.**
   - No `: any` or `as any` in the parent or the folder, apart from the existing test mock.
   - Every `useStore` call uses an inferred, narrow selector with no whole-slice subscriptions.
   - Async handlers read `useStore.getState()` at write time.
   - Gate: the standard checks, a search for `any` returning nothing in scope, and a manual smoke test with `npm start` across all three pills, a recurring task, and a new-task abandon flow.

## 5. Behavior verification map

- **Load and not-found:**
  - The task is fetched and appended when missing.
  - No fetch happens when the task is already in the store.
  - A failed fetch shows the not-found view, and the button navigates to `/today`.
  - An extra test asserts a single fetch while the store changes.
- **New-task guard:**
  - Navigation state is cleared.
  - Unmounting without changes deletes the task and removes it from the store.
  - Unmounting after any mutation (title, subtasks save, delete confirm) does not delete it.
  - Unmounting a task that was not new does nothing.
- **Reference data:** tags and areas load once and are not reloaded when already loaded.
- **Attachment dot:** the count is fetched on mount. The dot appears without visiting the tab and updates after an upload or delete in the tab.
- **Subtasks:**
  - Initial fetch when the task has none, and a re-fetch when they disappear.
  - Unchanged lists are not saved.
  - A failed save reverts the pending list and shows the error toast.
- **Recurrence:**
  - Iterations for a template task, through the parent for a child, and empty otherwise.
  - The monthly type defaults the month day.
  - The save payload sets non-applicable fields to null.
  - Cancel resets the form.
  - Edit state survives a pill switch.
  - The form re-syncs when task fields change.
- **Dates:**
  - Unchanged values are a no-op.
  - Due before defer is rejected.
  - A past due date warns and still saves.
  - Defer after due is rejected, except for a recurring child.
  - The defer error toast uses `error.message`.
  - A failure resets the edited value.
- **Store write modes:**
  - Replace handlers swap the task object.
  - Merge handlers (area, assign, priority) keep the existing subtasks.
  - Tags falls back to the existing subtasks.
  - The completion toggle makes no re-fetch call and refreshes the iterations.
- **Errors:**
  - Title, content, project create, tags and priority reject back to the caller.
  - The other handlers swallow the error.
  - The tags toast joins `details`.
  - Assign shows its English error and no success toast.
- **Timeline:** the refresh key increments after each successful mutation (assert through a mocked `TaskTimeline` prop).
- **Overdue bubble:**
  - The toggle opens and closes it.
  - Clicking outside closes it, and clicking a `data-overdue-toggle` element does not.
  - It is hidden when the task stops being overdue.
- **AI:**
  - Nothing renders when the flag is off.
  - The header button activates the insights.
  - The project prop resolves from `project_id`.
- **Delete:** confirm, then delete and navigate to `from` or `/today`. Cancel closes the dialog.
- **Cannot be verified by unit tests:**
  - Exact visual layout and CSS. This needs the manual smoke test or an optional screenshot review.
  - Timing of real concurrent network races.

## 6. Risks and assumptions

**Risks, highest first**

1. **Effect dependency drift** changes fetch timing or causes loops, and no lint rule guards it.
   - Mitigation: copy dependency arrays verbatim, and make tests assert service call counts.
2. **Abandoned-task cleanup regresses**, which means lost tasks or orphaned tasks.
   - Mitigation: `useTaskMutation` always marks the task modified, and dedicated tests cover the modified, unmodified and not-new paths, including subtasks and delete.
3. **State lifetime changes on pill switch.**
   - Mitigation: all state the parent holds today stays page-level, through hooks and the context. Only state that already lived in cards stays in cards. A test pins that recurrence edits persist.
4. **Store-write semantics get mixed up** when 13 copies collapse into one helper.
   - Mitigation: each handler passes an explicit write mode, and tests assert subtask preservation for each mode.
5. **Narrow selectors change how often effects re-run.** The loader currently depends on the identity of the whole `tasksStore` object.
   - Mitigation: the `!task` guard, plus the single-fetch test.
6. **Module resolution:** a default export added to `index.ts` could hijack the App import.
   - Mitigation: named exports only, and a check in review.

**Assumptions to confirm**

- Moving effects into custom hooks that the parent calls satisfies "remove useEffect from parent", read literally as zero `useEffect` calls in `TaskDetails.tsx`. Effects inside child components stay.
- "Fix useStore usage" means inferred, narrow selectors, no whole-slice subscriptions, and `getState()` at write time in async handlers. The last part closes a stale-snapshot overwrite race, which is a theoretical behavior difference.
- `StoreState` stays unexported, because inference from `create<StoreState>` is enough.
- Deleting the parent's dead actions-menu state is acceptable.
- No new Playwright e2e test is required. Unit-level characterization tests plus the manual smoke test are enough. Raise it if an e2e flow for `/task/:uid` is wanted.

**Rollback:** each stage is one commit and the renames use `git mv`, so reverting the latest stage commit restores a green state. Stage 1 tests are independent and stay useful even if the refactor is abandoned.
