import { act, renderHook } from '@testing-library/react';
import { Task } from '../../../../../entities/Task';
import { useStore } from '../../../../../store/useStore';
import { fetchTaskByUid } from '../../../../../utils/tasksService';
import {
    TaskMutation,
    useTaskMutation,
    writeTaskToStore,
} from '../useTaskMutation';

const mockShowSuccessToast = jest.fn();
const mockShowErrorToast = jest.fn();

jest.mock('../../../../Shared/ToastContext', () => ({
    useToast: () => ({
        showSuccessToast: mockShowSuccessToast,
        showErrorToast: mockShowErrorToast,
    }),
}));

jest.mock('../../../../../utils/tasksService', () => ({
    fetchTaskByUid: jest.fn(),
}));

const mockFetchTaskByUid = fetchTaskByUid as jest.MockedFunction<
    typeof fetchTaskByUid
>;

const subtask: Task = {
    id: 2,
    uid: 'sub-1',
    name: 'Subtask',
    status: 'not_started',
    completed_at: null,
};

const storedTask: Task = {
    id: 1,
    uid: 'task-1',
    name: 'Original',
    status: 'not_started',
    completed_at: null,
    note: 'kept by merge',
    subtasks: [subtask],
};

const otherTask: Task = {
    id: 9,
    uid: 'task-9',
    name: 'Other',
    status: 'not_started',
    completed_at: null,
};

const refetchedTask: Task = {
    id: 1,
    uid: 'task-1',
    name: 'Refetched',
    status: 'in_progress',
    completed_at: null,
};

const getStoredTask = (uid = 'task-1') =>
    useStore.getState().tasksStore.tasks.find((task) => task.uid === uid);

const buildMutation = (
    overrides: Partial<TaskMutation> = {}
): TaskMutation => ({
    request: jest.fn().mockResolvedValue(undefined),
    writeMode: 'replace',
    errorLogLabel: 'Error updating task:',
    errorMessage: 'Failed to update task',
    successMessage: 'Task updated',
    ...overrides,
});

const renderMutationHook = (task: Task | undefined = storedTask) => {
    const markTaskModified = jest.fn();
    const refreshTimeline = jest.fn();
    const { result } = renderHook(() =>
        useTaskMutation({ task, markTaskModified, refreshTimeline })
    );
    return { mutateTask: result.current, markTaskModified, refreshTimeline };
};

