import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import TaskHeader from '../TaskHeader';
import { Task } from '../../../entities/Task';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (_key: string, fallback?: string) => fallback || _key,
    }),
}));

jest.mock('../../../utils/dateUtils', () => ({
    parseDateString: (value: string) => new Date(value),
    getTodayDateString: () => '2025-01-01',
    getTomorrowDateString: () => '2025-01-02',
    getYesterdayDateString: () => '2024-12-31',
}));

jest.mock('../TaskStatusControl', () => {
    return function MockTaskStatusControl() {
        return <div data-testid="task-status-control" />;
    };
});

const baseTask: Task = {
    id: 1,
    uid: 'taskuid1234567',
    name: 'Sample task',
    status: 0,
    priority: 0,
    tags: [],
} as Task;

const renderHeader = (props: Partial<React.ComponentProps<typeof TaskHeader>> = {}) => {
    return render(
        <MemoryRouter>
            <TaskHeader
                task={baseTask}
                onTaskClick={jest.fn()}
                {...props}
            />
        </MemoryRouter>
    );
};

describe('TaskHeader duplicate menu', () => {
    it('does not render the actions menu without onDuplicate', () => {
        renderHeader();
        expect(
            screen.queryByLabelText('More actions')
        ).not.toBeInTheDocument();
    });

    it('opens the menu and calls onDuplicate when Duplicate is clicked', () => {
        const onDuplicate = jest.fn();
        renderHeader({ onDuplicate });

        const triggers = screen.getAllByLabelText('More actions');
        expect(triggers.length).toBeGreaterThan(0);

        fireEvent.click(triggers[0]);
        const duplicateItem = screen.getByText('Duplicate');
        fireEvent.click(duplicateItem);

        expect(onDuplicate).toHaveBeenCalledTimes(1);
    });
});
