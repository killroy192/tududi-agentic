import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import TaskDetails from '../TaskDetails';
import {
    TASK_UID,
    buildTask,
    flushPromises,
    getLocationPathname,
    getLocationState,
    getStoreTask,
    getStoreTasks,
    rejectOnNextTick,
    renderAndWaitForTask,
    renderTaskDetails,
    resetTaskDetailsMocks,
    resolveOnNextTick,
    seedStore,
} from './taskDetailsTestUtils';
import {
    areasServiceMock,
    attachmentsServiceMock,
    capturedProps,
    tagsServiceMock,
    tasksServiceMock,
    toastMock,
} from './taskDetailsMocks';
import { useStore } from '../../../store/useStore';
import { Task } from '../../../entities/Task';
import { Attachment } from '../../../entities/Attachment';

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

const LOADING_TEXT = 'Loading application... Please wait.';

const OTHER_TASK = buildTask({ id: 2, uid: 'other-task-uid', name: 'Other' });

const buildSubtask = (id: number, name: string): Task =>
    buildTask({ id, uid: `subtask-${id}`, name, parent_task_id: 1 });

const buildAttachment = (overrides: Partial<Attachment> = {}): Attachment => ({
    id: 1,
    uid: 'attachment-1',
    task_id: 1,
    user_id: 1,
    original_filename: 'notes.txt',
    stored_filename: 'stored-notes.txt',
    file_size: 120,
    mime_type: 'text/plain',
    file_path: '/uploads/stored-notes.txt',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
});

/** A promise the test releases manually; awaiting it then yields a macrotask. */
const createGate = () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    const waitForRelease = async () => {
        await gate;
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
    };
    return { release, waitForRelease };
};

const getAttachmentsPill = () =>
    screen.getByRole('button', { name: 'Attachments' });

const getAttachmentDot = () =>
    getAttachmentsPill().querySelector('span.rounded-full.absolute');

const openDeleteConfirm = () => {
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
};

const reactActGlobal = globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
};

const LocationProbe: React.FC = () => {
    const location = useLocation();
    return (
        <div
            data-testid="location"
            data-pathname={location.pathname}
            data-state={JSON.stringify(location.state ?? null)}
        />
    );
};

const unmountCallbacks: Array<() => void> = [];

/**
 * Mounts the page with createRoot instead of RTL's act()-wrapped render.
 * While the task is missing from the store, `task?.subtasks || []` yields a
 * new array on every render and feeds the `setPendingSubtasks` effect, so the
 * page re-renders without end and act() never finishes flushing. Outside act
 * React yields between renders, letting the mocked fetch settle.
 */
const mountOutsideAct = () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    root.render(
        <MemoryRouter initialEntries={[`/task/${TASK_UID}`]}>
            <LocationProbe />
            <Routes>
                <Route path="/task/:uid" element={<TaskDetails />} />
                <Route path="/today" element={<div>Today page</div>} />
                <Route path="*" element={<div>Other page</div>} />
            </Routes>
        </MemoryRouter>
    );
    unmountCallbacks.push(() => {
        root.unmount();
        container.remove();
    });
};

const waitOutsideAct = (ms = 50) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

/** New tasks open with the title in edit mode, so there is no heading yet. */
const renderNewTaskAndWait = async () => {
    const utils = renderTaskDetails({ state: { isNew: true } });
    await screen.findByDisplayValue('Test task');
    await flushPromises();
    return utils;
};

