import { runInThisContext } from 'vm';
import { act, fireEvent, screen, within } from '@testing-library/react';
import {
    buildTask,
    flushPromises,
    getStoreTask,
    getTimelineRefreshKey,
    rejectOnNextTick,
    renderAndWaitForTask,
    resetTaskDetailsMocks,
    resolveOnNextTick,
    seedStore,
    TASK_UID,
} from './taskDetailsTestUtils';
import {
    capturedProps,
    projectsServiceMock,
    tasksServiceMock,
    toastMock,
} from './taskDetailsMocks';
import { useStore } from '../../../store/useStore';
import { Task } from '../../../entities/Task';
import { Project } from '../../../entities/Project';
import { Area } from '../../../entities/Area';

jest.mock(
    'react-i18next',
    () => jest.requireActual('./taskDetailsMocks').i18nModule
);
jest.mock(
    '../../../i18n',
    () => jest.requireActual('./taskDetailsMocks').appI18nModule
);
jest.mock(
    '../../Shared/ToastContext',
    () => jest.requireActual('./taskDetailsMocks').toastContextModule
);
jest.mock(
    '../../../utils/tasksService',
    () => jest.requireActual('./taskDetailsMocks').tasksServiceModule
);
jest.mock(
    '../../../utils/projectsService',
    () => jest.requireActual('./taskDetailsMocks').projectsServiceModule
);
jest.mock('../../../utils/attachmentsService', () =>
    jest.requireActual('./taskDetailsMocks').createAttachmentsServiceModule()
);
jest.mock(
    '../../../utils/peopleService',
    () => jest.requireActual('./taskDetailsMocks').peopleServiceModule
);
jest.mock(
    '../../../utils/tagsService',
    () => jest.requireActual('./taskDetailsMocks').tagsServiceModule
);
jest.mock(
    '../../../utils/areasService',
    () => jest.requireActual('./taskDetailsMocks').areasServiceModule
);
jest.mock(
    '../../../utils/profileService',
    () => jest.requireActual('./taskDetailsMocks').profileServiceModule
);
jest.mock(
    '../TaskTimeline',
    () => jest.requireActual('./taskDetailsMocks').taskTimelineModule
);
jest.mock(
    '../../AI/TaskAIInsights',
    () => jest.requireActual('./taskDetailsMocks').taskAIInsightsModule
);
jest.mock(
    '../TaskStatusControl',
    () => jest.requireActual('./taskDetailsMocks').taskStatusControlModule
);
jest.mock(
    '../TaskForm/TaskSubtasksSection',
    () => jest.requireActual('./taskDetailsMocks').taskSubtasksSectionModule
);
jest.mock(
    '../../Tag/TagInput',
    () => jest.requireActual('./taskDetailsMocks').tagInputModule
);
jest.mock(
    '../../Shared/PersonDropdown',
    () => jest.requireActual('./taskDetailsMocks').personDropdownModule
);
jest.mock(
    '../TaskForm/TaskRecurrenceSection',
    () => jest.requireActual('./taskDetailsMocks').taskRecurrenceSectionModule
);
jest.mock(
    '../TaskDetails/TaskContentCard',
    () => jest.requireActual('./taskDetailsMocks').taskContentCardModule
);
jest.mock(
    '../TaskDetails/TaskProjectCard',
    () => jest.requireActual('./taskDetailsMocks').taskProjectCardModule
);
jest.mock(
    '../TaskDetails/TaskAreaCard',
    () => jest.requireActual('./taskDetailsMocks').taskAreaCardModule
);
jest.mock(
    '../TaskDetails/TaskDueDateCard',
    () => jest.requireActual('./taskDetailsMocks').taskDueDateCardModule
);
jest.mock(
    '../TaskDetails/TaskDeferUntilCard',
    () => jest.requireActual('./taskDetailsMocks').taskDeferUntilCardModule
);

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** Field only the seeded store task has, so replace vs merge writes differ. */
const STORE_ONLY_MARKER = 'store-only marker';

const existingSubtask = buildTask({
    id: 2,
    uid: 'subtask-uid-1',
    name: 'Existing subtask',
    parent_task_id: 1,
});

const garden: Project = { id: 7, uid: 'project-7', name: 'Garden' };
const work: Area = { id: 3, uid: 'area-3', name: 'Work' };

