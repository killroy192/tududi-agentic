import { fireEvent, screen } from '@testing-library/react';
import {
    buildTask,
    getTimelineRefreshKey,
    renderAndWaitForTask,
    resetTaskDetailsMocks,
    seedStore,
} from './taskDetailsTestUtils';
import { tasksServiceMock } from './taskDetailsMocks';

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

describe('TaskDetails page harness', () => {
    beforeEach(() => {
        resetTaskDetailsMocks();
    });

    it('renders a task that is already in the store without fetching it', async () => {
        seedStore({ tasks: [buildTask()] });

        await renderAndWaitForTask();

        expect(tasksServiceMock.fetchTaskByUid).not.toHaveBeenCalled();
        expect(tasksServiceMock.fetchSubtasks).toHaveBeenCalledWith(
            'task-uid-1'
        );
        expect(screen.getByTestId('stub-TaskContentCard')).toBeInTheDocument();
        expect(
            screen.getByTestId('stub-TaskSubtasksSection')
        ).toBeInTheDocument();
    });

    it('exposes the timeline refresh key on the activity pill', async () => {
        seedStore({ tasks: [buildTask()] });
        await renderAndWaitForTask();

        fireEvent.click(screen.getByRole('button', { name: 'Activity' }));

        expect(
            await screen.findByTestId('stub-TaskTimeline')
        ).toBeInTheDocument();
        expect(getTimelineRefreshKey()).toBe(0);
    });
});
