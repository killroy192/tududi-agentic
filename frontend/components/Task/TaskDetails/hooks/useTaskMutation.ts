import { useCallback } from 'react';
import { Task } from '../../../../entities/Task';
import { fetchTaskByUid } from '../../../../utils/tasksService';
import { useStore } from '../../../../store/useStore';
import { useToast } from '../../../Shared/ToastContext';

/**
 * How a re-fetched task is written back to the tasks store:
 * - `replace`: swap the stored task object, only if it is present.
 * - `replaceWithSubtaskFallback`: like `replace`, but keep the previous
 *   subtasks when the re-fetched task has none.
 * - `merge`: merge into the stored task via `updateTaskInStore`.
 */
export type TaskStoreWriteMode =
    | 'replace'
    | 'replaceWithSubtaskFallback'
    | 'merge';

export interface TaskMutation {
    /** Performs the server-side change for the given task uid. */
    request: (taskUid: string) => Promise<unknown>;
    writeMode: TaskStoreWriteMode;
    errorLogLabel: string;
    errorMessage: string;
    successMessage?: string;
    /** Overrides `errorMessage` when it returns a non-empty string. */
    getErrorMessage?: (error: unknown) => string | undefined;
    rethrow?: boolean;
    /** Defaults to true; assignment changes do not refresh the timeline. */
    shouldRefreshTimeline?: boolean;
    /** Runs after the re-fetch and before the store write. */
    onRefetched?: (updatedTask: Task) => void;
}

export interface UseTaskMutationParams {
    task: Task | undefined;
    markTaskModified: () => void;
    refreshTimeline: () => void;
}

export type MutateTask = (mutation: TaskMutation) => Promise<boolean>;

export const writeTaskToStore = (
    updatedTask: Task,
    writeMode: TaskStoreWriteMode,
    previousTask: Task
) => {
    const { tasks, setTasks, updateTaskInStore } =
        useStore.getState().tasksStore;

    if (writeMode === 'merge') {
        updateTaskInStore(updatedTask);
        return;
    }

    const existingIndex = tasks.findIndex(
        (storedTask) => storedTask.uid === previousTask.uid
    );
    if (existingIndex < 0) return;

    const updatedTasks = [...tasks];
    updatedTasks[existingIndex] =
        writeMode === 'replaceWithSubtaskFallback'
            ? {
                  ...updatedTask,
                  subtasks: updatedTask.subtasks || previousTask.subtasks || [],
              }
            : updatedTask;
    setTasks(updatedTasks);
};

/**
 * Returns `mutateTask`, which runs the shared "update, re-fetch, write to
 * store, toast, refresh timeline" sequence for the current task. Resolves to
 * `true` on success and `false` on a swallowed failure; with `rethrow` the
 * failure rejects instead.
 */
export const useTaskMutation = ({
    task,
    markTaskModified,
    refreshTimeline,
}: UseTaskMutationParams): MutateTask => {
    const { showSuccessToast, showErrorToast } = useToast();

    return useCallback(
        async (mutation: TaskMutation) => {
            if (!task?.uid) return false;

            try {
                markTaskModified();
                await mutation.request(task.uid);

                const updatedTask = await fetchTaskByUid(task.uid);
                mutation.onRefetched?.(updatedTask);
                writeTaskToStore(updatedTask, mutation.writeMode, task);

                if (mutation.successMessage) {
                    showSuccessToast(mutation.successMessage);
                }
                if (mutation.shouldRefreshTimeline ?? true) {
                    refreshTimeline();
                }
                return true;
            } catch (error) {
                console.error(mutation.errorLogLabel, error);
                showErrorToast(
                    mutation.getErrorMessage?.(error) || mutation.errorMessage
                );
                if (mutation.rethrow) throw error;
                return false;
            }
        },
        [
            task,
            markTaskModified,
            refreshTimeline,
            showSuccessToast,
            showErrorToast,
        ]
    );
};
