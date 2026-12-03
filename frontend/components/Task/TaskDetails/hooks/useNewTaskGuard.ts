import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { deleteTask } from '../../../../utils/tasksService';
import { useStore } from '../../../../store/useStore';

/**
 * Handles tasks opened right after creation (`location.state.isNew`): clears
 * the navigation flag, and deletes the task on leave unless
 * `markTaskModified` was called.
 */
export const useNewTaskGuard = (uid: string | undefined) => {
    const navigate = useNavigate();
    const location = useLocation();
    const isNewTask = location.state?.isNew === true;
    const isNewTaskRef = useRef(isNewTask);
    const taskModifiedRef = useRef(false);

    // Clear navigation state so refresh/back doesn't re-trigger edit mode
    useEffect(() => {
        if (isNewTask) {
            navigate(location.pathname, { replace: true, state: {} });
        }
    }, [isNewTask, navigate, location.pathname]);

    useEffect(() => {
        const taskUid = uid;
        return () => {
            if (isNewTaskRef.current && !taskModifiedRef.current && taskUid) {
                deleteTask(taskUid).catch((err) =>
                    console.error('Error cleaning up abandoned new task:', err)
                );
                const { tasks, setTasks } = useStore.getState().tasksStore;
                setTasks(tasks.filter((task) => task.uid !== taskUid));
            }
        };
    }, [uid]);

    const markTaskModified = useCallback(() => {
        taskModifiedRef.current = true;
    }, []);

    return { isNewTask, markTaskModified };
};
