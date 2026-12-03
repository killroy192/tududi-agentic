import { createContext, useContext } from 'react';
import { Task } from '../../../entities/Task';
import { MutateTask } from './hooks/useTaskMutation';
import { TaskRecurrenceState } from './hooks/useTaskRecurrence';
import { TaskSubtasksState } from './hooks/useTaskSubtasks';

export interface TaskDetailsContextValue {
    task: Task;
    mutateTask: MutateTask;
    markTaskModified: () => void;
    refreshTimeline: () => void;
    subtasks: TaskSubtasksState;
    recurrence: TaskRecurrenceState;
    setAttachmentCount: (count: number) => void;
}

export class TaskDetailsContextError extends Error {
    constructor() {
        super(
            'useTaskDetailsContext must be used within a TaskDetailsProvider'
        );
        this.name = 'TaskDetailsContextError';
    }
}

const TaskDetailsContext = createContext<TaskDetailsContextValue | null>(null);

export const TaskDetailsProvider = TaskDetailsContext.Provider;

export const useTaskDetailsContext = (): TaskDetailsContextValue => {
    const context = useContext(TaskDetailsContext);
    if (!context) {
        throw new TaskDetailsContextError();
    }
    return context;
};
