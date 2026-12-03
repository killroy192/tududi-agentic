import React from 'react';
import TaskSubtasksSection from '../TaskForm/TaskSubtasksSection';
import { useTaskDetailsContext } from './TaskDetailsContext';

const TaskDetailsSubtasks: React.FC = () => {
    const {
        task,
        subtasks: { pendingSubtasks, setPendingSubtasks, saveSubtasks },
    } = useTaskDetailsContext();

    return (
        <div className="rounded-lg shadow-sm bg-white dark:bg-gray-900 border-2 border-gray-50 dark:border-gray-800 p-6">
            <TaskSubtasksSection
                parentTaskId={task.id!}
                subtasks={pendingSubtasks}
                onSubtasksChange={setPendingSubtasks}
                onSave={saveSubtasks}
            />
        </div>
    );
};

export default TaskDetailsSubtasks;
