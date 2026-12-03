import React, { useCallback, useRef, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import ConfirmDialog from '../Shared/ConfirmDialog';
import { Task } from '../../entities/Task';
import { Project } from '../../entities/Project';
import { Area } from '../../entities/Area';
import { updateTask, deleteTask } from '../../utils/tasksService';
import { createProject } from '../../utils/projectsService';
import { useStore } from '../../store/useStore';
import { useToast } from '../Shared/ToastContext';
import LoadingScreen from '../Shared/LoadingScreen';
import TaskTimeline from './TaskTimeline';
import {
    TaskDetailsHeader,
    TaskContentCard,
    TaskProjectCard,
    TaskAreaCard,
    TaskTagsCard,
    TaskSubtasksCard,
    TaskRecurrenceCard,
    TaskDueDateCard,
    TaskDeferUntilCard,
    TaskAttachmentsCard,
    TaskAssignedToCard,
} from './TaskDetails/';
import {
    getAreaLink,
    getProjectLink,
    getTagLink,
} from './TaskDetails/taskDetailsLinks';
import { TaskDetailsProvider } from './TaskDetails/TaskDetailsContext';
import { useNewTaskGuard } from './TaskDetails/hooks/useNewTaskGuard';
import { useTaskLoader } from './TaskDetails/hooks/useTaskLoader';
import { useTaskReferenceData } from './TaskDetails/hooks/useTaskReferenceData';
import { useTaskAttachmentCount } from './TaskDetails/hooks/useTaskAttachmentCount';
import { useTaskMutation } from './TaskDetails/hooks/useTaskMutation';
import { useTaskSubtasks } from './TaskDetails/hooks/useTaskSubtasks';
import { useTaskRecurrence } from './TaskDetails/hooks/useTaskRecurrence';
import { useTaskDateEditing } from './TaskDetails/hooks/useTaskDateEditing';
import TaskAIInsights, { TaskAIInsightsHandle } from '../AI/TaskAIInsights';

const getTagsErrorMessage = (error: unknown) => {
    const { details, message } = (error ?? {}) as {
        details?: unknown;
        message?: string;
    };
    if (Array.isArray(details) && details.length > 0) {
        return details.join('. ');
    }
    return message;
};

const TaskDetails: React.FC = () => {
    const { uid } = useParams<{ uid: string }>();
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useTranslation();
    const { isNewTask, markTaskModified } = useNewTaskGuard(uid);
    const { task, loading, error } = useTaskLoader(uid);
    useTaskReferenceData();

    const projects = useStore((state) => state.projectsStore.projects);
    const areas = useStore((state) => state.areasStore.areas);
    const tags = useStore((state) => state.tagsStore.tags);
    const hasLoadedTags = useStore((state) => state.tagsStore.hasLoaded);
    const isLoadingTags = useStore((state) => state.tagsStore.isLoading);
    const aiAssistantEnabled = useStore(
        (state) => state.userSettingsStore.aiAssistantEnabled
    );

    const [timelineRefreshKey, setTimelineRefreshKey] = useState(0);
    const refreshTimeline = useCallback(() => {
        setTimelineRefreshKey((prev) => prev + 1);
    }, []);
    const mutateTask = useTaskMutation({
        task,
        markTaskModified,
        refreshTimeline,
    });

    const { attachmentCount, setAttachmentCount } = useTaskAttachmentCount(
        task?.uid
    );
    const subtasks = useTaskSubtasks({ task, uid, mutateTask });
    const recurrence = useTaskRecurrence({ task, mutateTask });
    const dates = useTaskDateEditing({ task, mutateTask });

    const [activePill, setActivePill] = useState('overview');
    const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState(false);
    const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
    const { showSuccessToast, showErrorToast } = useToast();

    const aiInsightsRef = useRef<TaskAIInsightsHandle>(null);
    const [aiInsightsActive, setAiInsightsActive] = useState(false);
    const handleAiInsightsClick = useCallback(() => {
        aiInsightsRef.current?.activate();
    }, []);

    const handleProjectSelection = async (project: Project) => {
        await mutateTask({
            request: (taskUid) =>
                updateTask(taskUid, { project_id: project.id }),
            writeMode: 'replace',
            errorLogLabel: 'Error updating project:',
            errorMessage: t(
                'task.projectUpdateError',
                'Failed to update project'
            ),
            successMessage: t(
                'task.projectUpdated',
                'Project updated successfully'
            ),
        });
    };

    const handleClearProject = async () => {
        await mutateTask({
            request: (taskUid) => updateTask(taskUid, { project_id: null }),
            writeMode: 'replace',
            errorLogLabel: 'Error clearing project:',
            errorMessage: t(
                'task.projectClearError',
                'Failed to clear project'
            ),
            successMessage: t(
                'task.projectCleared',
                'Project cleared successfully'
            ),
        });
    };

    const handleProjectCreate = async (name: string) => {
        if (!name.trim()) return;

        await mutateTask({
            request: async (taskUid) => {
                const newProject = await createProject({ name });
                const { projects: currentProjects, setProjects } =
                    useStore.getState().projectsStore;
                setProjects([...currentProjects, newProject]);
                await updateTask(taskUid, { project_id: newProject.id });
            },
            writeMode: 'replace',
            errorLogLabel: 'Error creating project:',
            errorMessage: t('project.createError', 'Failed to create project'),
            successMessage: t(
                'project.createdAndAssigned',
                'Project created and assigned'
            ),
            rethrow: true,
        });
    };

    const handleAreaSelection = async (area: Area) => {
        await mutateTask({
            request: (taskUid) => updateTask(taskUid, { area_id: area.id }),
            writeMode: 'merge',
            errorLogLabel: 'Error updating area:',
            errorMessage: t('task.areaUpdateError', 'Failed to update area'),
            successMessage: t('task.areaUpdated', 'Area updated successfully'),
        });
    };

    const handleClearArea = async () => {
        await mutateTask({
            request: (taskUid) => updateTask(taskUid, { area_id: null }),
            writeMode: 'merge',
            errorLogLabel: 'Error clearing area:',
            errorMessage: t('task.areaClearError', 'Failed to clear area'),
            successMessage: t('task.areaCleared', 'Area cleared successfully'),
        });
    };

    const handleAssignPerson = async (personUid: string | null) => {
        await mutateTask({
            request: (taskUid) =>
                updateTask(taskUid, { assigned_to: personUid }),
            writeMode: 'merge',
            errorLogLabel: 'Error assigning person:',
            errorMessage: 'Failed to update assignment',
            shouldRefreshTimeline: false,
        });
    };

    const handleTagsUpdate = async (tagNames: string[]) => {
        const currentTags = task?.tags?.map((tag) => tag.name) || [];
        if (
            tagNames.length === currentTags.length &&
            tagNames.every((tag, idx) => tag === currentTags[idx])
        ) {
            return;
        }

        await mutateTask({
            request: (taskUid) =>
                updateTask(taskUid, {
                    tags: tagNames.map((name) => ({ name })),
                }),
            writeMode: 'replaceWithSubtaskFallback',
            errorLogLabel: 'Error updating tags:',
            errorMessage: t('task.tagsUpdateError', 'Failed to update tags'),
            getErrorMessage: getTagsErrorMessage,
            successMessage: t('task.tagsUpdated', 'Tags updated successfully'),
            rethrow: true,
        });
    };

    const handleContentUpdate = async (newContent: string) => {
        const trimmedContent = newContent.trim();
        if (trimmedContent === (task?.note || '').trim()) {
            return;
        }

        await mutateTask({
            request: (taskUid) => updateTask(taskUid, { note: trimmedContent }),
            writeMode: 'replace',
            errorLogLabel: 'Error updating task content:',
            errorMessage: t(
                'task.contentUpdateError',
                'Failed to update task content'
            ),
            successMessage: t(
                'task.contentUpdated',
                'Task content updated successfully'
            ),
            rethrow: true,
        });
    };

    const handleDeleteClick = () => {
        if (task) {
            setTaskToDelete(task);
            setIsConfirmDialogOpen(true);
        }
    };

    const handleCloseDeleteDialog = () => {
        setIsConfirmDialogOpen(false);
        setTaskToDelete(null);
    };

    const handleDeleteConfirm = async () => {
        if (taskToDelete?.uid) {
            try {
                markTaskModified();
                await deleteTask(taskToDelete.uid);
                showSuccessToast(
                    t('task.deleteSuccess', 'Task deleted successfully')
                );
                navigate(location.state?.from || '/today');
            } catch (error) {
                console.error('Error deleting task:', error);
                showErrorToast(t('task.deleteError', 'Failed to delete task'));
            }
        }
        handleCloseDeleteDialog();
    };

    if (loading) {
        return <LoadingScreen />;
    }

    if (error || !task) {
        return (
            <div className="flex justify-center px-4 lg:px-2">
                <div className="w-full max-w-5xl">
                    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center">
                        <ExclamationTriangleIcon className="h-24 w-24 text-gray-400 dark:text-gray-500 mx-auto mb-8" />
                        <h1 className="text-2xl font-medium text-gray-700 dark:text-gray-300 mb-4">
                            {error || t('task.notFound', 'Task Not Found')}
                        </h1>
                        <p className="text-lg text-gray-600 dark:text-gray-400 mb-8">
                            {t(
                                'task.notFoundDescription',
                                'The task you are looking for does not exist or has been deleted.'
                            )}
                        </p>
                        <button
                            onClick={() => navigate('/today')}
                            className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 transition-colors duration-200"
                        >
                            {t('common.goToToday', 'Go to Today')}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <TaskDetailsProvider
            value={{
                task,
                mutateTask,
                markTaskModified,
                refreshTimeline,
                subtasks,
                recurrence,
                setAttachmentCount,
            }}
        >
            <div className="px-4 lg:px-6 pt-4">
                <div className="w-full">
                    <TaskDetailsHeader
                        onDelete={handleDeleteClick}
                        getProjectLink={getProjectLink}
                        getTagLink={getTagLink}
                        activePill={activePill}
                        onPillChange={setActivePill}
                        onAiInsightsClick={
                            aiAssistantEnabled
                                ? handleAiInsightsClick
                                : undefined
                        }
                        aiInsightsActive={aiInsightsActive}
                        attachmentCount={attachmentCount}
                        autoEditTitle={isNewTask}
                    />

                    {aiAssistantEnabled && (
                        <div className="mb-4 mt-6">
                            <TaskAIInsights
                                ref={aiInsightsRef}
                                task={task}
                                project={
                                    projects.find(
                                        (project) =>
                                            project.id === task.project_id
                                    ) || null
                                }
                                onActiveChange={setAiInsightsActive}
                            />
                        </div>
                    )}

                    <div className="mb-6 mt-6">
                        {activePill === 'overview' && (
                            <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
                                <div className="lg:col-span-3 space-y-8">
                                    <TaskContentCard
                                        content={task.note || ''}
                                        onUpdate={handleContentUpdate}
                                    />
                                    <TaskSubtasksCard
                                        task={task}
                                        subtasks={subtasks.pendingSubtasks}
                                        onSubtasksChange={
                                            subtasks.setPendingSubtasks
                                        }
                                        onSave={subtasks.saveSubtasks}
                                    />
                                    <TaskRecurrenceCard
                                        task={task}
                                        parentTask={recurrence.parentTask}
                                        loadingParent={recurrence.loadingParent}
                                        isEditing={recurrence.isEditing}
                                        recurrenceForm={
                                            recurrence.recurrenceForm
                                        }
                                        onStartEdit={recurrence.startEdit}
                                        onChange={recurrence.changeField}
                                        onSave={recurrence.save}
                                        onCancel={recurrence.cancelEdit}
                                        loadingIterations={
                                            recurrence.loadingIterations
                                        }
                                        nextIterations={
                                            recurrence.nextIterations
                                        }
                                        canEdit={!task.recurring_parent_id}
                                    />
                                </div>

                                <div className="space-y-6">
                                    <TaskProjectCard
                                        task={task}
                                        projects={projects}
                                        onProjectSelect={handleProjectSelection}
                                        onProjectClear={handleClearProject}
                                        onProjectCreate={handleProjectCreate}
                                        getProjectLink={getProjectLink}
                                    />

                                    <TaskAreaCard
                                        task={task}
                                        areas={areas}
                                        onAreaSelect={handleAreaSelection}
                                        onAreaClear={handleClearArea}
                                        getAreaLink={getAreaLink}
                                    />

                                    <TaskAssignedToCard
                                        task={task}
                                        onAssign={handleAssignPerson}
                                    />

                                    <TaskTagsCard
                                        task={task}
                                        availableTags={tags}
                                        hasLoadedTags={hasLoadedTags}
                                        isLoadingTags={isLoadingTags}
                                        onUpdate={handleTagsUpdate}
                                        onLoadTags={() =>
                                            useStore
                                                .getState()
                                                .tagsStore.loadTags()
                                        }
                                        getTagLink={getTagLink}
                                    />

                                    <TaskDueDateCard
                                        task={task}
                                        isEditing={dates.isEditingDueDate}
                                        editedDueDate={dates.editedDueDate}
                                        onChangeDate={dates.setEditedDueDate}
                                        onStartEdit={dates.startDueDateEdit}
                                        onSave={dates.saveDueDate}
                                        onCancel={dates.cancelDueDateEdit}
                                    />

                                    <TaskDeferUntilCard
                                        task={task}
                                        isEditing={dates.isEditingDeferUntil}
                                        editedDeferUntil={
                                            dates.editedDeferUntil
                                        }
                                        onChangeDateTime={
                                            dates.setEditedDeferUntil
                                        }
                                        onStartEdit={dates.startDeferUntilEdit}
                                        onSave={dates.saveDeferUntil}
                                        onCancel={dates.cancelDeferUntilEdit}
                                    />
                                </div>
                            </div>
                        )}

                        {activePill === 'attachments' && (
                            <div className="grid grid-cols-1">
                                <TaskAttachmentsCard
                                    taskUid={task.uid}
                                    onAttachmentsCountChange={
                                        setAttachmentCount
                                    }
                                />
                            </div>
                        )}

                        {activePill === 'activity' && (
                            <div className="rounded-lg shadow-sm bg-white dark:bg-gray-900 border-2 border-gray-50 dark:border-gray-800 p-6">
                                <TaskTimeline
                                    taskUid={task.uid}
                                    refreshKey={timelineRefreshKey}
                                />
                            </div>
                        )}
                    </div>

                    {isConfirmDialogOpen && taskToDelete && (
                        <ConfirmDialog
                            title={t('task.deleteConfirmTitle', 'Delete Task')}
                            message={t(
                                'task.deleteConfirmMessage',
                                'Are you sure you want to delete this task? This action cannot be undone.'
                            )}
                            onConfirm={handleDeleteConfirm}
                            onCancel={handleCloseDeleteDialog}
                        />
                    )}
                </div>
            </div>
        </TaskDetailsProvider>
    );
};

export default TaskDetails;