/** Store task with subtasks (no subtask fetch on mount) and a marker field. */
const buildStoreTask = (overrides: Partial<Task> = {}): Task =>
    buildTask({
        original_name: STORE_ONLY_MARKER,
        subtasks: [existingSubtask],
        ...overrides,
    });

/**
 * Re-fetched task with no `subtasks` key and no marker, for the handlers that
 * fall back to or merge with the store task's subtasks. A replace-by-index
 * write of such a task makes the page re-render forever (`task.subtasks ||
 * []` is a new array each render and feeds the pendingSubtasks effect), so
 * replace handlers use `buildReplacementTask` instead.
 */
const buildRefetchedTask = (overrides: Partial<Task> = {}): Task => {
    const refetched = buildTask(overrides);
    delete refetched.subtasks;
    return refetched;
};

const serverSubtask = buildTask({
    id: 4,
    uid: 'subtask-uid-server',
    name: 'Server subtask',
});

/** Re-fetched task with its own subtasks and no marker. */
const buildReplacementTask = (overrides: Partial<Task> = {}): Task =>
    buildTask({ subtasks: [serverSubtask], ...overrides });

// ---------------------------------------------------------------------------
// Local helpers
// ---------------------------------------------------------------------------

let stopRecordingWrites: (() => void) | undefined;
let stopCapturingRejections: (() => void) | undefined;

/** Records the page task object after every write to `tasksStore.tasks`. */
const recordTaskWrites = (): Array<Task | undefined> => {
    const writes: Array<Task | undefined> = [];
    stopRecordingWrites = useStore.subscribe((state, prevState) => {
        if (state.tasksStore.tasks !== prevState.tasksStore.tasks) {
            writes.push(
                state.tasksStore.tasks.find((task) => task.uid === TASK_UID)
            );
        }
    });
    return writes;
};

/**
 * The real header and tags card call the page handler from a click or keydown
 * without catching, so a rethrown error surfaces as an unhandled rejection.
 * jest-circus fails the test on those through listeners on the real Node
 * process (the sandbox `process` is a copy that never sees the event), so this
 * swaps them for a collector until the test ends. Collected reasons prove the
 * page rejected back to its caller.
 */
const captureUnhandledRejections = (): unknown[] => {
    const nodeProcess: NodeJS.Process = runInThisContext('process');
    const jestListeners = nodeProcess.listeners('unhandledRejection');
    const reasons: unknown[] = [];
    const handleRejection = (reason: unknown) => {
        reasons.push(reason);
    };
    nodeProcess.removeAllListeners('unhandledRejection');
    nodeProcess.on('unhandledRejection', handleRejection);
    stopCapturingRejections = () => {
        nodeProcess.off('unhandledRejection', handleRejection);
        jestListeners.forEach((listener) =>
            nodeProcess.on('unhandledRejection', listener)
        );
    };
    return reasons;
};

/** Invokes a stub callback inside act and returns what it threw, if anything. */
const callStub = async (invoke: () => unknown): Promise<unknown> => {
    let caught: unknown;
    await act(async () => {
        try {
            await invoke();
        } catch (error) {
            caught = error;
        }
    });
    await flushPromises();
    return caught;
};

const openActivityPill = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Activity' }));
    await screen.findByTestId('stub-TaskTimeline');
};

const editTitle = async (value: string, currentName = 'Test task') => {
    fireEvent.click(screen.getByRole('heading', { name: currentName }));
    const input = screen.getByPlaceholderText('Enter task title');
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await flushPromises();
};

const selectPriority = async (currentLabel: string, optionLabel: string) => {
    fireEvent.click(screen.getByRole('button', { name: currentLabel }));
    fireEvent.click(screen.getByRole('button', { name: optionLabel }));
    await flushPromises();
};

const clickHeaderButton = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
    await flushPromises();
};

const getTagsSaveButton = () =>
    within(screen.getByTestId('stub-TagInput').parentElement!).getByRole(
        'button',
        { name: 'Save' }
    );

/** Opens the real tags card editor, sets the tag names and clicks Save. */
const saveTags = async (openEditor: () => void, names: string[]) => {
    openEditor();
    act(() => {
        capturedProps.TagInput.onTagsChange(names);
    });
    fireEvent.click(getTagsSaveButton());
    await flushPromises();
};

