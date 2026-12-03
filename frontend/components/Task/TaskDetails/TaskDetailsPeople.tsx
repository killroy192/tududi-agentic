import React, { useEffect, useState } from 'react';
import { UserIcon } from '@heroicons/react/24/outline';
import { Person } from '../../../entities/Person';
import { fetchPeople } from '../../../utils/peopleService';
import { updateTask } from '../../../utils/tasksService';
import PersonDropdown from '../../Shared/PersonDropdown';
import { useTaskDetailsContext } from './TaskDetailsContext';

const TaskDetailsPeople: React.FC = () => {
    const { task, mutateTask } = useTaskDetailsContext();
    const [people, setPeople] = useState<Person[]>([]);

    useEffect(() => {
        fetchPeople()
            .catch(console.error)
            .then((p) => {
                if (p) setPeople(p);
            });
    }, []);

    const handleAssign = async (personUid: string | null) => {
        await mutateTask({
            request: (taskUid) =>
                updateTask(taskUid, { assigned_to: personUid }),
            writeMode: 'merge',
            errorLogLabel: 'Error assigning person:',
            errorMessage: 'Failed to update assignment',
            shouldRefreshTimeline: false,
        });
    };

    return (
        <div className="rounded-lg shadow-sm bg-white dark:bg-gray-900 border-2 border-gray-50 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700 transition-colors p-3">
            <div className="flex items-center gap-2 mb-2 text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                <UserIcon className="w-3.5 h-3.5" />
                Assigned To
            </div>
            <PersonDropdown
                personUid={task.assigned_to ?? null}
                people={people}
                onChange={handleAssign}
            />
        </div>
    );
};

export default TaskDetailsPeople;
