import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Task } from '../../../../entities/Task';
import { fetchSubtasks, updateTask } from '../../../../utils/tasksService';
import { SubtaskDraft } from '../types';
import { MutateTask, writeTaskToStore } from './useTaskMutation';

const EMPTY_SUBTASKS: Task[] = [];

interface UseTaskSubtasksParams {
    task: Task | undefined;
    uid: string | undefined;
    mutateTask: MutateTask;
}

const hasSubtaskChanges = (drafts: SubtaskDraft[], saved: Task[]) =>
    drafts.length !== saved.length ||
    drafts.some(
        (draft, index) =>
            !saved[index] ||
            draft.name !== saved[index].name ||
            draft.status !== saved[index].status ||
            draft._isNew ||
            draft._isEdited ||
            draft._statusChanged
    );

/**
 * Loads subtasks into the stored task when it has none (or they disappear),
 * and keeps the pending (unsaved) subtask list for the subtasks card.
 */
export const useTaskSubtasks = ({
    task,
    uid,
    mutateTask,
}: UseTaskSubtasksParams) => {
    const { t } = useTranslation();
    const subtasks = task?.subtasks || EMPTY_SUBTASKS;
    const [pendingSubtasks, setPendingSubtasks] = useState<Task[]>([]);
    const [hasLoadedSubtasks, setHasLoadedSubtasks] = useState(false);
    const lastKnownSubtaskCount = useRef<number>(0);

    useEffect(() => {
        setHasLoadedSubtasks(false);
        lastKnownSubtaskCount.current = 0;
    }, [uid]);

    useEffect(() => {
        const loadSubtasks = async () => {
            if (!task?.uid) {
                return;
            }

            const currentCount = task?.subtasks?.length || 0;
            const subtasksDisappeared =
                lastKnownSubtaskCount.current > 0 && currentCount === 0;
            const needsInitialLoad = !hasLoadedSubtasks && currentCount === 0;

            if (needsInitialLoad || subtasksDisappeared) {
                try {
                    const fetchedSubtasks = await fetchSubtasks(task.uid);
                    setHasLoadedSubtasks(true);
                    lastKnownSubtaskCount.current = fetchedSubtasks.length;
                    writeTaskToStore(
                        { ...task, subtasks: fetchedSubtasks },
                        'replace',
                        task
                    );
                } catch (error) {
                    console.error('Error loading subtasks:', error);
                    setHasLoadedSubtasks(true);
                }
            } else if (currentCount > 0) {
                lastKnownSubtaskCount.current = currentCount;
            }
        };

        loadSubtasks();
    }, [task?.uid, task?.subtasks, hasLoadedSubtasks]);

    useEffect(() => {
        setPendingSubtasks(subtasks);
    }, [subtasks]);

    const saveSubtasks = async (subtasksToSave: SubtaskDraft[]) => {
        if (!task?.uid || !hasSubtaskChanges(subtasksToSave, subtasks)) {
            return;
        }

        const isSaved = await mutateTask({
            request: (taskUid) =>
                updateTask(taskUid, { subtasks: subtasksToSave }),
            writeMode: 'replace',
            errorLogLabel: 'Error updating subtasks:',
            errorMessage: t(
                'task.subtasksUpdateError',
                'Failed to update subtasks'
            ),
            onRefetched: (updatedTask) => {
                lastKnownSubtaskCount.current =
                    updatedTask.subtasks?.length || 0;
            },
        });

        if (!isSaved) {
            setPendingSubtasks([...subtasks]);
        }
    };

    return { pendingSubtasks, setPendingSubtasks, saveSubtasks };
};

export type TaskSubtasksState = ReturnType<typeof useTaskSubtasks>;
