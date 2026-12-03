import { useTranslation } from 'react-i18next';
import { PriorityType } from '../../../../entities/Task';
import {
    toggleTaskCompletion,
    updateTask,
} from '../../../../utils/tasksService';
import { useToast } from '../../../Shared/ToastContext';
import { useTaskDetailsContext } from '../TaskDetailsContext';
import { writeTaskToStore } from './useTaskMutation';

/** Title, status, priority and completion actions for the task header. */
export const useTaskHeaderActions = () => {
    const { t } = useTranslation();
    const { showSuccessToast, showErrorToast } = useToast();
    const {
        task,
        mutateTask,
        markTaskModified,
        refreshTimeline,
        recurrence: { refreshRecurringSetup },
    } = useTaskDetailsContext();

    const updateTitle = async (newTitle: string) => {
        const trimmedTitle = newTitle.trim();
        if (!trimmedTitle || trimmedTitle === task.name) {
            return;
        }

        await mutateTask({
            request: (taskUid) => updateTask(taskUid, { name: trimmedTitle }),
            writeMode: 'replace',
            errorLogLabel: 'Error updating task title:',
            errorMessage: t(
                'task.titleUpdateError',
                'Failed to update task title'
            ),
            successMessage: t(
                'task.titleUpdated',
                'Task title updated successfully'
            ),
            rethrow: true,
        });
    };

    const updateStatus = async (newStatus: number) => {
        await mutateTask({
            request: (taskUid) => updateTask(taskUid, { status: newStatus }),
            writeMode: 'replace',
            errorLogLabel: 'Error updating status:',
            errorMessage: t(
                'task.statusUpdateError',
                'Failed to update status'
            ),
            successMessage: t(
                'task.statusUpdated',
                'Status updated successfully'
            ),
        });
    };

    const updatePriority = async (priority: PriorityType) => {
        await mutateTask({
            request: (taskUid) => updateTask(taskUid, { priority }),
            writeMode: 'merge',
            errorLogLabel: 'Error updating priority:',
            errorMessage: t(
                'task.priorityUpdateError',
                'Failed to update priority'
            ),
            successMessage: t(
                'task.priorityUpdated',
                'Priority updated successfully'
            ),
            rethrow: true,
        });
    };

    const toggleCompletion = async () => {
        if (!task.uid) {
            return;
        }

        try {
            markTaskModified();
            const updatedTaskResponse = await toggleTaskCompletion(
                task.uid,
                task
            );
            const mergedTask = {
                ...task,
                ...updatedTaskResponse,
                subtasks: updatedTaskResponse.subtasks || task.subtasks || [],
            };
            writeTaskToStore(mergedTask, 'replace', task);

            await refreshRecurringSetup(mergedTask);
            refreshTimeline();
            showSuccessToast(
                t('task.statusUpdated', 'Status updated successfully')
            );
        } catch (error) {
            console.error('Error toggling task completion:', error);
            showErrorToast(
                t('task.statusUpdateError', 'Failed to update status')
            );
        }
    };

    return { updateTitle, updateStatus, updatePriority, toggleCompletion };
};
