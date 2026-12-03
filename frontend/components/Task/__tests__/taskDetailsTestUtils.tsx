/**
 * Render helpers, fixtures and store seeding for the TaskDetails page
 * characterization tests. Each test file must declare the jest.mock block from
 * `TaskDetails.smoke.test.tsx` before importing this module.
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import TaskDetails from '../TaskDetails';
import { useStore } from '../../../store/useStore';
import { Task } from '../../../entities/Task';
import { Project } from '../../../entities/Project';
import { Tag } from '../../../entities/Tag';
import { Area } from '../../../entities/Area';
import {
    areasServiceMock,
    attachmentsServiceMock,
    peopleServiceMock,
    projectsServiceMock,
    resetCapturedProps,
    tagsServiceMock,
    tasksServiceMock,
} from './taskDetailsMocks';

const initialStoreState = useStore.getState();

export const TASK_UID = 'task-uid-1';

export const buildTask = (overrides: Partial<Task> = {}): Task => ({
    id: 1,
    uid: TASK_UID,
    name: 'Test task',
    status: 'not_started',
    priority: null,
    completed_at: null,
    note: '',
    tags: [],
    subtasks: [],
    created_at: new Date().toISOString(),
    ...overrides,
});

export interface SeedStoreOptions {
    tasks?: Task[];
    projects?: Project[];
    tags?: Tag[];
    areas?: Area[];
    tagsLoaded?: boolean;
    areasLoaded?: boolean;
    aiAssistantEnabled?: boolean;
}

/** Resets the real Zustand store to its initial state, then seeds it. */
export const seedStore = ({
    tasks = [],
    projects = [],
    tags = [],
    areas = [],
    tagsLoaded = true,
    areasLoaded = true,
    aiAssistantEnabled = false,
}: SeedStoreOptions = {}) => {
    useStore.setState(initialStoreState, true);
    const state = useStore.getState();
    useStore.setState({
        tasksStore: { ...state.tasksStore, tasks },
        projectsStore: { ...state.projectsStore, projects },
        tagsStore: { ...state.tagsStore, tags, hasLoaded: tagsLoaded },
        areasStore: { ...state.areasStore, areas, hasLoaded: areasLoaded },
        userSettingsStore: { ...state.userSettingsStore, aiAssistantEnabled },
    });
};

export const getStoreTasks = (): Task[] => useStore.getState().tasksStore.tasks;

export const getStoreTask = (uid: string = TASK_UID): Task | undefined =>
    getStoreTasks().find((task) => task.uid === uid);

const nextMacrotask = () =>
    new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Mock implementation that resolves on a later macrotask, like a real network
 * call. Microtask-resolved service mocks let the page's subtasks effect spin
 * forever: the store write re-renders synchronously before React flushes the
 * batched `hasLoadedSubtasks` update. Use this (or `rejectOnNextTick`) for
 * every service override in these tests instead of `mockResolvedValue`.
 */
export const resolveOnNextTick =
    <T,>(value: T) =>
    async (): Promise<T> => {
        await nextMacrotask();
        return value;
    };

export const rejectOnNextTick =
    (error: unknown) => async (): Promise<never> => {
        await nextMacrotask();
        throw error;
    };

/**
 * Clears every mock and installs default service behavior:
 * fetchTaskByUid returns a copy of the store task (or rejects), list fetches
 * resolve to empty arrays, and writes resolve. All resolve on a later tick.
 */
export const resetTaskDetailsMocks = () => {
    jest.clearAllMocks();
    resetCapturedProps();

    tasksServiceMock.fetchTaskByUid.mockImplementation(async (uid: string) => {
        await nextMacrotask();
        const task = getStoreTask(uid);
        if (!task) throw new Error('Task not found');
        return { ...task };
    });
    tasksServiceMock.updateTask.mockImplementation(resolveOnNextTick({}));
    tasksServiceMock.deleteTask.mockImplementation(
        resolveOnNextTick(undefined)
    );
    tasksServiceMock.fetchSubtasks.mockImplementation(async () => {
        await nextMacrotask();
        return [];
    });
    tasksServiceMock.fetchTaskNextIterations.mockImplementation(async () => {
        await nextMacrotask();
        return [];
    });
    tasksServiceMock.toggleTaskCompletion.mockImplementation(
        resolveOnNextTick({})
    );
    projectsServiceMock.createProject.mockImplementation(
        async ({ name }: { name: string }) => {
            await nextMacrotask();
            return { id: 99, uid: 'project-new', name };
        }
    );
    attachmentsServiceMock.fetchAttachments.mockImplementation(async () => {
        await nextMacrotask();
        return [];
    });
    attachmentsServiceMock.validateFile.mockImplementation(
        resolveOnNextTick({ valid: true })
    );
    peopleServiceMock.fetchPeople.mockImplementation(async () => {
        await nextMacrotask();
        return [];
    });
    tagsServiceMock.fetchTags.mockImplementation(async () => {
        await nextMacrotask();
        return [];
    });
    areasServiceMock.fetchAreas.mockImplementation(async () => {
        await nextMacrotask();
        return [];
    });
};

const LocationProbe: React.FC = () => {
    const location = useLocation();
    return (
        <div
            data-testid="location"
            data-pathname={location.pathname}
            data-state={JSON.stringify(location.state ?? null)}
        />
    );
};

export interface RenderTaskDetailsOptions {
    uid?: string;
    state?: Record<string, unknown>;
}

/**
 * Renders the page through a router at `/task/:uid`. `/today` and any other
 * path render plain placeholders so navigation can be asserted.
 */
export const renderTaskDetails = ({
    uid = TASK_UID,
    state,
}: RenderTaskDetailsOptions = {}) =>
    render(
        <MemoryRouter initialEntries={[{ pathname: `/task/${uid}`, state }]}>
            <LocationProbe />
            <Routes>
                <Route path="/task/:uid" element={<TaskDetails />} />
                <Route path="/today" element={<div>Today page</div>} />
                <Route path="*" element={<div>Other page</div>} />
            </Routes>
        </MemoryRouter>
    );

export const getLocationPathname = () =>
    screen.getByTestId('location').getAttribute('data-pathname');

export const getLocationState = () =>
    JSON.parse(
        screen.getByTestId('location').getAttribute('data-state') || 'null'
    );

/**
 * Lets pending service calls (which resolve on later macrotasks) and the
 * resulting state updates and follow-up effects settle.
 */
export const flushPromises = async (ticks = 10) => {
    await act(async () => {
        for (let tick = 0; tick < ticks; tick += 1) {
            await nextMacrotask();
        }
    });
};

/** Renders the page and waits until the header shows the task name. */
export const renderAndWaitForTask = async (
    options: RenderTaskDetailsOptions & { taskName?: string } = {}
) => {
    const utils = renderTaskDetails(options);
    await screen.findByRole('heading', {
        name: options.taskName ?? 'Test task',
    });
    await flushPromises();
    return utils;
};

export const getTimelineRefreshKey = () => {
    const value = screen.queryByTestId('timeline-refresh-key')?.textContent;
    return value === undefined ? undefined : Number(value);
};
