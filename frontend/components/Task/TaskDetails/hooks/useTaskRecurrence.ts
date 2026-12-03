import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Task } from '../../../../entities/Task';
import {
    fetchTaskByUid,
    fetchTaskNextIterations,
    TaskIteration,
    updateTask,
} from '../../../../utils/tasksService';
import { RecurrenceChangeHandler, RecurrenceFormState } from '../types';
import { MutateTask } from './useTaskMutation';

interface UseTaskRecurrenceParams {
    task: Task | undefined;
    mutateTask: MutateTask;
}

const buildRecurrenceForm = (task: Task | undefined): RecurrenceFormState => ({
    recurrence_type: task?.recurrence_type || 'none',
    recurrence_interval: task?.recurrence_interval || 1,
    recurrence_end_date: task?.recurrence_end_date || '',
    recurrence_weekday: task?.recurrence_weekday ?? null,
    recurrence_weekdays: task?.recurrence_weekdays || [],
    recurrence_month_day: task?.recurrence_month_day ?? null,
    recurrence_week_of_month: task?.recurrence_week_of_month ?? null,
    completion_based: task?.completion_based || false,
});

const buildRecurrencePayload = (form: RecurrenceFormState): Partial<Task> => ({
    recurrence_type: form.recurrence_type,
    recurrence_interval: form.recurrence_interval || 1,
    recurrence_end_date: form.recurrence_end_date || null,
    recurrence_weekday:
        form.recurrence_type === 'weekly' ||
        form.recurrence_type === 'monthly_weekday'
            ? (form.recurrence_weekday ?? null)
            : null,
    recurrence_weekdays:
        form.recurrence_type === 'weekly'
            ? form.recurrence_weekdays || []
            : null,
    recurrence_month_day:
        form.recurrence_type === 'monthly'
            ? (form.recurrence_month_day ?? null)
            : null,
    recurrence_week_of_month:
        form.recurrence_type === 'monthly_weekday'
            ? (form.recurrence_week_of_month ?? null)
            : null,
    completion_based: form.completion_based,
});

/**
 * Recurrence state for the task page: the recurring parent, the next
 * iterations, and the recurrence edit form. Lives at page level so edits
 * survive switching pills.
 */
export const useTaskRecurrence = ({
    task,
    mutateTask,
}: UseTaskRecurrenceParams) => {
    const { t } = useTranslation();
    const [nextIterations, setNextIterations] = useState<TaskIteration[]>([]);
    const [loadingIterations, setLoadingIterations] = useState(false);
    const [parentTask, setParentTask] = useState<Task | null>(null);
    const [loadingParent, setLoadingParent] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [recurrenceForm, setRecurrenceForm] = useState<RecurrenceFormState>(
        () => buildRecurrenceForm(task)
    );

    useEffect(() => {
        setRecurrenceForm(buildRecurrenceForm(task));
    }, [
        task?.recurrence_type,
        task?.recurrence_interval,
        task?.recurrence_end_date,
        task?.recurrence_weekday,
        task?.recurrence_weekdays,
        task?.recurrence_month_day,
        task?.recurrence_week_of_month,
        task?.completion_based,
    ]);

    useEffect(() => {
        const loadNextIterations = async () => {
            if (
                task?.id &&
                task.recurrence_type &&
                task.recurrence_type !== 'none'
            ) {
                try {
                    setLoadingIterations(true);
                    const iterations = await fetchTaskNextIterations(task.uid!);
                    setNextIterations(iterations);
                } catch (error) {
                    console.error('Error loading next iterations:', error);
                    setNextIterations([]);
                } finally {
                    setLoadingIterations(false);
                }
            } else if (
                task?.recurring_parent_id &&
                parentTask?.uid &&
                parentTask.recurrence_type &&
                parentTask.recurrence_type !== 'none'
            ) {
                try {
                    setLoadingIterations(true);
                    const iterations = await fetchTaskNextIterations(
                        parentTask.uid
                    );
                    setNextIterations(iterations);
                } catch (error) {
                    console.error(
                        'Error loading next iterations for child task:',
                        error
                    );
                    setNextIterations([]);
                } finally {
                    setLoadingIterations(false);
                }
            } else {
                setNextIterations([]);
            }
        };

        loadNextIterations();
    }, [
        task?.id,
        task?.recurrence_type,
        task?.due_date,
        task?.recurring_parent_id,
        parentTask?.id,
        parentTask?.recurrence_type,
    ]);

    useEffect(() => {
        const loadParentTask = async () => {
            if (task?.recurring_parent_uid) {
                try {
                    setLoadingParent(true);
                    const parent = await fetchTaskByUid(
                        task.recurring_parent_uid
                    );
                    setParentTask(parent);
                } catch (error) {
                    console.error('Error fetching parent task:', error);
                    setParentTask(null);
                } finally {
                    setLoadingParent(false);
                }
            }
        };

        loadParentTask();
    }, [task?.recurring_parent_uid]);

    const refreshRecurringSetup = useCallback(
        async (latestTask?: Task | null) => {
            if (!latestTask) {
                setNextIterations([]);
                return;
            }

            const isTemplateTask =
                latestTask.recurrence_type &&
                latestTask.recurrence_type !== 'none' &&
                !latestTask.recurring_parent_id;
            const canUseParentIterations =
                !!latestTask.recurring_parent_id &&
                !!parentTask?.id &&
                parentTask?.recurrence_type &&
                parentTask.recurrence_type !== 'none';

            if (!isTemplateTask && !canUseParentIterations) {
                setNextIterations([]);
                return;
            }

            try {
                setLoadingIterations(true);
                if (isTemplateTask) {
                    const iterations = await fetchTaskNextIterations(
                        latestTask.uid!
                    );
                    setNextIterations(iterations);
                } else if (canUseParentIterations && parentTask?.uid) {
                    const iterations = await fetchTaskNextIterations(
                        parentTask.uid
                    );
                    setNextIterations(iterations);
                }
            } catch (error) {
                console.error('Error refreshing recurring setup:', error);
                setNextIterations([]);
            } finally {
                setLoadingIterations(false);
            }
        },
        [parentTask?.id, parentTask?.recurrence_type]
    );

    const startEdit = () => {
        setRecurrenceForm(buildRecurrenceForm(task));
        setIsEditing(true);
    };

    const changeField: RecurrenceChangeHandler = (field, value) => {
        setRecurrenceForm((prev) => {
            const updated = { ...prev, [field]: value };

            if (
                field === 'recurrence_type' &&
                value === 'monthly' &&
                !prev.recurrence_month_day
            ) {
                updated.recurrence_month_day = new Date().getDate();
            }

            return updated;
        });
    };

    const save = async () => {
        await mutateTask({
            request: (taskUid) =>
                updateTask(taskUid, buildRecurrencePayload(recurrenceForm)),
            writeMode: 'replace',
            errorLogLabel: 'Error updating recurrence:',
            errorMessage: t(
                'task.recurrenceUpdateError',
                'Failed to update recurrence'
            ),
            successMessage: t(
                'task.recurrenceUpdated',
                'Recurrence updated successfully'
            ),
        });
        setIsEditing(false);
    };

    const cancelEdit = () => {
        setIsEditing(false);
        setRecurrenceForm(buildRecurrenceForm(task));
    };

    return {
        parentTask,
        loadingParent,
        nextIterations,
        loadingIterations,
        refreshRecurringSetup,
        isEditing,
        recurrenceForm,
        startEdit,
        changeField,
        save,
        cancelEdit,
    };
};

export type TaskRecurrenceState = ReturnType<typeof useTaskRecurrence>;
