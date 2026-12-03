import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { CheckIcon, ChevronDownIcon } from '@heroicons/react/24/outline';
import { TaskSize } from '../../entities/Task';
import { TASK_SIZES, TASK_SIZE_DESCRIPTIONS } from '../../constants/taskSize';

type TaskSizeControlVariant = 'pill' | 'button';

interface TaskSizeControlProps {
    value: TaskSize | null;
    isEditable: boolean;
    isSaving?: boolean;
    onChange?: (size: TaskSize | null) => void;
    variant?: TaskSizeControlVariant;
    testIdSuffix?: string;
}

interface MenuPosition {
    top: number;
    left: number;
}

const MENU_WIDTH = 176;
const MENU_HEIGHT = 200;
const MENU_GAP = 4;
const VIEWPORT_PADDING = 8;

const VARIANT_CLASSES: Record<TaskSizeControlVariant, string> = {
    pill: 'h-[24px] min-w-[24px] max-w-[7rem] px-2 rounded-full text-xs',
    button: 'min-h-[24px] max-w-[9rem] px-2 sm:px-2.5 py-1 rounded-md text-xs',
};

const getValueClasses = (value: TaskSize | null): string =>
    value
        ? 'border-gray-400 bg-gray-50 text-gray-800 dark:border-gray-500 dark:bg-gray-800 dark:text-gray-100'
        : 'border-dashed border-gray-300 text-gray-500 dark:border-gray-600 dark:text-gray-400';

const getMenuPosition = (trigger: HTMLElement): MenuPosition => {
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const shouldOpenUpward = spaceBelow < MENU_HEIGHT && rect.top > spaceBelow;
    const top = shouldOpenUpward
        ? rect.top - MENU_HEIGHT - MENU_GAP
        : rect.bottom + MENU_GAP;
    const maxLeft = window.innerWidth - MENU_WIDTH - VIEWPORT_PADDING;
    const left = Math.max(VIEWPORT_PADDING, Math.min(rect.left, maxLeft));
    return { top: Math.max(VIEWPORT_PADDING, top), left };
};

const stopPropagation = (e: React.SyntheticEvent) => e.stopPropagation();

const preventDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
};

/**
 * Shows a task's T-shirt size. Editable mode renders a dropdown
 * ("No size", S, M, L, XL); read-only mode renders a static label.
 * Interactions never bubble to the surrounding row (no navigation or drag).
 */
const TaskSizeControl: React.FC<TaskSizeControlProps> = ({
    value,
    isEditable,
    isSaving = false,
    onChange,
    variant = 'pill',
    testIdSuffix = '',
}) => {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const [menuPosition, setMenuPosition] = useState<MenuPosition>({
        top: 0,
        left: 0,
    });
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const placeholder = t('task.size.none', 'No size');
    const displayLabel = value ?? placeholder;
    const ariaLabel = t('task.size.ariaLabel', {
        defaultValue: 'Task size: {{size}}',
        size: displayLabel,
    });
    const baseClasses = `inline-flex items-center gap-1 border font-medium whitespace-nowrap flex-shrink-0 ${VARIANT_CLASSES[variant]} ${getValueClasses(value)}`;

    useEffect(() => {
        if (!isOpen) return;

        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (
                triggerRef.current?.contains(target) ||
                menuRef.current?.contains(target)
            ) {
                return;
            }
            setIsOpen(false);
        };
        const handleClose = () => setIsOpen(false);

        document.addEventListener('mousedown', handleClickOutside);
        window.addEventListener('scroll', handleClose, true);
        window.addEventListener('resize', handleClose);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener('scroll', handleClose, true);
            window.removeEventListener('resize', handleClose);
        };
    }, [isOpen]);

    useEffect(() => {
        if (isSaving) setIsOpen(false);
    }, [isSaving]);

    if (!isEditable) {
        return (
            <span
                className={`${baseClasses} cursor-default`}
                aria-label={ariaLabel}
                title={ariaLabel}
                data-testid={`task-size-label${testIdSuffix}`}
                onClick={stopPropagation}
            >
                <span className="truncate">{displayLabel}</span>
            </span>
        );
    }

    const handleToggle = () => {
        if (isSaving) return;
        if (!isOpen && triggerRef.current) {
            setMenuPosition(getMenuPosition(triggerRef.current));
        }
        setIsOpen((open) => !open);
    };

    const handleSelect = (size: TaskSize | null) => {
        setIsOpen(false);
        onChange?.(size);
    };

    const options: Array<{ size: TaskSize | null; description?: string }> = [
        { size: null },
        ...TASK_SIZES.map((size) => ({
            size,
            description: t(
                TASK_SIZE_DESCRIPTIONS[size].key,
                TASK_SIZE_DESCRIPTIONS[size].fallback
            ),
        })),
    ];

    return (
        <span
            className="inline-flex flex-shrink-0"
            onClick={stopPropagation}
            onKeyDown={stopPropagation}
            draggable
            onDragStart={preventDrag}
            data-testid={`task-size-control${testIdSuffix}`}
        >
            <button
                ref={triggerRef}
                type="button"
                className={`${baseClasses} cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700/60 disabled:cursor-wait disabled:opacity-70 transition-colors`}
                onClick={handleToggle}
                disabled={isSaving}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-busy={isSaving}
                aria-label={ariaLabel}
                title={ariaLabel}
                data-testid={`task-size-trigger${testIdSuffix}`}
            >
                <span className="truncate">{displayLabel}</span>
                {isSaving ? (
                    <span
                        className="h-3 w-3 flex-shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin"
                        role="status"
                        aria-label={t('common.saving', 'Saving...')}
                        data-testid={`task-size-spinner${testIdSuffix}`}
                    />
                ) : (
                    <ChevronDownIcon className="h-3 w-3 flex-shrink-0" />
                )}
            </button>

            {isOpen &&
                createPortal(
                    <div
                        ref={menuRef}
                        role="listbox"
                        aria-label={t('task.size.label', 'Size')}
                        className="fixed z-[10002] py-1 rounded-lg shadow-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                        style={{
                            top: menuPosition.top,
                            left: menuPosition.left,
                            width: MENU_WIDTH,
                        }}
                        data-testid={`task-size-menu${testIdSuffix}`}
                    >
                        {options.map(({ size, description }) => {
                            const isSelected = size === value;
                            return (
                                <button
                                    key={size ?? 'none'}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left ${
                                        isSelected
                                            ? 'bg-gray-100 dark:bg-gray-800 font-medium text-gray-900 dark:text-gray-100'
                                            : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
                                    }`}
                                    onClick={() => handleSelect(size)}
                                    data-testid={`task-size-option-${size ?? 'none'}${testIdSuffix}`}
                                >
                                    <span className="flex-1 min-w-0 truncate">
                                        {size ? (
                                            <>
                                                <span className="font-semibold">
                                                    {size}
                                                </span>
                                                <span className="ml-2 text-gray-500 dark:text-gray-400">
                                                    {description}
                                                </span>
                                            </>
                                        ) : (
                                            placeholder
                                        )}
                                    </span>
                                    {isSelected && (
                                        <CheckIcon className="h-4 w-4 flex-shrink-0" />
                                    )}
                                </button>
                            );
                        })}
                    </div>,
                    document.body
                )}
        </span>
    );
};

export default TaskSizeControl;
