import React from 'react';
import { render, screen, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import TaskDetails from '../TaskDetails';
import { useStore } from '../../../store/useStore';
import { Task } from '../../../entities/Task';
import { fetchAreas } from '../../../utils/areasService';
import { fetchTags } from '../../../utils/tagsService';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, fallback?: string) => fallback ?? key,
    }),
}));

jest.mock('../../../i18n', () => ({
    __esModule: true,
    default: { language: 'en', t: (key: string) => key },
}));

jest.mock('../../../utils/areasService', () => ({
    fetchAreas: jest.fn(),
}));

jest.mock('../../../utils/tagsService', () => ({
    fetchTags: jest.fn(),
}));

jest.mock('../../../utils/tasksService', () => ({
    updateTask: jest.fn(),
    deleteTask: jest.fn().mockResolvedValue(undefined),
    fetchTaskByUid: jest.fn(),
    fetchTaskNextIterations: jest.fn().mockResolvedValue([]),
    fetchSubtasks: jest.fn().mockResolvedValue([]),
    toggleTaskCompletion: jest.fn(),
}));

jest.mock('../../../utils/attachmentsService', () => ({
    fetchAttachments: jest.fn().mockResolvedValue([]),
}));

jest.mock('../../../utils/projectsService', () => ({
    createProject: jest.fn(),
}));

jest.mock('../../Shared/ToastContext', () => ({
    useToast: () => ({
        showSuccessToast: jest.fn(),
        showErrorToast: jest.fn(),
    }),
}));

jest.mock('../../Shared/ConfirmDialog', () => () => null);
jest.mock('../TaskTimeline', () => () => null);
jest.mock('../../AI/TaskAIInsights', () => {
    const ReactActual = jest.requireActual('react');
    return {
        __esModule: true,
        default: ReactActual.forwardRef(() => null),
    };
});

jest.mock('../TaskDetails/index', () => ({
    TaskDetailsHeader: ({ task }: { task: { name: string } }) => (
        <h1>{task.name}</h1>
    ),
    TaskContentCard: () => null,
    TaskProjectCard: () => null,
    TaskAreaCard: () => null,
    TaskTagsCard: () => null,
    TaskSubtasksCard: () => null,
    TaskRecurrenceCard: () => null,
    TaskDueDateCard: () => null,
    TaskDeferUntilCard: () => null,
    TaskAttachmentsCard: () => null,
    TaskAssignedToCard: () => null,
}));

const mockedFetchAreas = fetchAreas as jest.MockedFunction<typeof fetchAreas>;
const mockedFetchTags = fetchTags as jest.MockedFunction<typeof fetchTags>;

const TASK_UID = 'kan21task';
const task = {
    id: 1,
    uid: TASK_UID,
    name: 'KAN-21 task',
    status: 'not_started',
    priority: 'low',
    subtasks: [],
} as unknown as Task;

const initialState = useStore.getState();

type LoadState = { hasLoaded: boolean };

const seedStore = ({ areas, tags }: { areas: LoadState; tags: LoadState }) => {
    useStore.setState((state) => ({
        tasksStore: { ...state.tasksStore, tasks: [task] },
        areasStore: {
            ...state.areasStore,
            areas: [],
            isLoading: false,
            isError: false,
            hasLoaded: areas.hasLoaded,
        },
        tagsStore: {
            ...state.tagsStore,
            tags: [],
            isLoading: false,
            isError: false,
            hasLoaded: tags.hasLoaded,
        },
    }));
};

const renderTaskPage = () =>
    render(
        <MemoryRouter initialEntries={[`/task/${TASK_UID}`]}>
            <Routes>
                <Route path="/task/:uid" element={<TaskDetails />} />
            </Routes>
        </MemoryRouter>
    );

/** Resolves on a later macrotask, like a real request, so a reload loop cannot starve timers. */
const resolveLater = <T,>(value: T) =>
    new Promise<T>((resolve) => setTimeout(() => resolve(value), 0));

const rejectLater = (error: Error) =>
    new Promise<never>((_, reject) => setTimeout(() => reject(error), 0));

/** Lets pending store loads settle so a reload loop, if any, gets a chance to repeat. */
const flushPendingLoads = () =>
    act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
    });

describe('TaskDetails - store loading (KAN-21)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        useStore.setState(initialState, true);
        mockedFetchAreas.mockImplementation(() => resolveLater([]));
        mockedFetchTags.mockImplementation(() => resolveLater([]));
    });

    it('renders the task without reloading areas when the user has no areas', async () => {
        seedStore({ areas: { hasLoaded: true }, tags: { hasLoaded: true } });

        renderTaskPage();
        await flushPendingLoads();

        expect(screen.getByText('KAN-21 task')).toBeInTheDocument();
        expect(mockedFetchAreas).not.toHaveBeenCalled();
    });

    it('loads areas exactly once when they were never loaded and the user has none', async () => {
        seedStore({ areas: { hasLoaded: false }, tags: { hasLoaded: true } });

        renderTaskPage();
        await flushPendingLoads();

        expect(screen.getByText('KAN-21 task')).toBeInTheDocument();
        expect(mockedFetchAreas).toHaveBeenCalledTimes(1);
    });

    it('does not retry loading areas when the request fails', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        mockedFetchAreas.mockImplementation(() =>
            rejectLater(new Error('network down'))
        );
        seedStore({ areas: { hasLoaded: false }, tags: { hasLoaded: true } });

        renderTaskPage();
        await flushPendingLoads();

        expect(screen.getByText('KAN-21 task')).toBeInTheDocument();
        expect(mockedFetchAreas).toHaveBeenCalledTimes(1);
    });

    it('loads tags exactly once when they were never loaded and the user has none', async () => {
        seedStore({ areas: { hasLoaded: true }, tags: { hasLoaded: false } });

        renderTaskPage();
        await flushPendingLoads();

        expect(screen.getByText('KAN-21 task')).toBeInTheDocument();
        expect(mockedFetchTags).toHaveBeenCalledTimes(1);
    });
});
