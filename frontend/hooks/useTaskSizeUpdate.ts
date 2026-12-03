import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Task, TaskSize } from '../entities/Task';
import { TaskRequestError, updateTaskSize } from '../utils/tasksService';
import { useStore } from '../store/useStore';
import { useToast } from '../components/Shared/ToastContext';

interface UseTaskSizeUpdateOptions {
    taskUid?: string;
    size?: TaskSize | null;
    onSizeUpdated?: (updatedTask: Task) => void;
}

interface UseTaskSizeUpdateResult {
    size: TaskSize | null;
    isSaving: boolean;
    handleSizeChange: (nextSize: TaskSize | null) => Promise<void>;
}

const isNoAccessError = (error: unknown): boolean =>
    error instanceof TaskRequestError &&
    (error.status === 403 || error.status === 404);

/**
 * Saves a task's size with server confirmation (no optimistic update).
 *
 * Returns the last server-confirmed size, which follows the `size` argument
 * whenever it changes, so a caller holding a stale task copy still shows the
 * saved value. Selecting the current value is a no-op. On success the shared
 * task store is updated, `onSizeUpdated` receives the server task and a toast
 * is shown; on failure the previous value is kept and an error toast is shown.
 */
export const useTaskSizeUpdate = ({
    taskUid,
    size = null,
    onSizeUpdated,
}: UseTaskSizeUpdateOptions): UseTaskSizeUpdateResult => {
    const { t } = useTranslation();
    const { showSuccessToast, showErrorToast } = useToast();
    const [isSaving, setIsSaving] = useState(false);
    const [sizeState, setSizeState] = useState({
        source: size,
        confirmed: size,
    });

    if (sizeState.source !== size) {
        setSizeState({ source: size, confirmed: size });
    }

    const handleSizeChange = async (nextSize: TaskSize | null) => {
        if (!taskUid || isSaving) return;
        if (nextSize === sizeState.confirmed) return;

        setIsSaving(true);
        try {
            const updatedTask = await updateTaskSize(taskUid, nextSize);
            const savedSize = updatedTask.size ?? null;
            setSizeState((prev) => ({ ...prev, confirmed: savedSize }));
            useStore.getState().tasksStore.updateTaskInStore(updatedTask);
            onSizeUpdated?.(updatedTask);
            showSuccessToast(t('task.size.updated', 'Size updated'));
        } catch (error) {
            showErrorToast(
                isNoAccessError(error)
                    ? t(
                          'task.size.errorNoAccess',
                          "You can't change this task's size because you don't have access or it no longer exists."
                      )
                    : t(
                          'task.size.errorGeneric',
                          "Couldn't update size, try again."
                      )
            );
        } finally {
            setIsSaving(false);
        }
    };

    return { size: sizeState.confirmed, isSaving, handleSizeChange };
};