const openTagsEditorFromEmptyState = () =>
    fireEvent.click(screen.getByText('Add tags'));

const openTagsEditorFromTagRow = (tagName: string) => () =>
    fireEvent.click(screen.getByRole('button', { name: tagName }));

const getProjects = (): Project[] => useStore.getState().projectsStore.projects;

const mockRefetch = (refetched: Task) =>
    tasksServiceMock.fetchTaskByUid.mockImplementation(
        resolveOnNextTick(refetched)
    );

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('TaskDetails mutations', () => {
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
        resetTaskDetailsMocks();
        consoleErrorSpy = jest
            .spyOn(console, 'error')
            .mockImplementation(() => undefined);
    });

    afterEach(() => {
        stopRecordingWrites?.();
        stopRecordingWrites = undefined;
        stopCapturingRejections?.();
        stopCapturingRejections = undefined;
        consoleErrorSpy.mockRestore();
    });

    describe('replace-by-index handlers', () => {
        interface ReplaceCase {
            label: string;
            storeOverrides?: Partial<Task>;
            refetchedOverrides: Partial<Task>;
            run: () => Promise<unknown>;
            expectedPayload: Partial<Task>;
            successToast: string;
        }

        const replaceCases: ReplaceCase[] = [
            {
                label: 'project select',
                refetchedOverrides: { project_id: 7 },
                run: () =>
                    callStub(() =>
                        capturedProps.TaskProjectCard.onProjectSelect(garden)
                    ),
                expectedPayload: { project_id: 7 },
                successToast: 'Project updated successfully',
            },
            {
                label: 'project clear',
                storeOverrides: { project_id: 7 },
                refetchedOverrides: {},
                run: () =>
                    callStub(() =>
                        capturedProps.TaskProjectCard.onProjectClear()
                    ),
                expectedPayload: { project_id: null as unknown as number },
                successToast: 'Project cleared successfully',
            },
            {
                label: 'project create',
                refetchedOverrides: { project_id: 99 },
                run: () =>
                    callStub(() =>
                        capturedProps.TaskProjectCard.onProjectCreate('Launch')
                    ),
                expectedPayload: { project_id: 99 },
                successToast: 'Project created and assigned',
            },
            {
                label: 'status',
                refetchedOverrides: { status: 'in_progress' },
                run: () => clickHeaderButton('stub-set-status-in-progress'),
                expectedPayload: { status: 1 },
                successToast: 'Status updated successfully',
            },
            {
                label: 'title',
                refetchedOverrides: { name: 'Renamed task' },
                run: () => editTitle('  Renamed task  '),
                expectedPayload: { name: 'Renamed task' },
                successToast: 'Task title updated successfully',
            },
            {
                label: 'content',
                refetchedOverrides: { note: 'Fresh note' },
                run: () =>
                    callStub(() =>
                        capturedProps.TaskContentCard.onUpdate('  Fresh note  ')
                    ),
                expectedPayload: { note: 'Fresh note' },
                successToast: 'Task content updated successfully',
            },
        ];

        it.each(replaceCases)(
            '$label sends $expectedPayload, writes the re-fetched task as-is, toasts and bumps the timeline',
            async ({
                storeOverrides,
                refetchedOverrides,
                run,
                expectedPayload,
                successToast,
            }) => {
                // Arrange
                seedStore({
                    tasks: [buildStoreTask(storeOverrides)],
                    projects: [garden],
                });
                await renderAndWaitForTask();
                const refetched = buildReplacementTask(refetchedOverrides);
                mockRefetch(refetched);
                const writes = recordTaskWrites();

                // Act
                const caught = await run();

                // Assert
                expect(caught).toBeUndefined();
                expect(tasksServiceMock.updateTask).toHaveBeenCalledTimes(1);
                expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(
                    TASK_UID,
                    expectedPayload
                );
                expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledWith(
                    TASK_UID
                );
                expect(writes).toHaveLength(1);
                expect(writes[0]).toBe(refetched);
                expect(writes[0]?.original_name).toBeUndefined();
                expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                    successToast
                );
                expect(toastMock.showErrorToast).not.toHaveBeenCalled();
                await openActivityPill();
                expect(getTimelineRefreshKey()).toBe(1);
            }
        );

        it('re-fetches subtasks after a replace write empties them', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()], projects: [garden] });
            await renderAndWaitForTask();
            const refetched = buildTask({ project_id: 7, subtasks: [] });
            mockRefetch(refetched);
            const freshSubtask = buildTask({
                id: 3,
                uid: 'subtask-uid-2',
                name: 'Fresh subtask',
            });
            tasksServiceMock.fetchSubtasks.mockImplementation(
                resolveOnNextTick([freshSubtask])
            );

            // Act
            await callStub(() =>
                capturedProps.TaskProjectCard.onProjectSelect(garden)
            );

            // Assert
            expect(tasksServiceMock.fetchSubtasks).toHaveBeenCalledTimes(1);
            expect(tasksServiceMock.fetchSubtasks).toHaveBeenCalledWith(
                TASK_UID
            );
            expect(getStoreTask()).toEqual({
                ...refetched,
                subtasks: [freshSubtask],
            });
        });

        it('project create adds the new project to the store before assigning it', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()], projects: [garden] });
            await renderAndWaitForTask();

            // Act
            await callStub(() =>
                capturedProps.TaskProjectCard.onProjectCreate('Launch')
            );

            // Assert
            expect(projectsServiceMock.createProject).toHaveBeenCalledWith({
                name: 'Launch',
            });
            expect(getProjects()).toEqual([
                garden,
                { id: 99, uid: 'project-new', name: 'Launch' },
            ]);
            expect(
                projectsServiceMock.createProject.mock.invocationCallOrder[0]
            ).toBeLessThan(
                tasksServiceMock.updateTask.mock.invocationCallOrder[0]
            );
        });
    });

    describe('tags (replace with subtask fallback)', () => {
        it('sends tag names, writes the re-fetched task with the existing subtasks, toasts and bumps the timeline', async () => {
            // Arrange
            const storeTask = buildStoreTask();
            seedStore({ tasks: [storeTask] });
            await renderAndWaitForTask();
            const refetched = buildRefetchedTask({
                tags: [
                    { id: 1, name: 'alpha' },
                    { id: 2, name: 'beta' },
                ],
            });
            mockRefetch(refetched);
            const writes = recordTaskWrites();

            // Act
            await saveTags(openTagsEditorFromEmptyState, ['alpha', 'beta']);

            // Assert
            expect(tasksServiceMock.updateTask).toHaveBeenCalledTimes(1);
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                tags: [{ name: 'alpha' }, { name: 'beta' }],
            });
            expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledWith(
                TASK_UID
            );
            expect(writes[0]).toEqual({
                ...refetched,
                subtasks: storeTask.subtasks,
            });
            expect(writes[0]?.original_name).toBeUndefined();
            expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                'Tags updated successfully'
            );
            expect(toastMock.showErrorToast).not.toHaveBeenCalled();
            expect(
                screen.queryByTestId('stub-TagInput')
            ).not.toBeInTheDocument();
            await openActivityPill();
            expect(getTimelineRefreshKey()).toBe(1);
        });

        it('keeps the re-fetched subtasks when the server returns them', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()] });
            await renderAndWaitForTask();
            mockRefetch(
                buildTask({
                    tags: [{ id: 1, name: 'alpha' }],
                    subtasks: [serverSubtask],
                })
            );
            const writes = recordTaskWrites();

            // Act
            await saveTags(openTagsEditorFromEmptyState, ['alpha']);

            // Assert
            expect(writes[0]?.subtasks).toEqual([serverSubtask]);
        });

        it('treats a reordering of the same tags as a change', async () => {
            // Arrange
            seedStore({
                tasks: [
                    buildStoreTask({
                        tags: [
                            { id: 1, name: 'alpha' },
                            { id: 2, name: 'beta' },
                        ],
                    }),
                ],
            });
            await renderAndWaitForTask();

            // Act
            await saveTags(openTagsEditorFromTagRow('alpha'), [
                'beta',
                'alpha',
            ]);

            // Assert
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                tags: [{ name: 'beta' }, { name: 'alpha' }],
            });
        });

        it('does not call updateTask when the ordered tag names are unchanged', async () => {
            // Arrange
            seedStore({
                tasks: [
                    buildStoreTask({
                        tags: [
                            { id: 1, name: 'alpha' },
                            { id: 2, name: 'beta' },
                        ],
                    }),
                ],
            });
            await renderAndWaitForTask();

            // Act
            await saveTags(openTagsEditorFromTagRow('alpha'), [
                'alpha',
                'beta',
            ]);

            // Assert
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(
                screen.queryByTestId('stub-TagInput')
            ).not.toBeInTheDocument();
        });

        it.each([
            {
                label: 'joins a non-empty details array with ". "',
                error: Object.assign(new Error('Validation failed'), {
                    details: ['Tag A is invalid', 'Tag B is invalid'],
                }),
                expectedToast: 'Tag A is invalid. Tag B is invalid',
            },
            {
                label: 'falls back to error.message when details is empty',
                error: Object.assign(new Error('Server said no'), {
                    details: [],
                }),
                expectedToast: 'Server said no',
            },
            {
                label: "falls back to 'Failed to update tags' without a message",
                error: new Error(''),
                expectedToast: 'Failed to update tags',
            },
        ])(
            'on failure $label, rejects to the card and keeps the editor open',
            async ({ error, expectedToast }) => {
                // Arrange
                seedStore({ tasks: [buildStoreTask()] });
                await renderAndWaitForTask();
                tasksServiceMock.updateTask.mockImplementation(
                    rejectOnNextTick(error)
                );
                const rejections = captureUnhandledRejections();
                const writes = recordTaskWrites();

                // Act
                await saveTags(openTagsEditorFromEmptyState, ['alpha']);

                // Assert
                expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                    expectedToast
                );
                expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
                expect(rejections).toContain(error);
                expect(getTagsSaveButton()).toBeInTheDocument();
                expect(writes).toHaveLength(0);
                await openActivityPill();
                expect(getTimelineRefreshKey()).toBe(0);
            }
        );
    });

    describe('merge handlers (updateTaskInStore)', () => {
        interface MergeCase {
            label: string;
            storeOverrides?: Partial<Task>;
            refetchedOverrides: Partial<Task>;
            run: () => Promise<unknown>;
            expectedPayload: Partial<Task>;
            successToast: string | null;
            expectedTimelineKey: number;
        }

        const mergeCases: MergeCase[] = [
            {
                label: 'area select',
                refetchedOverrides: { area_id: 3 },
                run: () =>
                    callStub(() =>
                        capturedProps.TaskAreaCard.onAreaSelect(work)
                    ),
                expectedPayload: { area_id: 3 },
                successToast: 'Area updated successfully',
                expectedTimelineKey: 1,
            },
            {
                label: 'area clear',
                storeOverrides: { area_id: 3 },
                refetchedOverrides: { area_id: undefined },
                run: () =>
                    callStub(() => capturedProps.TaskAreaCard.onAreaClear()),
                expectedPayload: { area_id: null as unknown as number },
                successToast: 'Area cleared successfully',
                expectedTimelineKey: 1,
            },
            {
                label: 'priority',
                refetchedOverrides: { priority: 'low' },
                run: () => selectPriority('None', 'Low'),
                expectedPayload: { priority: 'low' },
                successToast: 'Priority updated successfully',
                expectedTimelineKey: 1,
            },
            {
                label: 'assign',
                refetchedOverrides: { assigned_to: 'person-1' },
                run: () =>
                    callStub(() =>
                        capturedProps.PersonDropdown.onChange('person-1')
                    ),
                expectedPayload: { assigned_to: 'person-1' },
                successToast: null,
                expectedTimelineKey: 0,
            },
        ];

        it.each(mergeCases)(
            '$label sends $expectedPayload and merges the re-fetched task, keeping existing subtasks and store-only fields',
            async ({
                storeOverrides,
                refetchedOverrides,
                run,
                expectedPayload,
                successToast,
                expectedTimelineKey,
            }) => {
                // Arrange
                const storeTask = buildStoreTask(storeOverrides);
                seedStore({ tasks: [storeTask], areas: [work] });
                await renderAndWaitForTask();
                const refetched = buildRefetchedTask(refetchedOverrides);
                mockRefetch(refetched);
                const writes = recordTaskWrites();

                // Act
                const caught = await run();

                // Assert
                expect(caught).toBeUndefined();
                expect(tasksServiceMock.updateTask).toHaveBeenCalledTimes(1);
                expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(
                    TASK_UID,
                    expectedPayload
                );
                expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledWith(
                    TASK_UID
                );
                expect(writes[0]).toEqual({
                    ...storeTask,
                    ...refetched,
                    subtasks: storeTask.subtasks,
                });
                expect(writes[0]?.original_name).toBe(STORE_ONLY_MARKER);
                expect(writes[0]?.subtasks).toBe(storeTask.subtasks);
                expect(tasksServiceMock.fetchSubtasks).not.toHaveBeenCalled();
                if (successToast) {
                    expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                        successToast
                    );
                } else {
                    expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
                }
                expect(toastMock.showErrorToast).not.toHaveBeenCalled();
                await openActivityPill();
                expect(getTimelineRefreshKey()).toBe(expectedTimelineKey);
            }
        );
    });

    describe('completion toggle', () => {
        const completedResponse = {
            status: 'done',
            completed_at: '2026-12-03T10:00:00.000Z',
        };

        it('merges the toggle response locally without re-fetching, toasts and bumps the timeline', async () => {
            // Arrange
            const storeTask = buildStoreTask();
            seedStore({ tasks: [storeTask] });
            await renderAndWaitForTask();
            tasksServiceMock.toggleTaskCompletion.mockImplementation(
                resolveOnNextTick(completedResponse)
            );
            const writes = recordTaskWrites();

            // Act
            await clickHeaderButton('stub-toggle-completion');

            // Assert
            expect(tasksServiceMock.toggleTaskCompletion).toHaveBeenCalledTimes(
                1
            );
            const [toggledUid, toggledTask] =
                tasksServiceMock.toggleTaskCompletion.mock.calls[0];
            expect(toggledUid).toBe(TASK_UID);
            expect(toggledTask).toBe(storeTask);
            expect(tasksServiceMock.fetchTaskByUid).not.toHaveBeenCalled();
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(writes[0]).toEqual({
                ...storeTask,
                ...completedResponse,
                subtasks: storeTask.subtasks,
            });
            expect(
                tasksServiceMock.fetchTaskNextIterations
            ).not.toHaveBeenCalled();
            expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                'Status updated successfully'
            );
            expect(toastMock.showErrorToast).not.toHaveBeenCalled();
            await openActivityPill();
            expect(getTimelineRefreshKey()).toBe(1);
        });

        it('prefers subtasks returned by the toggle response', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()] });
            await renderAndWaitForTask();
            tasksServiceMock.toggleTaskCompletion.mockImplementation(
                resolveOnNextTick({
                    ...completedResponse,
                    subtasks: [serverSubtask],
                })
            );
            const writes = recordTaskWrites();

            // Act
            await clickHeaderButton('stub-toggle-completion');

            // Assert
            expect(writes[0]?.subtasks).toEqual([serverSubtask]);
        });

        it('refreshes next iterations for a recurring template task', async () => {
            // Arrange
            seedStore({
                tasks: [buildStoreTask({ recurrence_type: 'daily' })],
            });
            await renderAndWaitForTask();
            expect(
                tasksServiceMock.fetchTaskNextIterations
            ).toHaveBeenCalledTimes(1);
            tasksServiceMock.toggleTaskCompletion.mockImplementation(
                resolveOnNextTick(completedResponse)
            );

            // Act
            await clickHeaderButton('stub-toggle-completion');

            // Assert
            expect(
                tasksServiceMock.fetchTaskNextIterations
            ).toHaveBeenCalledTimes(2);
            expect(
                tasksServiceMock.fetchTaskNextIterations
            ).toHaveBeenLastCalledWith(TASK_UID);
            expect(tasksServiceMock.fetchTaskByUid).not.toHaveBeenCalled();
        });
    });

    describe('errors swallowed by the page', () => {
        const updateTaskFails = (error: Error) =>
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(error)
            );

        interface SwallowCase {
            label: string;
            storeOverrides?: Partial<Task>;
            fail: (error: Error) => void;
            run: () => Promise<unknown>;
            errorToast: string;
        }

        const swallowCases: SwallowCase[] = [
            {
                label: 'project select',
                fail: updateTaskFails,
                run: () =>
                    callStub(() =>
                        capturedProps.TaskProjectCard.onProjectSelect(garden)
                    ),
                errorToast: 'Failed to update project',
            },
            {
                label: 'project clear',
                storeOverrides: { project_id: 7 },
                fail: updateTaskFails,
                run: () =>
                    callStub(() =>
                        capturedProps.TaskProjectCard.onProjectClear()
                    ),
                errorToast: 'Failed to clear project',
            },
            {
                label: 'area select',
                fail: updateTaskFails,
                run: () =>
                    callStub(() =>
                        capturedProps.TaskAreaCard.onAreaSelect(work)
                    ),
                errorToast: 'Failed to update area',
            },
            {
                label: 'area clear',
                storeOverrides: { area_id: 3 },
                fail: updateTaskFails,
                run: () =>
                    callStub(() => capturedProps.TaskAreaCard.onAreaClear()),
                errorToast: 'Failed to clear area',
            },
            {
                label: 'status',
                fail: updateTaskFails,
                run: () => clickHeaderButton('stub-set-status-in-progress'),
                errorToast: 'Failed to update status',
            },
            {
                label: 'assign',
                fail: updateTaskFails,
                run: () =>
                    callStub(() =>
                        capturedProps.PersonDropdown.onChange('person-1')
                    ),
                errorToast: 'Failed to update assignment',
            },
            {
                label: 'completion toggle',
                fail: (error) =>
                    tasksServiceMock.toggleTaskCompletion.mockImplementation(
                        rejectOnNextTick(error)
                    ),
                run: () => clickHeaderButton('stub-toggle-completion'),
                errorToast: 'Failed to update status',
            },
        ];

        it.each(swallowCases)(
            '$label resolves, shows "$errorToast" and leaves the store and timeline untouched',
            async ({ storeOverrides, fail, run, errorToast }) => {
                // Arrange
                const storeTask = buildStoreTask(storeOverrides);
                seedStore({
                    tasks: [storeTask],
                    projects: [garden],
                    areas: [work],
                });
                await renderAndWaitForTask();
                const error = new Error('Network down');
                fail(error);
                const rejections = captureUnhandledRejections();
                const writes = recordTaskWrites();

                // Act
                const caught = await run();

                // Assert
                expect(caught).toBeUndefined();
                expect(rejections).toHaveLength(0);
                expect(toastMock.showErrorToast).toHaveBeenCalledTimes(1);
                expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                    errorToast
                );
                expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
                expect(writes).toHaveLength(0);
                expect(getStoreTask()).toBe(storeTask);
                await openActivityPill();
                expect(getTimelineRefreshKey()).toBe(0);
            }
        );
    });

    describe('errors rejected back to the caller', () => {
        it('content rejects to the content card with the original error', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()] });
            await renderAndWaitForTask();
            const error = new Error('Network down');
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(error)
            );
            const writes = recordTaskWrites();

            // Act
            const caught = await callStub(() =>
                capturedProps.TaskContentCard.onUpdate('New note')
            );

            // Assert
            expect(caught).toBe(error);
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to update task content'
            );
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(writes).toHaveLength(0);
            await openActivityPill();
            expect(getTimelineRefreshKey()).toBe(0);
        });

        it('project create rejects when createProject fails and assigns nothing', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()], projects: [garden] });
            await renderAndWaitForTask();
            const error = new Error('Duplicate project');
            projectsServiceMock.createProject.mockImplementation(
                rejectOnNextTick(error)
            );

            // Act
            const caught = await callStub(() =>
                capturedProps.TaskProjectCard.onProjectCreate('Launch')
            );

            // Assert
            expect(caught).toBe(error);
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to create project'
            );
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(getProjects()).toEqual([garden]);
            await openActivityPill();
            expect(getTimelineRefreshKey()).toBe(0);
        });

        it('project create rejects when the assignment fails but keeps the created project in the store', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()], projects: [garden] });
            await renderAndWaitForTask();
            const error = new Error('Network down');
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(error)
            );

            // Act
            const caught = await callStub(() =>
                capturedProps.TaskProjectCard.onProjectCreate('Launch')
            );

            // Assert
            expect(caught).toBe(error);
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to create project'
            );
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(getProjects()).toEqual([
                garden,
                { id: 99, uid: 'project-new', name: 'Launch' },
            ]);
        });

        it('title rejects to the header, which stays in edit mode', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()] });
            await renderAndWaitForTask();
            const error = new Error('Network down');
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(error)
            );
            const rejections = captureUnhandledRejections();
            const writes = recordTaskWrites();

            // Act
            await editTitle('Renamed task');

            // Assert
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to update task title'
            );
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(rejections).toContain(error);
            expect(screen.getByPlaceholderText('Enter task title')).toHaveValue(
                'Renamed task'
            );
            expect(writes).toHaveLength(0);
        });

        it('priority rejects to the header', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()] });
            await renderAndWaitForTask();
            const error = new Error('Network down');
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(error)
            );
            const rejections = captureUnhandledRejections();
            const writes = recordTaskWrites();

            // Act
            await selectPriority('None', 'High');

            // Assert
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                priority: 'high',
            });
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to update priority'
            );
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(rejections).toContain(error);
            expect(writes).toHaveLength(0);
            await openActivityPill();
            expect(getTimelineRefreshKey()).toBe(0);
        });
    });

    describe('no-op guards', () => {
        it('does not call updateTask for a whitespace-only title', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()] });
            await renderAndWaitForTask();

            // Act
            await editTitle('   ');

            // Assert
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
        });

        it('does not call updateTask when the trimmed title equals the current name', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()] });
            await renderAndWaitForTask();

            // Act
            await editTitle('  Test task  ');

            // Assert
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            await openActivityPill();
            expect(getTimelineRefreshKey()).toBe(0);
        });

        it.each([
            {
                label: 'equals the current note',
                note: 'Same note',
                input: '  Same note  ',
            },
            { label: 'is blank and the note is empty', note: '', input: '   ' },
        ])(
            'does not call updateTask when the trimmed content $label',
            async ({ note, input }) => {
                // Arrange
                seedStore({ tasks: [buildStoreTask({ note })] });
                await renderAndWaitForTask();

                // Act
                const caught = await callStub(() =>
                    capturedProps.TaskContentCard.onUpdate(input)
                );

                // Assert
                expect(caught).toBeUndefined();
                expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
                expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            }
        );

        it('does not create a project for a blank inline name', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()] });
            await renderAndWaitForTask();

            // Act
            const caught = await callStub(() =>
                capturedProps.TaskProjectCard.onProjectCreate('   ')
            );

            // Assert
            expect(caught).toBeUndefined();
            expect(projectsServiceMock.createProject).not.toHaveBeenCalled();
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
        });
    });

    describe('timeline refresh key', () => {
        it('increments by one per successful mutation and not after a failed one', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()] });
            await renderAndWaitForTask();
            await openActivityPill();
            const rejections = captureUnhandledRejections();

            // Act
            await clickHeaderButton('stub-set-status-in-progress');
            const keyAfterStatus = getTimelineRefreshKey();
            await selectPriority('None', 'Low');
            const keyAfterPriority = getTimelineRefreshKey();
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(new Error('Network down'))
            );
            await selectPriority('None', 'High');
            const keyAfterFailure = getTimelineRefreshKey();

            // Assert
            expect(keyAfterStatus).toBe(1);
            expect(keyAfterPriority).toBe(2);
            expect(keyAfterFailure).toBe(2);
            expect(rejections).toHaveLength(1);
        });

        it('keeps the count across pill switches', async () => {
            // Arrange
            seedStore({ tasks: [buildStoreTask()], areas: [work] });
            await renderAndWaitForTask();

            // Act
            await callStub(() => capturedProps.TaskAreaCard.onAreaSelect(work));
            await openActivityPill();
            fireEvent.click(screen.getByRole('button', { name: 'Overview' }));
            await screen.findByTestId('stub-TaskAreaCard');
            await callStub(() => capturedProps.TaskAreaCard.onAreaClear());
            await openActivityPill();

            // Assert
            expect(getTimelineRefreshKey()).toBe(2);
        });
    });
});
