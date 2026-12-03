import { useEffect, useState } from 'react';
import { fetchTaskByUid } from '../../../../utils/tasksService';
import { useStore } from '../../../../store/useStore';

/** Reads the task from the store, fetching and appending it when missing. */
export const useTaskLoader = (uid: string | undefined) => {
    const task = useStore((state) =>
        state.tasksStore.tasks.find((storedTask) => storedTask.uid === uid)
    );
    const [loading, setLoading] = useState(!task);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const fetchTaskData = async () => {
            if (!uid) {
                setError('No task uid provided');
                setLoading(false);
                return;
            }

            if (!task) {
                try {
                    setLoading(true);
                    const fetchedTask = await fetchTaskByUid(uid);
                    const { tasks, setTasks } = useStore.getState().tasksStore;
                    setTasks([...tasks, fetchedTask]);
                } catch (fetchError) {
                    setError('Task not found');
                    console.error('Error fetching task:', fetchError);
                } finally {
                    setLoading(false);
                }
            }
        };

        fetchTaskData();
    }, [uid, task]);

    return { task, loading, error };
};
