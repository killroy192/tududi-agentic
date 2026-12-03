import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import TaskSizeControl from '../TaskSizeControl';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (
            key: string,
            fallback?: string | { defaultValue: string; size?: string }
        ) => {
            if (typeof fallback === 'string') return fallback;
            if (fallback?.defaultValue) {
                return fallback.defaultValue.replace(
                    '{{size}}',
                    fallback.size ?? ''
                );
            }
            return key;
        },
    }),
}));

describe('TaskSizeControl', () => {
    it('shows the "No size" placeholder when no size is set', () => {
        render(<TaskSizeControl value={null} isEditable />);

        expect(screen.getByTestId('task-size-trigger')).toHaveTextContent(
            'No size'
        );
    });

    it('shows the current size and an accessible label', () => {
        render(<TaskSizeControl value="M" isEditable />);

        const trigger = screen.getByTestId('task-size-trigger');
        expect(trigger).toHaveTextContent('M');
        expect(trigger).toHaveAttribute('aria-label', 'Task size: M');
        expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    });

    it('lists "No size", S, M, L, XL in order and marks the current one', () => {
        render(<TaskSizeControl value="L" isEditable />);

        fireEvent.click(screen.getByTestId('task-size-trigger'));

        const options = screen.getAllByRole('option');
        expect(options.map((o) => o.getAttribute('data-testid'))).toEqual([
            'task-size-option-none',
            'task-size-option-S',
            'task-size-option-M',
            'task-size-option-L',
            'task-size-option-XL',
        ]);
        expect(screen.getByTestId('task-size-option-L')).toHaveAttribute(
            'aria-selected',
            'true'
        );
        expect(screen.getByTestId('task-size-option-XL')).toHaveTextContent(
            'Extra large'
        );
    });

    it('calls onChange with the chosen value and closes the menu', () => {
        const handleChange = jest.fn();
        render(
            <TaskSizeControl value={null} isEditable onChange={handleChange} />
        );

        fireEvent.click(screen.getByTestId('task-size-trigger'));
        fireEvent.click(screen.getByTestId('task-size-option-XL'));

        expect(handleChange).toHaveBeenCalledWith('XL');
        expect(screen.queryByTestId('task-size-menu')).not.toBeInTheDocument();
    });

    it('calls onChange with null when "No size" is chosen', () => {
        const handleChange = jest.fn();
        render(
            <TaskSizeControl value="S" isEditable onChange={handleChange} />
        );

        fireEvent.click(screen.getByTestId('task-size-trigger'));
        fireEvent.click(screen.getByTestId('task-size-option-none'));

        expect(handleChange).toHaveBeenCalledWith(null);
    });

    it('disables the trigger and shows a spinner while saving', () => {
        const handleChange = jest.fn();
        render(
            <TaskSizeControl
                value="S"
                isEditable
                isSaving
                onChange={handleChange}
            />
        );

        const trigger = screen.getByTestId('task-size-trigger');
        expect(trigger).toBeDisabled();
        expect(screen.getByTestId('task-size-spinner')).toBeInTheDocument();

        fireEvent.click(trigger);
        expect(screen.queryByTestId('task-size-menu')).not.toBeInTheDocument();
    });

    it('renders a static label without a dropdown when read-only', () => {
        render(<TaskSizeControl value="XL" isEditable={false} />);

        expect(screen.getByTestId('task-size-label')).toHaveTextContent('XL');
        expect(
            screen.queryByTestId('task-size-trigger')
        ).not.toBeInTheDocument();
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('shows the placeholder in read-only mode when unset', () => {
        render(<TaskSizeControl value={null} isEditable={false} />);

        expect(screen.getByTestId('task-size-label')).toHaveTextContent(
            'No size'
        );
    });

    it('does not let clicks bubble to the parent row', () => {
        const handleRowClick = jest.fn();
        render(
            <div onClick={handleRowClick}>
                <TaskSizeControl value="S" isEditable onChange={jest.fn()} />
            </div>
        );

        fireEvent.click(screen.getByTestId('task-size-trigger'));
        fireEvent.click(screen.getByTestId('task-size-option-M'));

        expect(handleRowClick).not.toHaveBeenCalled();
    });

    it('does not let a drag start from the control', () => {
        const handleRowDragStart = jest.fn();
        render(
            <div draggable onDragStart={handleRowDragStart}>
                <TaskSizeControl value="S" isEditable />
            </div>
        );

        fireEvent.dragStart(screen.getByTestId('task-size-trigger'));

        expect(handleRowDragStart).not.toHaveBeenCalled();
    });

    it('applies the test id suffix to every element', () => {
        render(<TaskSizeControl value="S" isEditable testIdSuffix="-mobile" />);

        fireEvent.click(screen.getByTestId('task-size-trigger-mobile'));

        expect(screen.getByTestId('task-size-control-mobile')).toBeVisible();
        expect(screen.getByTestId('task-size-menu-mobile')).toBeVisible();
        expect(
            screen.getByTestId('task-size-option-S-mobile')
        ).toBeInTheDocument();
    });
});