describe('TaskDetails page lifecycle', () => {
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
        resetTaskDetailsMocks();
        consoleErrorSpy = jest
            .spyOn(console, 'error')
            .mockImplementation(() => undefined);
    });

    afterEach(() => {
        consoleErrorSpy.mockRestore();
    });

    describe('load and not-found', () => {
        it('does not fetch the task when it is already in the store', async () => {
            seedStore({ tasks: [buildTask()] });

            await renderAndWaitForTask();

            expect(tasksServiceMock.fetchTaskByUid).not.toHaveBeenCalled();
            expect(screen.queryByText(LOADING_TEXT)).not.toBeInTheDocument();
        });

        describe('when the task is missing from the store', () => {
            let previousActEnvironment: boolean | undefined;

            beforeEach(() => {
                previousActEnvironment =
                    reactActGlobal.IS_REACT_ACT_ENVIRONMENT;
                reactActGlobal.IS_REACT_ACT_ENVIRONMENT = false;
            });

            afterEach(() => {
                unmountCallbacks.splice(0).forEach((unmount) => unmount());
                reactActGlobal.IS_REACT_ACT_ENVIRONMENT =
                    previousActEnvironment;
            });

            it('shows the loading screen, fetches the task by uid and appends it to the store', async () => {
                seedStore({ tasks: [OTHER_TASK] });
                const { release, waitForRelease } = createGate();
                tasksServiceMock.fetchTaskByUid.mockImplementation(async () => {
                    await waitForRelease();
                    return buildTask();
                });

                mountOutsideAct();

                expect(
                    await screen.findByText(LOADING_TEXT)
                ).toBeInTheDocument();
                expect(getStoreTasks()).toEqual([OTHER_TASK]);
                release();
                expect(
                    await screen.findByRole('heading', { name: 'Test task' })
                ).toBeInTheDocument();
                await waitOutsideAct();
                expect(
                    screen.queryByText(LOADING_TEXT)
                ).not.toBeInTheDocument();
                expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledTimes(
                    1
                );
                expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledWith(
                    TASK_UID
                );
                expect(getStoreTasks().map((task) => task.uid)).toEqual([
                    OTHER_TASK.uid,
                    TASK_UID,
                ]);
            });

            it('shows the not-found view when the fetch fails and its button navigates to /today', async () => {
                seedStore({ tasks: [] });
                tasksServiceMock.fetchTaskByUid.mockImplementation(
                    rejectOnNextTick(new Error('404'))
                );

                mountOutsideAct();
                expect(
                    await screen.findByRole('heading', {
                        name: 'Task not found',
                    })
                ).toBeInTheDocument();
                screen.getByRole('button', { name: 'Go to Today' }).click();

                await waitFor(() =>
                    expect(getLocationPathname()).toBe('/today')
                );
                expect(screen.getByText('Today page')).toBeInTheDocument();
            });

            it('fetches once when unrelated store slices change during the load', async () => {
                seedStore({ tasks: [] });
                const { release, waitForRelease } = createGate();
                tasksServiceMock.fetchTaskByUid.mockImplementation(async () => {
                    await waitForRelease();
                    return buildTask();
                });

                mountOutsideAct();
                await screen.findByText(LOADING_TEXT);
                useStore
                    .getState()
                    .projectsStore.setProjects([{ id: 5, name: 'Side' }]);
                useStore.getState().tagsStore.setTags([{ id: 7, name: 'tag' }]);
                await waitOutsideAct();
                release();
                await screen.findByRole('heading', { name: 'Test task' });
                await waitOutsideAct();

                expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledTimes(
                    1
                );
                expect(getStoreTasks().map((task) => task.uid)).toEqual([
                    TASK_UID,
                ]);
            });

            it('fetches once and keeps concurrent task writes when the tasks slice changes during the load', async () => {
                seedStore({ tasks: [] });
                const { release, waitForRelease } = createGate();
                tasksServiceMock.fetchTaskByUid.mockImplementation(async () => {
                    await waitForRelease();
                    return buildTask();
                });

                mountOutsideAct();
                await screen.findByText(LOADING_TEXT);
                useStore.getState().tasksStore.setTasks([OTHER_TASK]);
                await waitOutsideAct();
                release();
                await screen.findByRole('heading', { name: 'Test task' });
                await waitOutsideAct();

                expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledTimes(
                    1
                );
                expect(getStoreTasks().map((task) => task.uid)).toEqual([
                    OTHER_TASK.uid,
                    TASK_UID,
                ]);
            });
        });
    });

    describe('new-task guard', () => {
        it('clears the isNew navigation state on the same path', async () => {
            seedStore({ tasks: [buildTask()] });

            await renderNewTaskAndWait();

            expect(getLocationPathname()).toBe(`/task/${TASK_UID}`);
            expect(getLocationState()).toEqual({});
        });

        it('deletes the task and removes it from the store when unmounted without changes', async () => {
            seedStore({ tasks: [buildTask(), OTHER_TASK] });
            const { unmount } = await renderNewTaskAndWait();

            unmount();
            await flushPromises();

            expect(tasksServiceMock.deleteTask).toHaveBeenCalledTimes(1);
            expect(tasksServiceMock.deleteTask).toHaveBeenCalledWith(TASK_UID);
            expect(getStoreTasks().map((task) => task.uid)).toEqual([
                OTHER_TASK.uid,
            ]);
        });

        it('does not delete the task on unmount after a title update', async () => {
            seedStore({ tasks: [buildTask()] });
            tasksServiceMock.fetchTaskByUid.mockImplementation(
                resolveOnNextTick(buildTask({ name: 'Renamed task' }))
            );
            const { unmount } = await renderNewTaskAndWait();
            const titleInput = screen.getByDisplayValue('Test task');

            fireEvent.change(titleInput, { target: { value: 'Renamed task' } });
            fireEvent.keyDown(titleInput, { key: 'Enter' });
            await flushPromises();
            unmount();
            await flushPromises();

            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                name: 'Renamed task',
            });
            expect(tasksServiceMock.deleteTask).not.toHaveBeenCalled();
            expect(getStoreTask()?.name).toBe('Renamed task');
        });

        it('does not delete the task on unmount after a subtasks save', async () => {
            seedStore({ tasks: [buildTask()] });
            const { unmount } = await renderNewTaskAndWait();

            await act(async () => {
                await capturedProps.TaskSubtasksSection.onSave([
                    buildSubtask(10, 'New subtask'),
                ]);
            });
            await flushPromises();
            unmount();
            await flushPromises();

            expect(tasksServiceMock.updateTask).toHaveBeenCalledTimes(1);
            expect(tasksServiceMock.deleteTask).not.toHaveBeenCalled();
            expect(getStoreTask()).toBeDefined();
        });

        it('does not run the cleanup delete after the delete confirm navigates away', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderNewTaskAndWait();

            openDeleteConfirm();
            fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
            await flushPromises();

            expect(getLocationPathname()).toBe('/today');
            expect(tasksServiceMock.deleteTask).toHaveBeenCalledTimes(1);
            expect(getStoreTask()).toBeDefined();
        });

        it('does nothing on unmount when the task is not new', async () => {
            seedStore({ tasks: [buildTask()] });
            const { unmount } = await renderAndWaitForTask();

            unmount();
            await flushPromises();

            expect(tasksServiceMock.deleteTask).not.toHaveBeenCalled();
            expect(getStoreTask()).toBeDefined();
        });
    });

    describe('reference data', () => {
        it('loads tags and areas once when they are not loaded', async () => {
            seedStore({
                tasks: [buildTask()],
                tagsLoaded: false,
                areasLoaded: false,
            });

            await renderAndWaitForTask();

            expect(tagsServiceMock.fetchTags).toHaveBeenCalledTimes(1);
            expect(areasServiceMock.fetchAreas).toHaveBeenCalledTimes(1);
            expect(useStore.getState().tagsStore.hasLoaded).toBe(true);
            expect(useStore.getState().areasStore.hasLoaded).toBe(true);
        });

        it('does not reload tags and areas when they are already loaded', async () => {
            seedStore({ tasks: [buildTask()] });

            await renderAndWaitForTask();

            expect(tagsServiceMock.fetchTags).not.toHaveBeenCalled();
            expect(areasServiceMock.fetchAreas).not.toHaveBeenCalled();
        });
    });

    describe('attachment dot', () => {
        it('fetches the attachment count on mount and shows no dot when there are none', async () => {
            seedStore({ tasks: [buildTask()] });

            await renderAndWaitForTask();

            expect(
                attachmentsServiceMock.fetchAttachments
            ).toHaveBeenCalledTimes(1);
            expect(
                attachmentsServiceMock.fetchAttachments
            ).toHaveBeenCalledWith(TASK_UID);
            expect(getAttachmentDot()).toBeNull();
        });

        it('shows the dot without visiting the attachments tab when the count is positive', async () => {
            seedStore({ tasks: [buildTask()] });
            attachmentsServiceMock.fetchAttachments.mockImplementation(
                resolveOnNextTick([buildAttachment()])
            );

            await renderAndWaitForTask();

            expect(getAttachmentDot()).not.toBeNull();
            expect(
                screen.getByTestId('stub-TaskContentCard')
            ).toBeInTheDocument();
        });

        it('shows the dot after an upload in the attachments tab and keeps it on the overview', async () => {
            seedStore({ tasks: [buildTask()] });
            attachmentsServiceMock.uploadAttachment.mockImplementation(
                resolveOnNextTick(buildAttachment())
            );
            const { container } = await renderAndWaitForTask();

            fireEvent.click(getAttachmentsPill());
            await screen.findByText('Click to upload');
            const fileInput = container.querySelector(
                'input[type="file"]'
            ) as HTMLInputElement;
            fireEvent.change(fileInput, {
                target: {
                    files: [
                        new File(['hi'], 'notes.txt', { type: 'text/plain' }),
                    ],
                },
            });
            await flushPromises();

            expect(
                attachmentsServiceMock.uploadAttachment
            ).toHaveBeenCalledWith(TASK_UID, expect.any(File));
            expect(getAttachmentDot()).not.toBeNull();
            fireEvent.click(screen.getByRole('button', { name: 'Overview' }));
            expect(getAttachmentDot()).not.toBeNull();
        });

        it('hides the dot after the last attachment is deleted in the attachments tab', async () => {
            seedStore({ tasks: [buildTask()] });
            attachmentsServiceMock.fetchAttachments.mockImplementation(
                resolveOnNextTick([buildAttachment()])
            );
            attachmentsServiceMock.deleteAttachment.mockImplementation(
                resolveOnNextTick(undefined)
            );
            await renderAndWaitForTask();
            expect(getAttachmentDot()).not.toBeNull();

            fireEvent.click(getAttachmentsPill());
            await screen.findByText('notes.txt');
            fireEvent.click(screen.getByTitle('common.delete'));
            fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
            await flushPromises();

            expect(
                attachmentsServiceMock.deleteAttachment
            ).toHaveBeenCalledWith(TASK_UID, 'attachment-1');
            expect(getAttachmentDot()).toBeNull();
        });
    });

    describe('subtasks', () => {
        it('fetches subtasks when the task has none and writes them to the store', async () => {
            seedStore({ tasks: [buildTask()] });
            const fetched = [buildSubtask(10, 'Fetched subtask')];
            tasksServiceMock.fetchSubtasks.mockImplementation(
                resolveOnNextTick(fetched)
            );

            await renderAndWaitForTask();

            expect(tasksServiceMock.fetchSubtasks).toHaveBeenCalledWith(
                TASK_UID
            );
            expect(tasksServiceMock.fetchSubtasks).toHaveBeenCalledTimes(1);
            expect(getStoreTask()?.subtasks).toEqual(fetched);
            expect(screen.getByText('Fetched subtask')).toBeInTheDocument();
        });

        it('fetches subtasks twice on mount when the server also returns none', async () => {
            seedStore({ tasks: [buildTask()] });

            await renderAndWaitForTask();

            expect(tasksServiceMock.fetchSubtasks).toHaveBeenCalledTimes(2);
            expect(getStoreTask()?.subtasks).toEqual([]);
        });

        it('does not fetch subtasks when the task already has them', async () => {
            seedStore({
                tasks: [
                    buildTask({ subtasks: [buildSubtask(10, 'Existing')] }),
                ],
            });

            await renderAndWaitForTask();

            expect(tasksServiceMock.fetchSubtasks).not.toHaveBeenCalled();
            expect(screen.getByText('Existing')).toBeInTheDocument();
        });

        it('re-fetches subtasks when they disappear after previously existing', async () => {
            seedStore({
                tasks: [
                    buildTask({ subtasks: [buildSubtask(10, 'Existing')] }),
                ],
            });
            const refetched = [buildSubtask(11, 'Refetched')];
            tasksServiceMock.fetchSubtasks.mockImplementation(
                resolveOnNextTick(refetched)
            );
            await renderAndWaitForTask();

            act(() => {
                useStore
                    .getState()
                    .tasksStore.setTasks([buildTask({ subtasks: [] })]);
            });
            await flushPromises();

            expect(tasksServiceMock.fetchSubtasks).toHaveBeenCalledTimes(1);
            expect(tasksServiceMock.fetchSubtasks).toHaveBeenCalledWith(
                TASK_UID
            );
            expect(getStoreTask()?.subtasks).toEqual(refetched);
            expect(screen.getByText('Refetched')).toBeInTheDocument();
        });

        it('does not save an unchanged subtask list', async () => {
            seedStore({
                tasks: [
                    buildTask({ subtasks: [buildSubtask(10, 'Existing')] }),
                ],
            });
            await renderAndWaitForTask();

            fireEvent.click(
                screen.getByRole('button', { name: 'stub-save-subtasks' })
            );
            await flushPromises();

            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(tasksServiceMock.fetchTaskByUid).not.toHaveBeenCalled();
        });

        it('saves a changed list, re-fetches the task and replaces it in the store', async () => {
            const existing = buildSubtask(10, 'Existing');
            const added = buildSubtask(11, 'Added');
            seedStore({ tasks: [buildTask({ subtasks: [existing] })] });
            const updatedTask = buildTask({
                name: 'Server task',
                subtasks: [existing, added],
            });
            tasksServiceMock.fetchTaskByUid.mockImplementation(
                resolveOnNextTick(updatedTask)
            );
            await renderAndWaitForTask();

            await act(async () => {
                await capturedProps.TaskSubtasksSection.onSave([
                    existing,
                    added,
                ]);
            });
            await flushPromises();

            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                subtasks: [existing, added],
            });
            expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledWith(
                TASK_UID
            );
            expect(getStoreTask()).toEqual(updatedTask);
            expect(
                screen.getByRole('heading', { name: 'Server task' })
            ).toBeInTheDocument();
            expect(screen.getByText('Added')).toBeInTheDocument();
        });

        it('reverts the pending list and shows an error toast when the save fails', async () => {
            const existing = buildSubtask(10, 'Existing');
            const draft = buildSubtask(11, 'Draft');
            seedStore({ tasks: [buildTask({ subtasks: [existing] })] });
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(new Error('save failed'))
            );
            await renderAndWaitForTask();
            act(() => {
                capturedProps.TaskSubtasksSection.onSubtasksChange([
                    existing,
                    draft,
                ]);
            });
            expect(screen.getByText('Draft')).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', { name: 'stub-save-subtasks' })
            );
            await flushPromises();

            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                subtasks: [existing, draft],
            });
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to update subtasks'
            );
            expect(capturedProps.TaskSubtasksSection.subtasks).toEqual([
                existing,
            ]);
            expect(screen.queryByText('Draft')).not.toBeInTheDocument();
            expect(tasksServiceMock.fetchTaskByUid).not.toHaveBeenCalled();
        });
    });

    describe('delete', () => {
        it('opens the confirm dialog from the More actions menu', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            openDeleteConfirm();

            expect(
                screen.getByRole('heading', { name: 'Delete Task' })
            ).toBeInTheDocument();
            expect(
                screen.getByText(
                    'Are you sure you want to delete this task? This action cannot be undone.'
                )
            ).toBeInTheDocument();
            expect(tasksServiceMock.deleteTask).not.toHaveBeenCalled();
        });

        it('deletes the task, shows a success toast and navigates to /today by default', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            openDeleteConfirm();
            fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
            await flushPromises();

            expect(tasksServiceMock.deleteTask).toHaveBeenCalledTimes(1);
            expect(tasksServiceMock.deleteTask).toHaveBeenCalledWith(TASK_UID);
            expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                'Task deleted successfully'
            );
            expect(getLocationPathname()).toBe('/today');
            expect(screen.getByText('Today page')).toBeInTheDocument();
        });

        it('navigates to location.state.from after a successful delete', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask({ state: { from: '/inbox' } });

            openDeleteConfirm();
            fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
            await flushPromises();

            expect(getLocationPathname()).toBe('/inbox');
            expect(screen.getByText('Other page')).toBeInTheDocument();
        });

        it('closes the dialog without deleting when cancelled', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            openDeleteConfirm();
            fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));
            await flushPromises();

            expect(
                screen.queryByRole('heading', { name: 'Delete Task' })
            ).not.toBeInTheDocument();
            expect(tasksServiceMock.deleteTask).not.toHaveBeenCalled();
            expect(getLocationPathname()).toBe(`/task/${TASK_UID}`);
        });

        it('shows an error toast, closes the dialog and stays on the page when the delete fails', async () => {
            seedStore({ tasks: [buildTask()] });
            tasksServiceMock.deleteTask.mockImplementation(
                rejectOnNextTick(new Error('delete failed'))
            );
            await renderAndWaitForTask();

            openDeleteConfirm();
            fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
            await flushPromises();

            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to delete task'
            );
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(
                screen.queryByRole('heading', { name: 'Delete Task' })
            ).not.toBeInTheDocument();
            expect(getLocationPathname()).toBe(`/task/${TASK_UID}`);
            expect(
                screen.getByRole('heading', { name: 'Test task' })
            ).toBeInTheDocument();
        });
    });
});
