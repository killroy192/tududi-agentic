import { act, fireEvent, screen } from '@testing-library/react';
import {
    buildTask,
    flushPromises,
    getStoreTask,
    renderAndWaitForTask,
    renderTaskDetails,
    resetTaskDetailsMocks,
    resolveOnNextTick,
    seedStore,
    TASK_UID,
} from './taskDetailsTestUtils';
import {
    aiActivateMock,
    capturedProps,
    tasksServiceMock,
} from './taskDetailsMocks';
import { useStore } from '../../../store/useStore';
import { Task } from '../../../entities/Task';

jest.mock(
    'react-i18next',
    () => jest.requireActual('./taskDetailsMocks').i18nModule
);
jest.mock(
    '../../../i18n',
    () => jest.requireActual('./taskDetailsMocks').appI18nModule
);
jest.mock(
    '../../Shared/ToastContext',
    () => jest.requireActual('./taskDetailsMocks').toastContextModule
);
jest.mock(
    '../../../utils/tasksService',
    () => jest.requireActual('./taskDetailsMocks').tasksServiceModule
);
jest.mock(
    '../../../utils/projectsService',
    () => jest.requireActual('./taskDetailsMocks').projectsServiceModule
);
jest.mock('../../../utils/attachmentsService', () =>
    jest.requireActual('./taskDetailsMocks').createAttachmentsServiceModule()
);
jest.mock(
    '../../../utils/peopleService',
    () => jest.requireActual('./taskDetailsMocks').peopleServiceModule
);
jest.mock(
    '../../../utils/tagsService',
    () => jest.requireActual('./taskDetailsMocks').tagsServiceModule
);
jest.mock(
    '../../../utils/areasService',
    () => jest.requireActual('./taskDetailsMocks').areasServiceModule
);
jest.mock(
    '../../../utils/profileService',
    () => jest.requireActual('./taskDetailsMocks').profileServiceModule
);
jest.mock(
    '../TaskTimeline',
    () => jest.requireActual('./taskDetailsMocks').taskTimelineModule
);
jest.mock(
    '../../AI/TaskAIInsights',
    () => jest.requireActual('./taskDetailsMocks').taskAIInsightsModule
);
jest.mock(
    '../TaskStatusControl',
    () => jest.requireActual('./taskDetailsMocks').taskStatusControlModule
);
jest.mock(
    '../TaskForm/TaskSubtasksSection',
    () => jest.requireActual('./taskDetailsMocks').taskSubtasksSectionModule
);
jest.mock(
    '../../Tag/TagInput',
    () => jest.requireActual('./taskDetailsMocks').tagInputModule
);
jest.mock(
    '../../Shared/PersonDropdown',
    () => jest.requireActual('./taskDetailsMocks').personDropdownModule
);
jest.mock(
    '../TaskForm/TaskRecurrenceSection',
    () => jest.requireActual('./taskDetailsMocks').taskRecurrenceSectionModule
);
jest.mock(
    '../TaskDetails/TaskContentCard',
    () => jest.requireActual('./taskDetailsMocks').taskContentCardModule
);
jest.mock(
    '../TaskDetails/TaskProjectCard',
    () => jest.requireActual('./taskDetailsMocks').taskProjectCardModule
);
jest.mock(
    '../TaskDetails/TaskAreaCard',
    () => jest.requireActual('./taskDetailsMocks').taskAreaCardModule
);
jest.mock(
    '../TaskDetails/TaskDueDateCard',
    () => jest.requireActual('./taskDetailsMocks').taskDueDateCardModule
);
jest.mock(
    '../TaskDetails/TaskDeferUntilCard',
    () => jest.requireActual('./taskDetailsMocks').taskDeferUntilCardModule
);

const OVERDUE_TEXT =
    "This task was in your plan yesterday and wasn't completed.";
const DAY_MS = 24 * 60 * 60 * 1000;

const daysAgoIso = (days: number) =>
    new Date(Date.now() - days * DAY_MS).toISOString();

