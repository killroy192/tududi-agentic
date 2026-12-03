import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import TaskItem from '../TaskItem';
import { Task } from '../../../entities/Task';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, fallback?: string | { defaultValue: string }) =>
            typeof fallback === 'string'
                ? fallback
                : (fallback?.defaultValue ?? key),
    }),
}));

jest.mock('../../../i18n', () => ({
    __esModule: true,
    default: { language: 'en', t: (key: string) => key },
}));

jest.mock('../../Shared/ToastContext', () => ({
    useToast: () => ({
        showSuccessToast: jest.fn(),
        showErrorToast: jest.fn(),
        showUndoToast: jest.fn(),
    }),
}));

jest.mock('../TaskHeader', () => ({
    __esModule: true,
    default: ({
        renderSizeControl,
    }: {
        renderSizeControl?: (testIdSuffix: string) => React.ReactNode;
    }) => <div data-testid="task-header">{renderSizeControl?.('')}</div>,
}));

const buildTask = (overrides: Partial<Task> = {}): Task => ({
    id: 1,
    uid: 'task-1',
    name: 'Write report',
    status: 'not_started',
    completed_at: null,
    size: 'M',
    can_edit: true,
    ...overrides,
});

const renderTaskItem = (task: Task) =>
    render(
        <MemoryRouter>
            <TaskItem
                task={task}
                onTaskUpdate={jest.fn()}
                onTaskDelete={jest.fn()}
                projects={[]}
            />
        </MemoryRouter>
    );

describe('TaskItem size control', () => {
    it('renders an editable size control for tasks the user can edit', () => {
        renderTaskItem(buildTask());

        expect(screen.getByTestId('task-size-trigger')).toHaveTextContent(
            'M'
        );
    });

    it('renders a read-only label when the user cannot edit the task', () => {
        renderTaskItem(buildTask({ can_edit: false, size: 'L' }));

        expect(screen.getByTestId('task-size-label')).toHaveTextContent('L');
        expect(
            screen.queryByTestId('task-size-trigger')
        ).not.toBeInTheDocument();
    });

    it('renders a read-only label for generated recurring occurrences', () => {
        renderTaskItem(buildTask({ is_virtual_occurrence: true }));

        expect(screen.getByTestId('task-size-label')).toHaveTextContent('M');
        expect(
            screen.queryByTestId('task-size-trigger')
        ).not.toBeInTheDocument();
    });

    it('shows the "No size" placeholder when the task has no size', () => {
        renderTaskItem(buildTask({ size: null }));

        expect(screen.getByTestId('task-size-trigger')).toHaveTextContent(
            'No size'
        );
    });

    it('does not render any size UI for habits', () => {
        renderTaskItem(buildTask({ habit_mode: true }));

        expect(screen.getByTestId('task-header')).toBeEmptyDOMElement();
    });
});
