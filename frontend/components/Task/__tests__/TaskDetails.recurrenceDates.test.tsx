import { act, fireEvent, screen, within } from '@testing-library/react';
import {
    buildTask,
    flushPromises,
    getStoreTask,
    getTimelineRefreshKey,
    rejectOnNextTick,
    renderAndWaitForTask,
    resetTaskDetailsMocks,
    resolveOnNextTick,
    seedStore,
    TASK_UID,
} from './taskDetailsTestUtils';
import { capturedProps, tasksServiceMock, toastMock } from './taskDetailsMocks';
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

const PARENT_ID = 50;
const PARENT_UID = 'parent-uid';

const NOT_RECURRING_TEXT = 'Add recurrence details';
const NEXT_OCCURRENCES_TEXT = 'Next Occurrences';
const NEXT_OCCURRENCES_CHILD_TEXT = 'Next Occurrences After This';

const nextMacrotask = () =>
    new Promise<void>((resolve) => setTimeout(resolve, 0));

const toLocalDateString = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getRelativeDateString = (offsetDays: number): string => {
    const date = new Date();
    date.setDate(date.getDate() + offsetDays);
    return toLocalDateString(date);
};

const buildParentTask = (overrides: Partial<Task> = {}): Task =>
    buildTask({
        id: PARENT_ID,
        uid: PARENT_UID,
        name: 'Parent task',
        recurrence_type: 'weekly',
        ...overrides,
    });

const buildChildTask = (overrides: Partial<Task> = {}): Task =>
    buildTask({
        recurring_parent_id: PARENT_ID,
        recurring_parent_uid: PARENT_UID,
        ...overrides,
    });

/** fetchTaskByUid that serves the parent by uid and store copies otherwise. */
const mockFetchTaskByUidWithParent = (parentTask: Task) => {
    tasksServiceMock.fetchTaskByUid.mockImplementation(async (uid: string) => {
        await nextMacrotask();
        if (uid === parentTask.uid) return parentTask;
        const task = getStoreTask(uid);
        if (!task) throw new Error('Task not found');
        return { ...task };
    });
};

/** fetchTaskByUid that returns the store task merged with `overrides`. */
const mockRefetchedTask = (overrides: Partial<Task>) => {
    tasksServiceMock.fetchTaskByUid.mockImplementation(async (uid: string) => {
        await nextMacrotask();
        const task = getStoreTask(uid);
        if (!task) throw new Error('Task not found');
        return { ...task, ...overrides };
    });
};

const getRecurrenceCard = (markerText: string): HTMLElement => {
    const card = screen
        .getByText(markerText)
        .closest('div.rounded-lg.p-6') as HTMLElement | null;
    if (!card) throw new Error(`Recurrence card not found by "${markerText}"`);
    return card;
};

const startRecurrenceEdit = (markerText: string) => {
    fireEvent.click(getRecurrenceCard(markerText));
};

const isEditingRecurrence = () =>
    screen.queryByTestId('recurrence-form-type') !== null;

const changeRecurrence = (field: string, value: unknown) => {
    act(() => {
        capturedProps.TaskRecurrenceSection.onChange(field, value);
    });
};

const clickRecurrenceButton = async (name: 'Save' | 'Cancel') => {
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name }));
    });
    await flushPromises();
};

const switchPill = (name: 'Overview' | 'Attachments' | 'Activity') => {
    fireEvent.click(screen.getByRole('button', { name }));
};

const readTimelineRefreshKey = () => {
    switchPill('Activity');
    return getTimelineRefreshKey();
};

const updateStoreTask = async (overrides: Partial<Task>) => {
    act(() => {
        const { tasksStore } = useStore.getState();
        tasksStore.setTasks(
            tasksStore.tasks.map((task: Task) =>
                task.uid === TASK_UID ? { ...task, ...overrides } : task
            )
        );
    });
    await flushPromises();
};

const startDueDateEdit = () => {
    act(() => {
        capturedProps.TaskDueDateCard.onStartEdit();
    });
};