const localDateString = (offsetDays: number) => {
    const date = new Date();
    date.setDate(date.getDate() + offsetDays);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const buildOverdueTask = (overrides: Partial<Task> = {}) =>
    buildTask({
        status: 'in_progress',
        created_at: daysAgoIso(2),
        ...overrides,
    });

const replaceStoreTask = (changes: Partial<Task>) => {
    act(() => {
        const { tasksStore } = useStore.getState();
        tasksStore.setTasks(
            tasksStore.tasks.map((task: Task) =>
                task.uid === TASK_UID ? { ...task, ...changes } : task
            )
        );
    });
};

const getOverdueToggle = () =>
    screen.getByRole('button', { name: 'Show overdue warning' });

const queryOverdueToggle = () =>
    screen.queryByRole('button', { name: 'Show overdue warning' });

const openOverdueBubble = () => {
    fireEvent.click(getOverdueToggle());
    expect(screen.getByText(OVERDUE_TEXT)).toBeInTheDocument();
};

describe('TaskDetails header and AI', () => {
    beforeEach(() => {
        resetTaskDetailsMocks();
    });

    describe('overdue bubble', () => {
        it('shows the overdue toggle for an in-plan task created before today', async () => {
            seedStore({ tasks: [buildOverdueTask()] });

            await renderAndWaitForTask();

            expect(getOverdueToggle()).toBeInTheDocument();
            expect(screen.queryByText(OVERDUE_TEXT)).not.toBeInTheDocument();
        });

        it('does not show the overdue toggle for a task created today', async () => {
            seedStore({ tasks: [buildTask({ status: 'in_progress' })] });

            await renderAndWaitForTask();

            expect(queryOverdueToggle()).not.toBeInTheDocument();
        });

        it('does not show the overdue toggle for an old task that is not in the today plan', async () => {
            seedStore({
                tasks: [
                    buildTask({
                        status: 'not_started',
                        created_at: daysAgoIso(2),
                    }),
                ],
            });

            await renderAndWaitForTask();

            expect(queryOverdueToggle()).not.toBeInTheDocument();
        });

        it('does not show the overdue toggle for an old in-plan task that has completed_at set', async () => {
            seedStore({
                tasks: [
                    buildOverdueTask({
                        completed_at: new Date().toISOString(),
                    }),
                ],
            });

            await renderAndWaitForTask();

            expect(queryOverdueToggle()).not.toBeInTheDocument();
        });

        it('opens the bubble on the first toggle click and closes it on the second', async () => {
            seedStore({ tasks: [buildOverdueTask()] });
            await renderAndWaitForTask();

            fireEvent.click(getOverdueToggle());
            expect(screen.getByText(OVERDUE_TEXT)).toBeInTheDocument();

            fireEvent.click(getOverdueToggle());
            expect(screen.queryByText(OVERDUE_TEXT)).not.toBeInTheDocument();
        });

        it('closes the bubble with its Close button', async () => {
            seedStore({ tasks: [buildOverdueTask()] });
            await renderAndWaitForTask();
            openOverdueBubble();

            fireEvent.click(screen.getByRole('button', { name: 'Close' }));

            expect(screen.queryByText(OVERDUE_TEXT)).not.toBeInTheDocument();
            expect(getOverdueToggle()).toBeInTheDocument();
        });

        it('closes the bubble on a mousedown outside of it', async () => {
            seedStore({ tasks: [buildOverdueTask()] });
            await renderAndWaitForTask();
            openOverdueBubble();

            fireEvent.mouseDown(document.body);

            expect(screen.queryByText(OVERDUE_TEXT)).not.toBeInTheDocument();
        });

        it('closes the bubble on a mousedown on another header element', async () => {
            seedStore({ tasks: [buildOverdueTask()] });
            await renderAndWaitForTask();
            openOverdueBubble();

            fireEvent.mouseDown(
                screen.getByRole('heading', { name: 'Test task' })
            );

            expect(screen.queryByText(OVERDUE_TEXT)).not.toBeInTheDocument();
        });

        it('keeps the bubble open on a mousedown inside the bubble', async () => {
            seedStore({ tasks: [buildOverdueTask()] });
            await renderAndWaitForTask();
            openOverdueBubble();

            fireEvent.mouseDown(screen.getByText(OVERDUE_TEXT));

            expect(screen.getByText(OVERDUE_TEXT)).toBeInTheDocument();
        });

        it('keeps the bubble open on a mousedown on the toggle button', async () => {
            seedStore({ tasks: [buildOverdueTask()] });
            await renderAndWaitForTask();
            openOverdueBubble();

            fireEvent.mouseDown(getOverdueToggle());

            expect(screen.getByText(OVERDUE_TEXT)).toBeInTheDocument();
        });

        it('hides the bubble and toggle when the store task is marked done, and keeps the bubble closed if it becomes overdue again', async () => {
            seedStore({ tasks: [buildOverdueTask()] });
            await renderAndWaitForTask();
            openOverdueBubble();

            replaceStoreTask({ status: 'done' });

            expect(screen.queryByText(OVERDUE_TEXT)).not.toBeInTheDocument();
            expect(queryOverdueToggle()).not.toBeInTheDocument();

            replaceStoreTask({ status: 'in_progress' });

            expect(getOverdueToggle()).toBeInTheDocument();
            expect(screen.queryByText(OVERDUE_TEXT)).not.toBeInTheDocument();
        });

        it('hides the bubble when the store task gets completed_at set', async () => {
            seedStore({ tasks: [buildOverdueTask()] });
            await renderAndWaitForTask();
            openOverdueBubble();

            replaceStoreTask({ completed_at: new Date().toISOString() });

            expect(screen.queryByText(OVERDUE_TEXT)).not.toBeInTheDocument();
            expect(queryOverdueToggle()).not.toBeInTheDocument();
        });

        it('hides the bubble after the completion toggle flow completes the task', async () => {
            seedStore({ tasks: [buildOverdueTask()] });
            tasksServiceMock.toggleTaskCompletion.mockImplementation(
                resolveOnNextTick({
                    status: 'done',
                    completed_at: new Date().toISOString(),
                })
            );
            await renderAndWaitForTask();
            openOverdueBubble();

            fireEvent.click(
                screen.getByRole('button', { name: 'stub-toggle-completion' })
            );
            await flushPromises();

            expect(getStoreTask()?.status).toBe('done');
            expect(screen.queryByText(OVERDUE_TEXT)).not.toBeInTheDocument();
            expect(queryOverdueToggle()).not.toBeInTheDocument();
        });
    });

    describe('past-due badge', () => {
        it('shows the Past Due badge when the due date is before today', async () => {
            seedStore({
                tasks: [buildTask({ due_date: localDateString(-1) })],
            });

            await renderAndWaitForTask();

            expect(screen.getByText('Past Due')).toBeInTheDocument();
        });

        it('does not show the Past Due badge when the due date is today', async () => {
            seedStore({ tasks: [buildTask({ due_date: localDateString(0) })] });

            await renderAndWaitForTask();

            expect(screen.queryByText('Past Due')).not.toBeInTheDocument();
        });

        it('does not show the Past Due badge when there is no due date', async () => {
            seedStore({ tasks: [buildTask()] });

            await renderAndWaitForTask();

            expect(screen.queryByText('Past Due')).not.toBeInTheDocument();
        });

        it('does not show the Past Due badge for a completed task with a past due date', async () => {
            seedStore({
                tasks: [
                    buildTask({
                        due_date: localDateString(-1),
                        status: 'done',
                        completed_at: new Date().toISOString(),
                    }),
                ],
            });

            await renderAndWaitForTask();

            expect(screen.queryByText('Past Due')).not.toBeInTheDocument();
        });
    });

    describe('AI insights', () => {
        it('renders neither the insights panel nor the header button when the assistant is disabled', async () => {
            seedStore({ tasks: [buildTask()], aiAssistantEnabled: false });

            await renderAndWaitForTask();

            expect(
                screen.queryByTestId('stub-TaskAIInsights')
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('button', { name: 'AI Insights' })
            ).not.toBeInTheDocument();
        });

        it('renders the insights panel and an unpressed header button when the assistant is enabled', async () => {
            seedStore({ tasks: [buildTask()], aiAssistantEnabled: true });

            await renderAndWaitForTask();

            expect(
                screen.getByTestId('stub-TaskAIInsights')
            ).toBeInTheDocument();
            expect(
                screen.getByRole('button', { name: 'AI Insights' })
            ).toHaveAttribute('aria-pressed', 'false');
        });

        it('activates the insights once and marks the header button pressed when clicked', async () => {
            seedStore({ tasks: [buildTask()], aiAssistantEnabled: true });
            await renderAndWaitForTask();

            fireEvent.click(
                screen.getByRole('button', { name: 'AI Insights' })
            );

            expect(aiActivateMock).toHaveBeenCalledTimes(1);
            expect(
                screen.getByRole('button', { name: 'AI Insights' })
            ).toHaveAttribute('aria-pressed', 'true');
        });

        it('passes the store task to the insights panel', async () => {
            seedStore({ tasks: [buildTask()], aiAssistantEnabled: true });

            await renderAndWaitForTask();

            expect(capturedProps.TaskAIInsights.task.uid).toBe(TASK_UID);
        });

        it('resolves the project prop from task.project_id against the projects store', async () => {
            seedStore({
                tasks: [buildTask({ project_id: 5 })],
                projects: [
                    { id: 4, uid: 'project-4', name: 'Other project' },
                    { id: 5, uid: 'project-5', name: 'Alpha project' },
                ],
                aiAssistantEnabled: true,
            });

            await renderAndWaitForTask();

            expect(screen.getByTestId('ai-project-name')).toHaveTextContent(
                'Alpha project'
            );
            expect(capturedProps.TaskAIInsights.project).toMatchObject({
                id: 5,
                name: 'Alpha project',
            });
        });

        it('passes a null project when no project matches task.project_id', async () => {
            seedStore({
                tasks: [buildTask({ project_id: 42 })],
                projects: [{ id: 5, uid: 'project-5', name: 'Alpha project' }],
                aiAssistantEnabled: true,
            });

            await renderAndWaitForTask();

            expect(capturedProps.TaskAIInsights.project).toBeNull();
            expect(screen.getByTestId('ai-project-name')).toHaveTextContent('');
        });

        it('passes a null project when the task has no project_id', async () => {
            seedStore({
                tasks: [buildTask()],
                projects: [{ id: 5, uid: 'project-5', name: 'Alpha project' }],
                aiAssistantEnabled: true,
            });

            await renderAndWaitForTask();

            expect(capturedProps.TaskAIInsights.project).toBeNull();
        });
    });

    describe('title editing', () => {
        it('opens the title editor on mount for a new task', async () => {
            seedStore({ tasks: [buildTask()] });

            renderTaskDetails({ state: { isNew: true } });
            await flushPromises();

            expect(screen.getByPlaceholderText('Enter task title')).toHaveValue(
                'Test task'
            );
            expect(
                screen.queryByRole('heading', { name: 'Test task' })
            ).not.toBeInTheDocument();
        });

        it('shows the task name as a heading and no title editor for an existing task', async () => {
            seedStore({ tasks: [buildTask()] });

            await renderAndWaitForTask();

            expect(
                screen.getByRole('heading', { name: 'Test task' })
            ).toBeInTheDocument();
            expect(
                screen.queryByPlaceholderText('Enter task title')
            ).not.toBeInTheDocument();
        });

        it('opens the title editor when the heading is clicked', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            fireEvent.click(screen.getByRole('heading', { name: 'Test task' }));

            expect(screen.getByPlaceholderText('Enter task title')).toHaveValue(
                'Test task'
            );
        });

        it('cancels the title edit on Escape without calling updateTask', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();
            fireEvent.click(screen.getByRole('heading', { name: 'Test task' }));
            const input = screen.getByPlaceholderText('Enter task title');
            fireEvent.change(input, { target: { value: 'Renamed task' } });

            fireEvent.keyDown(input, { key: 'Escape' });
            await flushPromises();

            expect(
                screen.getByRole('heading', { name: 'Test task' })
            ).toBeInTheDocument();
            expect(
                screen.queryByPlaceholderText('Enter task title')
            ).not.toBeInTheDocument();
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
        });

        it('cancels the auto-opened title edit of a new task on Escape without calling updateTask', async () => {
            seedStore({ tasks: [buildTask()] });
            renderTaskDetails({ state: { isNew: true } });
            await flushPromises();

            fireEvent.keyDown(screen.getByPlaceholderText('Enter task title'), {
                key: 'Escape',
            });
            await flushPromises();

            expect(
                screen.getByRole('heading', { name: 'Test task' })
            ).toBeInTheDocument();
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
        });
    });

    describe('pills', () => {
        it('shows the overview cards by default', async () => {
            seedStore({ tasks: [buildTask()] });

            await renderAndWaitForTask();

            expect(
                screen.getByTestId('stub-TaskContentCard')
            ).toBeInTheDocument();
            expect(
                screen.getByTestId('stub-TaskProjectCard')
            ).toBeInTheDocument();
            expect(
                screen.queryByTestId('stub-TaskTimeline')
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText('Click to upload')
            ).not.toBeInTheDocument();
        });

        it('unmounts the overview and shows the attachments card on the Attachments pill', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            fireEvent.click(
                screen.getByRole('button', { name: 'Attachments' })
            );

            expect(
                await screen.findByText('Click to upload')
            ).toBeInTheDocument();
            expect(
                screen.queryByTestId('stub-TaskContentCard')
            ).not.toBeInTheDocument();
            expect(
                screen.queryByTestId('stub-TaskProjectCard')
            ).not.toBeInTheDocument();
        });

        it('shows the timeline for the task on the Activity pill', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            fireEvent.click(screen.getByRole('button', { name: 'Activity' }));

            expect(screen.getByTestId('stub-TaskTimeline')).toBeInTheDocument();
            expect(capturedProps.TaskTimeline.taskUid).toBe(TASK_UID);
            expect(
                screen.queryByTestId('stub-TaskContentCard')
            ).not.toBeInTheDocument();
        });

        it('restores the overview cards when switching back to Overview', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();
            fireEvent.click(screen.getByRole('button', { name: 'Activity' }));

            fireEvent.click(screen.getByRole('button', { name: 'Overview' }));

            expect(
                screen.getByTestId('stub-TaskContentCard')
            ).toBeInTheDocument();
            expect(
                screen.queryByTestId('stub-TaskTimeline')
            ).not.toBeInTheDocument();
        });
    });

    describe('header links', () => {
        // Switching to Activity unmounts the overview cards (the tags card
        // renders its own tag links), so only the header links remain.
        const showOnlyHeaderLinks = () => {
            fireEvent.click(screen.getByRole('button', { name: 'Activity' }));
        };

        it('links the project with uid and slug when the project has a uid', async () => {
            seedStore({
                tasks: [
                    buildTask({
                        project_id: 7,
                        Project: {
                            id: 7,
                            uid: 'proj-uid',
                            name: '  My Cool Project! 2.0 ',
                        },
                    }),
                ],
            });
            await renderAndWaitForTask();

            showOnlyHeaderLinks();

            expect(
                screen.getByRole('link', { name: /My Cool Project! 2\.0/ })
            ).toHaveAttribute('href', '/project/proj-uid-my-cool-project-2-0');
        });

        it('links the project by id when the project has no uid', async () => {
            seedStore({
                tasks: [
                    buildTask({
                        project_id: 7,
                        Project: { id: 7, name: 'Legacy project' },
                    }),
                ],
            });
            await renderAndWaitForTask();

            showOnlyHeaderLinks();

            expect(
                screen.getByRole('link', { name: 'Legacy project' })
            ).toHaveAttribute('href', '/project/7');
        });

        it('links tags with uid and slug, or by encoded name without a uid', async () => {
            seedStore({
                tasks: [
                    buildTask({
                        tags: [
                            { id: 1, uid: 'tag-uid', name: 'Home Office' },
                            { id: 2, name: 'urgent & now' },
                        ],
                    }),
                ],
            });
            await renderAndWaitForTask();

            showOnlyHeaderLinks();

            expect(
                screen.getByRole('link', { name: 'Home Office' })
            ).toHaveAttribute('href', '/tag/tag-uid-home-office');
            expect(
                screen.getByRole('link', { name: 'urgent & now' })
            ).toHaveAttribute('href', '/tag/urgent%20%26%20now');
        });

        it('renders no project or tag links when the task has neither', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            showOnlyHeaderLinks();

            expect(screen.queryAllByRole('link')).toHaveLength(0);
        });
    });

    describe('more actions menu', () => {
        it('opens the delete confirm dialog from the Delete item', async () => {
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            fireEvent.click(
                screen.getByRole('button', { name: 'More actions' })
            );
            fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

            expect(screen.getByText('Delete Task')).toBeInTheDocument();
            expect(
                screen.getByTestId('confirm-dialog-confirm')
            ).toBeInTheDocument();
            expect(tasksServiceMock.deleteTask).not.toHaveBeenCalled();
        });
    });
});
