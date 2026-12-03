import React, { forwardRef } from 'react';
import TaskAIInsights, { TaskAIInsightsHandle } from '../../AI/TaskAIInsights';
import { useStore } from '../../../store/useStore';
import { useTaskDetailsContext } from './TaskDetailsContext';

interface TaskDetailsAIProps {
    onActiveChange: (active: boolean) => void;
}

const TaskDetailsAI = forwardRef<TaskAIInsightsHandle, TaskDetailsAIProps>(
    ({ onActiveChange }, ref) => {
        const { task } = useTaskDetailsContext();
        const aiAssistantEnabled = useStore(
            (state) => state.userSettingsStore.aiAssistantEnabled
        );
        const project = useStore(
            (state) =>
                state.projectsStore.projects.find(
                    (storedProject) => storedProject.id === task.project_id
                ) || null
        );

        if (!aiAssistantEnabled) {
            return null;
        }

        return (
            <div className="mb-4 mt-6">
                <TaskAIInsights
                    ref={ref}
                    task={task}
                    project={project}
                    onActiveChange={onActiveChange}
                />
            </div>
        );
    }
);

TaskDetailsAI.displayName = 'TaskDetailsAI';

export default TaskDetailsAI;