const saveDueDate = async (value: string) => {
    startDueDateEdit();
    act(() => {
        capturedProps.TaskDueDateCard.onChangeDate(value);
    });
    await act(async () => {
        await capturedProps.TaskDueDateCard.onSave();
    });
    await flushPromises();
};

const startDeferUntilEdit = () => {
    act(() => {
        capturedProps.TaskDeferUntilCard.onStartEdit();
    });
};

const saveDeferUntil = async (value: string) => {
    startDeferUntilEdit();
    act(() => {
        capturedProps.TaskDeferUntilCard.onChangeDateTime(value);
    });
    await act(async () => {
        await capturedProps.TaskDeferUntilCard.onSave();
    });
    await flushPromises();
};

describe('TaskDetails recurrence and dates', () => {
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
        resetTaskDetailsMocks();
        consoleErrorSpy = jest
            .spyOn(console, 'error')
            .mockImplementation(() => undefined);
    });

    afterEach(() => {
        consoleErrorSpy.mockRestore();
    });

    describe('recurrence iterations', () => {
        it('fetches next iterations by the task uid for a template task and lists them', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ recurrence_type: 'daily' })] });
            tasksServiceMock.fetchTaskNextIterations.mockImplementation(
                resolveOnNextTick([
                    { date: '2030-01-07', utc_date: '2030-01-07T00:00:00Z' },
                    { date: '2030-01-08', utc_date: '2030-01-08T00:00:00Z' },
                ])
            );

            // Act
            await renderAndWaitForTask();

            // Assert
            expect(
                tasksServiceMock.fetchTaskNextIterations
            ).toHaveBeenCalledTimes(1);
            expect(
                tasksServiceMock.fetchTaskNextIterations
            ).toHaveBeenCalledWith(TASK_UID);
            expect(tasksServiceMock.fetchTaskByUid).not.toHaveBeenCalled();
            const card = getRecurrenceCard(NEXT_OCCURRENCES_TEXT);
            const items = within(card).getAllByRole('listitem');
            expect(items).toHaveLength(2);
            expect(items[0]).toHaveTextContent('Monday');
            expect(items[1]).toHaveTextContent('Tuesday');
        });

        it('fetches the parent by recurring_parent_uid and then the iterations by the parent uid for a recurring child', async () => {
            // Arrange
            seedStore({ tasks: [buildChildTask()] });
            mockFetchTaskByUidWithParent(buildParentTask());
            tasksServiceMock.fetchTaskNextIterations.mockImplementation(
                resolveOnNextTick([
                    { date: '2030-01-09', utc_date: '2030-01-09T00:00:00Z' },
                ])
            );

            // Act
            await renderAndWaitForTask();

            // Assert
            expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledTimes(1);
            expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledWith(
                PARENT_UID
            );
            expect(
                tasksServiceMock.fetchTaskNextIterations
            ).toHaveBeenCalledTimes(1);
            expect(
                tasksServiceMock.fetchTaskNextIterations
            ).toHaveBeenCalledWith(PARENT_UID);
            expect(
                screen.getByText('This is an instance of a recurring task')
            ).toBeInTheDocument();
            expect(
                screen.getByRole('link', { name: 'Parent task' })
            ).toHaveAttribute('href', `/task/${PARENT_UID}`);
            const card = getRecurrenceCard(NEXT_OCCURRENCES_CHILD_TEXT);
            expect(within(card).getByText('Weekly')).toBeInTheDocument();
            const items = within(card).getAllByRole('listitem');
            expect(items).toHaveLength(1);
            expect(items[0]).toHaveTextContent('Wednesday');
        });

        it('fetches no iterations for a non-recurring task and shows the add-recurrence prompt', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ recurrence_type: 'none' })] });

            // Act
            await renderAndWaitForTask();

            // Assert
            expect(
                tasksServiceMock.fetchTaskNextIterations
            ).not.toHaveBeenCalled();
            expect(screen.getByText(NOT_RECURRING_TEXT)).toBeInTheDocument();
            expect(
                screen.queryByText(NEXT_OCCURRENCES_TEXT)
            ).not.toBeInTheDocument();
        });

        it('shows no upcoming occurrences when the iterations fetch fails', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ recurrence_type: 'daily' })] });
            tasksServiceMock.fetchTaskNextIterations.mockImplementation(
                rejectOnNextTick(new Error('boom'))
            );

            // Act
            await renderAndWaitForTask();

            // Assert
            const card = getRecurrenceCard(NEXT_OCCURRENCES_TEXT);
            expect(
                within(card).getByText('No upcoming occurrences.')
            ).toBeInTheDocument();
            expect(within(card).queryAllByRole('listitem')).toHaveLength(0);
        });
    });

    describe('recurrence editing', () => {
        it('makes the recurrence card non-editable for a recurring child', async () => {
            // Arrange
            seedStore({ tasks: [buildChildTask()] });
            mockFetchTaskByUidWithParent(buildParentTask());
            await renderAndWaitForTask();
            const card = getRecurrenceCard(NEXT_OCCURRENCES_CHILD_TEXT);

            // Act
            fireEvent.click(card);

            // Assert
            expect(card).not.toHaveAttribute('role');
            expect(card).toHaveAttribute('tabindex', '-1');
            expect(isEditingRecurrence()).toBe(false);
        });

        it('enters edit mode on card click with the form seeded from the task', async () => {
            // Arrange
            seedStore({
                tasks: [
                    buildTask({
                        recurrence_type: 'weekly',
                        recurrence_interval: 2,
                        recurrence_weekdays: [1, 3],
                        recurrence_end_date: '2031-01-01',
                        completion_based: true,
                    }),
                ],
            });
            await renderAndWaitForTask();
            const card = getRecurrenceCard(NEXT_OCCURRENCES_TEXT);
            expect(card).toHaveAttribute('role', 'button');

            // Act
            startRecurrenceEdit(NEXT_OCCURRENCES_TEXT);

            // Assert
            expect(
                screen.getByTestId('recurrence-form-type')
            ).toHaveTextContent('weekly');
            expect(capturedProps.TaskRecurrenceSection).toMatchObject({
                recurrenceType: 'weekly',
                recurrenceInterval: 2,
                recurrenceWeekdays: [1, 3],
                recurrenceEndDate: '2031-01-01',
                recurrenceWeekday: undefined,
                recurrenceMonthDay: undefined,
                recurrenceWeekOfMonth: undefined,
                completionBased: true,
            });
            expect(
                screen.getByRole('button', { name: 'Save' })
            ).toBeInTheDocument();
            expect(
                screen.getByRole('button', { name: 'Cancel' })
            ).toBeInTheDocument();
        });

        it('defaults the month day to today when switching to monthly with no month day', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ recurrence_type: 'none' })] });
            await renderAndWaitForTask();
            startRecurrenceEdit(NOT_RECURRING_TEXT);
            expect(
                capturedProps.TaskRecurrenceSection.recurrenceMonthDay
            ).toBeUndefined();

            // Act
            changeRecurrence('recurrence_type', 'monthly');

            // Assert
            expect(capturedProps.TaskRecurrenceSection).toMatchObject({
                recurrenceType: 'monthly',
                recurrenceMonthDay: new Date().getDate(),
            });
        });

        it('keeps an existing month day when switching to monthly', async () => {
            // Arrange
            seedStore({
                tasks: [
                    buildTask({
                        recurrence_type: 'daily',
                        recurrence_month_day: 15,
                    }),
                ],
            });
            await renderAndWaitForTask();
            startRecurrenceEdit(NEXT_OCCURRENCES_TEXT);

            // Act
            changeRecurrence('recurrence_type', 'monthly');

            // Assert
            expect(capturedProps.TaskRecurrenceSection.recurrenceMonthDay).toBe(
                15
            );
        });

        it.each([
            {
                recurrenceType: 'weekly',
                expected: {
                    recurrence_weekday: 2,
                    recurrence_weekdays: [1, 3],
                    recurrence_month_day: null,
                    recurrence_week_of_month: null,
                },
            },
            {
                recurrenceType: 'monthly',
                expected: {
                    recurrence_weekday: null,
                    recurrence_weekdays: null,
                    recurrence_month_day: 10,
                    recurrence_week_of_month: null,
                },
            },
            {
                recurrenceType: 'monthly_weekday',
                expected: {
                    recurrence_weekday: 2,
                    recurrence_weekdays: null,
                    recurrence_month_day: null,
                    recurrence_week_of_month: 2,
                },
            },
            {
                recurrenceType: 'daily',
                expected: {
                    recurrence_weekday: null,
                    recurrence_weekdays: null,
                    recurrence_month_day: null,
                    recurrence_week_of_month: null,
                },
            },
        ])(
            'nulls the fields that do not apply to $recurrenceType in the save payload',
            async ({ recurrenceType, expected }) => {
                // Arrange
                seedStore({ tasks: [buildTask({ recurrence_type: 'none' })] });
                await renderAndWaitForTask();
                startRecurrenceEdit(NOT_RECURRING_TEXT);
                changeRecurrence('recurrence_weekday', 2);
                changeRecurrence('recurrence_weekdays', [1, 3]);
                changeRecurrence('recurrence_month_day', 10);
                changeRecurrence('recurrence_week_of_month', 2);
                changeRecurrence('recurrence_interval', 3);
                changeRecurrence('recurrence_end_date', '2031-01-01');
                changeRecurrence('completion_based', true);
                changeRecurrence('recurrence_type', recurrenceType);

                // Act
                await clickRecurrenceButton('Save');

                // Assert
                expect(tasksServiceMock.updateTask).toHaveBeenCalledTimes(1);
                expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(
                    TASK_UID,
                    {
                        recurrence_type: recurrenceType,
                        recurrence_interval: 3,
                        recurrence_end_date: '2031-01-01',
                        completion_based: true,
                        ...expected,
                    }
                );
            }
        );

        it('defaults the interval to 1, the end date to null and weekly weekdays to an empty list', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ recurrence_type: 'none' })] });
            await renderAndWaitForTask();
            startRecurrenceEdit(NOT_RECURRING_TEXT);
            changeRecurrence('recurrence_type', 'weekly');
            changeRecurrence('recurrence_interval', 0);
            changeRecurrence('recurrence_end_date', '');
            changeRecurrence('recurrence_weekdays', null);

            // Act
            await clickRecurrenceButton('Save');

            // Assert
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                recurrence_type: 'weekly',
                recurrence_interval: 1,
                recurrence_end_date: null,
                recurrence_weekday: null,
                recurrence_weekdays: [],
                recurrence_month_day: null,
                recurrence_week_of_month: null,
                completion_based: false,
            });
        });

        it('re-fetches the task, replaces it in the store, toasts, closes edit mode and bumps the timeline after saving', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ recurrence_type: 'none' })] });
            await renderAndWaitForTask();
            startRecurrenceEdit(NOT_RECURRING_TEXT);
            changeRecurrence('recurrence_type', 'daily');
            mockRefetchedTask({ recurrence_type: 'daily', note: 'refetched' });

            // Act
            await clickRecurrenceButton('Save');

            // Assert
            expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledWith(
                TASK_UID
            );
            expect(getStoreTask()).toMatchObject({
                recurrence_type: 'daily',
                note: 'refetched',
            });
            expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                'Recurrence updated successfully'
            );
            expect(toastMock.showErrorToast).not.toHaveBeenCalled();
            expect(isEditingRecurrence()).toBe(false);
            expect(screen.getByText('Daily')).toBeInTheDocument();
            expect(readTimelineRefreshKey()).toBe(1);
        });

        it('shows an error toast, closes edit mode and keeps the timeline key when saving fails', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ recurrence_type: 'none' })] });
            await renderAndWaitForTask();
            startRecurrenceEdit(NOT_RECURRING_TEXT);
            changeRecurrence('recurrence_type', 'daily');
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(new Error('save failed'))
            );

            // Act
            await clickRecurrenceButton('Save');

            // Assert
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to update recurrence'
            );
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(tasksServiceMock.fetchTaskByUid).not.toHaveBeenCalled();
            expect(isEditingRecurrence()).toBe(false);
            expect(getStoreTask()?.recurrence_type).toBe('none');
            expect(readTimelineRefreshKey()).toBe(0);
        });

        it('exits edit mode without saving on cancel and re-opens with the task values', async () => {
            // Arrange
            seedStore({
                tasks: [
                    buildTask({
                        recurrence_type: 'daily',
                        recurrence_interval: 2,
                    }),
                ],
            });
            await renderAndWaitForTask();
            startRecurrenceEdit(NEXT_OCCURRENCES_TEXT);
            changeRecurrence('recurrence_type', 'weekly');
            changeRecurrence('recurrence_interval', 4);

            // Act
            await clickRecurrenceButton('Cancel');

            // Assert
            expect(isEditingRecurrence()).toBe(false);
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            startRecurrenceEdit(NEXT_OCCURRENCES_TEXT);
            expect(capturedProps.TaskRecurrenceSection).toMatchObject({
                recurrenceType: 'daily',
                recurrenceInterval: 2,
            });
        });

        it('keeps the recurrence edit state across a pill switch', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ recurrence_type: 'daily' })] });
            await renderAndWaitForTask();
            startRecurrenceEdit(NEXT_OCCURRENCES_TEXT);
            changeRecurrence('recurrence_type', 'weekly');

            // Act
            switchPill('Activity');
            expect(isEditingRecurrence()).toBe(false);
            switchPill('Overview');
            await flushPromises();

            // Assert
            expect(
                screen.getByTestId('recurrence-form-type')
            ).toHaveTextContent('weekly');
            expect(capturedProps.TaskRecurrenceSection.recurrenceType).toBe(
                'weekly'
            );
        });

        it('re-syncs the form from the store when the task recurrence fields change, discarding unsaved edits', async () => {
            // Arrange
            seedStore({
                tasks: [
                    buildTask({
                        recurrence_type: 'daily',
                        recurrence_interval: 1,
                    }),
                ],
            });
            await renderAndWaitForTask();
            startRecurrenceEdit(NEXT_OCCURRENCES_TEXT);
            changeRecurrence('recurrence_interval', 5);

            // Act
            await updateStoreTask({
                recurrence_type: 'monthly',
                recurrence_month_day: 20,
            });

            // Assert
            expect(isEditingRecurrence()).toBe(true);
            expect(capturedProps.TaskRecurrenceSection).toMatchObject({
                recurrenceType: 'monthly',
                recurrenceMonthDay: 20,
                recurrenceInterval: 1,
            });
        });
    });

    describe('due date', () => {
        it('closes edit mode without saving when the due date is unchanged', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ due_date: '2030-01-05' })] });
            await renderAndWaitForTask();

            // Act
            await saveDueDate('2030-01-05');

            // Assert
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(capturedProps.TaskDueDateCard.isEditing).toBe(false);
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(toastMock.showErrorToast).not.toHaveBeenCalled();
        });

        it('rejects a due date before the defer until date and stays in edit mode', async () => {
            // Arrange
            seedStore({
                tasks: [buildTask({ defer_until: '2030-01-10T09:00:00.000Z' })],
            });
            await renderAndWaitForTask();

            // Act
            await saveDueDate('2030-01-05');

            // Assert
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Due date cannot be before the defer until date'
            );
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(capturedProps.TaskDueDateCard.isEditing).toBe(true);
            expect(capturedProps.TaskDueDateCard.editedDueDate).toBe(
                '2030-01-05'
            );
        });

        it('allows a due date on the same UTC day as a later-in-the-day defer until', async () => {
            // Arrange
            seedStore({
                tasks: [buildTask({ defer_until: '2030-01-05T20:00:00.000Z' })],
            });
            await renderAndWaitForTask();

            // Act
            await saveDueDate('2030-01-05');

            // Assert
            expect(toastMock.showErrorToast).not.toHaveBeenCalled();
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                due_date: '2030-01-05',
            });
        });

        it('warns about a past due date but still saves it', async () => {
            // Arrange
            const yesterday = getRelativeDateString(-1);
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            // Act
            await saveDueDate(yesterday);

            // Assert
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Warning: You are setting a due date in the past'
            );
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                due_date: yesterday,
            });
            expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                'Due date updated successfully'
            );
        });

        it('does not warn when the due date is today', async () => {
            // Arrange
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();

            // Act
            await saveDueDate(getRelativeDateString(0));

            // Assert
            expect(toastMock.showErrorToast).not.toHaveBeenCalled();
            expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                'Due date updated successfully'
            );
        });

        it('saves, re-fetches into the store, toasts, closes edit mode and bumps the timeline on success', async () => {
            // Arrange
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();
            mockRefetchedTask({ due_date: '2030-01-05', note: 'refetched' });

            // Act
            await saveDueDate('2030-01-05');

            // Assert
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                due_date: '2030-01-05',
            });
            expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledWith(
                TASK_UID
            );
            expect(getStoreTask()).toMatchObject({
                due_date: '2030-01-05',
                note: 'refetched',
            });
            expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                'Due date updated successfully'
            );
            expect(capturedProps.TaskDueDateCard.isEditing).toBe(false);
            expect(readTimelineRefreshKey()).toBe(1);
        });

        it('sends null when the due date is cleared', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ due_date: '2030-01-05' })] });
            await renderAndWaitForTask();

            // Act
            await saveDueDate('');

            // Assert
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                due_date: null,
            });
        });

        it('resets the edited value, toasts and closes edit mode when saving fails', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ due_date: '2030-01-05' })] });
            await renderAndWaitForTask();
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(new Error('save failed'))
            );

            // Act
            await saveDueDate('2030-02-01');

            // Assert
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to update due date'
            );
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(capturedProps.TaskDueDateCard.editedDueDate).toBe(
                '2030-01-05'
            );
            expect(capturedProps.TaskDueDateCard.isEditing).toBe(false);
            expect(readTimelineRefreshKey()).toBe(0);
        });

        it('re-syncs the edited due date when the store task due date changes', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ due_date: '2030-01-05' })] });
            await renderAndWaitForTask();
            expect(capturedProps.TaskDueDateCard.editedDueDate).toBe(
                '2030-01-05'
            );

            // Act
            await updateStoreTask({ due_date: '2030-03-03' });

            // Assert
            expect(capturedProps.TaskDueDateCard.editedDueDate).toBe(
                '2030-03-03'
            );
        });
    });

    describe('defer until', () => {
        it('closes edit mode without saving when defer until is unchanged', async () => {
            // Arrange
            seedStore({
                tasks: [buildTask({ defer_until: '2030-01-05T09:00:00.000Z' })],
            });
            await renderAndWaitForTask();

            // Act
            await saveDeferUntil('2030-01-05T09:00:00.000Z');

            // Assert
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(capturedProps.TaskDeferUntilCard.isEditing).toBe(false);
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
        });

        it('rejects a defer until after the due date and stays in edit mode', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ due_date: '2030-01-05' })] });
            await renderAndWaitForTask();

            // Act
            await saveDeferUntil('2030-01-06T08:00:00.000Z');

            // Assert
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Defer until date cannot be after the due date'
            );
            expect(tasksServiceMock.updateTask).not.toHaveBeenCalled();
            expect(capturedProps.TaskDeferUntilCard.isEditing).toBe(true);
        });

        it('allows a defer until later on the due date UTC day', async () => {
            // Arrange
            seedStore({ tasks: [buildTask({ due_date: '2030-01-05' })] });
            await renderAndWaitForTask();

            // Act
            await saveDeferUntil('2030-01-05T22:00:00.000Z');

            // Assert
            expect(toastMock.showErrorToast).not.toHaveBeenCalled();
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                defer_until: '2030-01-05T22:00:00.000Z',
            });
        });

        it('saves a defer until after the due date for a recurring child', async () => {
            // Arrange
            seedStore({
                tasks: [buildChildTask({ due_date: '2030-01-05' })],
            });
            mockFetchTaskByUidWithParent(buildParentTask());
            await renderAndWaitForTask();

            // Act
            await saveDeferUntil('2030-01-06T08:00:00.000Z');

            // Assert
            expect(toastMock.showErrorToast).not.toHaveBeenCalled();
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                defer_until: '2030-01-06T08:00:00.000Z',
            });
            expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                'Defer until successfully updated'
            );
        });

        it('saves, re-fetches into the store, toasts, closes edit mode and bumps the timeline on success', async () => {
            // Arrange
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();
            mockRefetchedTask({
                defer_until: '2030-01-05T09:00:00.000Z',
                note: 'refetched',
            });

            // Act
            await saveDeferUntil('2030-01-05T09:00:00.000Z');

            // Assert
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                defer_until: '2030-01-05T09:00:00.000Z',
            });
            expect(tasksServiceMock.fetchTaskByUid).toHaveBeenCalledWith(
                TASK_UID
            );
            expect(getStoreTask()).toMatchObject({
                defer_until: '2030-01-05T09:00:00.000Z',
                note: 'refetched',
            });
            expect(toastMock.showSuccessToast).toHaveBeenCalledWith(
                'Defer until successfully updated'
            );
            expect(capturedProps.TaskDeferUntilCard.isEditing).toBe(false);
            expect(readTimelineRefreshKey()).toBe(1);
        });

        it('sends null when defer until is cleared', async () => {
            // Arrange
            seedStore({
                tasks: [buildTask({ defer_until: '2030-01-05T09:00:00.000Z' })],
            });
            await renderAndWaitForTask();

            // Act
            await saveDeferUntil('');

            // Assert
            expect(tasksServiceMock.updateTask).toHaveBeenCalledWith(TASK_UID, {
                defer_until: null,
            });
        });

        it('shows the error message, resets the edited value and closes edit mode when saving fails', async () => {
            // Arrange
            seedStore({
                tasks: [buildTask({ defer_until: '2030-01-05T09:00:00.000Z' })],
            });
            await renderAndWaitForTask();
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick(new Error('Defer beyond recurrence end'))
            );

            // Act
            await saveDeferUntil('2030-01-07T09:00:00.000Z');

            // Assert
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Defer beyond recurrence end'
            );
            expect(toastMock.showSuccessToast).not.toHaveBeenCalled();
            expect(capturedProps.TaskDeferUntilCard.editedDeferUntil).toBe(
                '2030-01-05T09:00:00.000Z'
            );
            expect(capturedProps.TaskDeferUntilCard.isEditing).toBe(false);
            expect(readTimelineRefreshKey()).toBe(0);
        });

        it('falls back to the generic error toast when the error has no message', async () => {
            // Arrange
            seedStore({ tasks: [buildTask()] });
            await renderAndWaitForTask();
            tasksServiceMock.updateTask.mockImplementation(
                rejectOnNextTick({})
            );

            // Act
            await saveDeferUntil('2030-01-07T09:00:00.000Z');

            // Assert
            expect(toastMock.showErrorToast).toHaveBeenCalledWith(
                'Failed to update defer until'
            );
            expect(capturedProps.TaskDeferUntilCard.editedDeferUntil).toBe('');
        });

        it('does not re-sync the edited defer until when the store task changes', async () => {
            // Arrange
            seedStore({
                tasks: [buildTask({ defer_until: '2030-01-05T09:00:00.000Z' })],
            });
            await renderAndWaitForTask();

            // Act
            await updateStoreTask({ defer_until: '2030-02-02T09:00:00.000Z' });

            // Assert
            expect(capturedProps.TaskDeferUntilCard.task.defer_until).toBe(
                '2030-02-02T09:00:00.000Z'
            );
            expect(capturedProps.TaskDeferUntilCard.editedDeferUntil).toBe(
                '2030-01-05T09:00:00.000Z'
            );
        });
    });
});
