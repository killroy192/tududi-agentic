import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Task } from '../../../../entities/Task';
import { updateTask } from '../../../../utils/tasksService';
import { getTodayDateString } from '../../../../utils/dateUtils';
import { useToast } from '../../../Shared/ToastContext';
import { MutateTask } from './useTaskMutation';

interface UseTaskDateEditingParams {
    task: Task | undefined;
    mutateTask: MutateTask;
}

/** Due dates are date-only, so a date-time on the same calendar day counts as not after it. */
const isAfterEndOfDueDay = (dateTime: string, dueDate: string) => {
    const date = new Date(dateTime);
    const due = new Date(dueDate);
    if (isNaN(date.getTime()) || isNaN(due.getTime())) return false;

    const dueDateEndOfDay = new Date(due);
    dueDateEndOfDay.setUTCHours(23, 59, 59, 999);
    return date > dueDateEndOfDay;
};

const getErrorMessage = (error: unknown) =>
    (error as { message?: string } | null)?.message;

/** Edit state and save handlers for the due date and defer-until cards. */
export const useTaskDateEditing = ({
    task,
    mutateTask,
}: UseTaskDateEditingParams) => {
    const { t } = useTranslation();
    const { showErrorToast } = useToast();
    const [isEditingDueDate, setIsEditingDueDate] = useState(false);
    const [editedDueDate, setEditedDueDate] = useState<string>(
        task?.due_date || ''
    );
    const [isEditingDeferUntil, setIsEditingDeferUntil] = useState(false);
    const [editedDeferUntil, setEditedDeferUntil] = useState<string>(
        task?.defer_until || ''
    );

    useEffect(() => {
        setEditedDueDate(task?.due_date || '');
    }, [task?.due_date]);

    const startDueDateEdit = () => {
        setEditedDueDate(task?.due_date || '');
        setIsEditingDueDate(true);
    };

    const saveDueDate = async () => {
        if (!task?.uid) {
            setIsEditingDueDate(false);
            setEditedDueDate(task?.due_date || '');
            return;
        }

        if ((editedDueDate || '') === (task.due_date || '')) {
            setIsEditingDueDate(false);
            return;
        }

        if (
            task.defer_until &&
            editedDueDate &&
            isAfterEndOfDueDay(task.defer_until, editedDueDate)
        ) {
            showErrorToast(
                t(
                    'task.dueDateBeforeDeferError',
                    'Due date cannot be before the defer until date'
                )
            );
            return;
        }

        if (
            editedDueDate &&
            editedDueDate.split('T')[0] < getTodayDateString()
        ) {
            showErrorToast(
                t(
                    'task.dueDateInPastWarning',
                    'Warning: You are setting a due date in the past'
                )
            );
        }

        const isSaved = await mutateTask({
            request: (taskUid) =>
                updateTask(taskUid, { due_date: editedDueDate || null }),
            writeMode: 'replace',
            errorLogLabel: 'Error updating due date:',
            errorMessage: t(
                'task.dueDateUpdateError',
                'Failed to update due date'
            ),
            successMessage: t(
                'task.dueDateUpdated',
                'Due date updated successfully'
            ),
        });

        if (!isSaved) {
            setEditedDueDate(task.due_date || '');
        }
        setIsEditingDueDate(false);
    };

    const cancelDueDateEdit = () => {
        setIsEditingDueDate(false);
        setEditedDueDate(task?.due_date || '');
    };

    const startDeferUntilEdit = () => {
        setEditedDeferUntil(task?.defer_until || '');
        setIsEditingDeferUntil(true);
    };

    const saveDeferUntil = async () => {
        if (!task?.uid) {
            setIsEditingDeferUntil(false);
            setEditedDeferUntil(task?.defer_until || '');
            return;
        }

        if ((editedDeferUntil || '') === (task.defer_until || '')) {
            setIsEditingDeferUntil(false);
            return;
        }

        // For recurring instances the backend validates against the parent's recurrence end date
        if (
            editedDeferUntil &&
            task.due_date &&
            !task.recurring_parent_id &&
            isAfterEndOfDueDay(editedDeferUntil, task.due_date)
        ) {
            showErrorToast(
                t(
                    'task.deferAfterDueError',
                    'Defer until date cannot be after the due date'
                )
            );
            return;
        }

        const isSaved = await mutateTask({
            request: (taskUid) =>
                updateTask(taskUid, { defer_until: editedDeferUntil || null }),
            writeMode: 'replace',
            errorLogLabel: 'Error updating defer until:',
            errorMessage: t(
                'task.deferUntilUpdateError',
                'Failed to update defer until'
            ),
            getErrorMessage,
            successMessage: t(
                'task.deferUntilUpdated',
                'Defer until successfully updated'
            ),
        });

        if (!isSaved) {
            setEditedDeferUntil(task?.defer_until || '');
        }
        setIsEditingDeferUntil(false);
    };

    const cancelDeferUntilEdit = () => {
        setIsEditingDeferUntil(false);
        setEditedDeferUntil(task?.defer_until || '');
    };

    return {
        isEditingDueDate,
        editedDueDate,
        setEditedDueDate,
        startDueDateEdit,
        saveDueDate,
        cancelDueDateEdit,
        isEditingDeferUntil,
        editedDeferUntil,
        setEditedDeferUntil,
        startDeferUntilEdit,
        saveDeferUntil,
        cancelDeferUntilEdit,
    };
};