describe('useTaskMutation', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        useStore
            .getState()
            .tasksStore.setTasks([{ ...storedTask }, { ...otherTask }]);
        mockFetchTaskByUid.mockResolvedValue({ ...refetchedTask });
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('does nothing when the task has no uid', async () => {
        const mutation = buildMutation();
        const { mutateTask, markTaskModified } = renderMutationHook({
            ...storedTask,
            uid: undefined,
        });

        let result: boolean | undefined;
        await act(async () => {
            result = await mutateTask(mutation);
        });

        expect(result).toBe(false);
        expect(mutation.request).not.toHaveBeenCalled();
        expect(markTaskModified).not.toHaveBeenCalled();
    });

    it('runs the request, re-fetches, toasts and refreshes the timeline', async () => {
        const mutation = buildMutation();
        const { mutateTask, markTaskModified, refreshTimeline } =
            renderMutationHook();

        let result: boolean | undefined;
        await act(async () => {
            result = await mutateTask(mutation);
        });

        expect(result).toBe(true);
        expect(markTaskModified).toHaveBeenCalledTimes(1);
        expect(mutation.request).toHaveBeenCalledWith('task-1');
        expect(mockFetchTaskByUid).toHaveBeenCalledWith('task-1');
        expect(mockShowSuccessToast).toHaveBeenCalledWith('Task updated');
        expect(refreshTimeline).toHaveBeenCalledTimes(1);
    });

    it('skips the success toast when no success message is given', async () => {
        const { mutateTask } = renderMutationHook();

        await act(async () => {
            await mutateTask(buildMutation({ successMessage: undefined }));
        });

        expect(mockShowSuccessToast).not.toHaveBeenCalled();
    });

    it('skips the timeline refresh when asked to', async () => {
        const { mutateTask, refreshTimeline } = renderMutationHook();

        await act(async () => {
            await mutateTask(buildMutation({ shouldRefreshTimeline: false }));
        });

        expect(refreshTimeline).not.toHaveBeenCalled();
    });

    it('replace mode swaps the stored task object', async () => {
        const { mutateTask } = renderMutationHook();

        await act(async () => {
            await mutateTask(buildMutation({ writeMode: 'replace' }));
        });

        expect(getStoredTask()).toEqual(refetchedTask);
        expect(getStoredTask('task-9')).toEqual(otherTask);
    });

    it('replace-with-subtask-fallback keeps previous subtasks when the re-fetch has none', async () => {
        const { mutateTask } = renderMutationHook();

        await act(async () => {
            await mutateTask(
                buildMutation({ writeMode: 'replaceWithSubtaskFallback' })
            );
        });

        expect(getStoredTask()).toEqual({
            ...refetchedTask,
            subtasks: [subtask],
        });
    });

    it('merge mode merges into the stored task and keeps its subtasks', async () => {
        const { mutateTask } = renderMutationHook();

        await act(async () => {
            await mutateTask(buildMutation({ writeMode: 'merge' }));
        });

        expect(getStoredTask()).toEqual({
            ...storedTask,
            ...refetchedTask,
            subtasks: [subtask],
        });
    });

    it('calls onRefetched with the re-fetched task before writing it', async () => {
        const seenStoreNames: string[] = [];
        const onRefetched = jest.fn(() => {
            seenStoreNames.push(getStoredTask()?.name ?? '');
        });
        const { mutateTask } = renderMutationHook();

        await act(async () => {
            await mutateTask(buildMutation({ onRefetched }));
        });

        expect(onRefetched).toHaveBeenCalledWith(refetchedTask);
        expect(seenStoreNames).toEqual(['Original']);
    });

    it('swallows failures, shows the error toast and skips the timeline refresh', async () => {
        const error = new Error('boom');
        const mutation = buildMutation({
            request: jest.fn().mockRejectedValue(error),
        });
        const { mutateTask, markTaskModified, refreshTimeline } =
            renderMutationHook();

        let result: boolean | undefined;
        await act(async () => {
            result = await mutateTask(mutation);
        });

        expect(result).toBe(false);
        expect(markTaskModified).toHaveBeenCalledTimes(1);
        expect(console.error).toHaveBeenCalledWith(
            'Error updating task:',
            error
        );
        expect(mockShowErrorToast).toHaveBeenCalledWith(
            'Failed to update task'
        );
        expect(mockShowSuccessToast).not.toHaveBeenCalled();
        expect(refreshTimeline).not.toHaveBeenCalled();
        expect(getStoredTask()).toEqual(storedTask);
    });

    it('rethrows failures when asked to', async () => {
        const error = new Error('boom');
        const { mutateTask } = renderMutationHook();

        let caught: unknown;
        await act(async () => {
            try {
                await mutateTask(
                    buildMutation({
                        request: jest.fn().mockRejectedValue(error),
                        rethrow: true,
                    })
                );
            } catch (thrown) {
                caught = thrown;
            }
        });

        expect(caught).toBe(error);
        expect(mockShowErrorToast).toHaveBeenCalledWith(
            'Failed to update task'
        );
    });

    it('uses a custom error message when the formatter returns one', async () => {
        const { mutateTask } = renderMutationHook();

        await act(async () => {
            await mutateTask(
                buildMutation({
                    request: jest
                        .fn()
                        .mockRejectedValue(new Error('server said no')),
                    getErrorMessage: (error) => (error as Error).message,
                })
            );
        });

        expect(mockShowErrorToast).toHaveBeenCalledWith('server said no');
    });

    it('falls back to the default error message when the formatter returns nothing', async () => {
        const { mutateTask } = renderMutationHook();

        await act(async () => {
            await mutateTask(
                buildMutation({
                    request: jest.fn().mockRejectedValue({}),
                    getErrorMessage: () => undefined,
                })
            );
        });

        expect(mockShowErrorToast).toHaveBeenCalledWith(
            'Failed to update task'
        );
    });
});

describe('writeTaskToStore', () => {
    it('does not add the task when it is not in the store', () => {
        useStore.getState().tasksStore.setTasks([{ ...otherTask }]);

        writeTaskToStore(refetchedTask, 'replace', storedTask);

        expect(useStore.getState().tasksStore.tasks).toEqual([otherTask]);
    });
});
