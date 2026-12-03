/**
 * Shared jest mock modules for the TaskDetails page characterization tests.
 *
 * Usage in a test file (paths are relative to this folder; jest.requireActual
 * shares the module registry, so tests and factories see the same jest.fn
 * instances):
 *
 *   jest.mock('react-i18next', () =>
 *       jest.requireActual('./taskDetailsMocks').i18nModule
 *   );
 *
 * Every mock module below is a stable boundary outside the
 * `TaskDetails/` folder being refactored (services, leaf components) or one of
 * the out-of-scope cards whose props do not change. Stubbed components record
 * their latest props in `capturedProps[<ComponentName>]`.
 */
import React, { forwardRef, useImperativeHandle } from 'react';

type StubProps = Record<string, any>;

export const capturedProps: Record<string, StubProps> = {};

export const resetCapturedProps = () => {
    Object.keys(capturedProps).forEach((key) => delete capturedProps[key]);
};

const createCaptureStub = (
    name: string,
    renderContent?: (props: StubProps) => React.ReactNode
) => {
    const Stub = (props: StubProps) => {
        capturedProps[name] = props;
        return <div data-testid={`stub-${name}`}>{renderContent?.(props)}</div>;
    };
    Stub.displayName = `Stub${name}`;
    return { __esModule: true, default: Stub };
};

// ---------------------------------------------------------------------------
// i18n
// ---------------------------------------------------------------------------

const translate = (key: string, fallback?: unknown): string => {
    if (typeof fallback === 'string') return fallback;
    if (
        fallback &&
        typeof fallback === 'object' &&
        typeof (fallback as { defaultValue?: unknown }).defaultValue ===
            'string'
    ) {
        return (fallback as { defaultValue: string }).defaultValue;
    }
    return key;
};

const i18nInstance = {
    language: 'en',
    t: translate,
    changeLanguage: jest.fn(),
    on: jest.fn(),
    off: jest.fn(),
};

const translationValue = { t: translate, i18n: i18nInstance };

export const i18nModule = {
    __esModule: true,
    useTranslation: () => translationValue,
    Trans: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    initReactI18next: { type: '3rdParty', init: jest.fn() },
};

export const appI18nModule = { __esModule: true, default: i18nInstance };

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

export const toastMock = {
    showSuccessToast: jest.fn(),
    showErrorToast: jest.fn(),
};

export const toastContextModule = {
    __esModule: true,
    useToast: () => toastMock,
    ToastProvider: ({ children }: { children?: React.ReactNode }) => (
        <>{children}</>
    ),
};

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

export const tasksServiceMock = {
    updateTask: jest.fn(),
    deleteTask: jest.fn(),
    fetchTaskByUid: jest.fn(),
    fetchTaskNextIterations: jest.fn(),
    fetchSubtasks: jest.fn(),
    toggleTaskCompletion: jest.fn(),
    fetchTasks: jest.fn(),
    createTask: jest.fn(),
    fetchTaskById: jest.fn(),
};

export const tasksServiceModule = { __esModule: true, ...tasksServiceMock };

export const projectsServiceMock = {
    createProject: jest.fn(),
    fetchProjects: jest.fn(),
};

export const projectsServiceModule = {
    __esModule: true,
    ...projectsServiceMock,
};

export const attachmentsServiceMock = {
    fetchAttachments: jest.fn(),
    uploadAttachment: jest.fn(),
    deleteAttachment: jest.fn(),
    downloadAttachment: jest.fn(),
    validateFile: jest.fn(),
};

export const createAttachmentsServiceModule = () => ({
    __esModule: true,
    ...jest.requireActual('../../../utils/attachmentsService'),
    ...attachmentsServiceMock,
});

export const peopleServiceMock = { fetchPeople: jest.fn() };
export const peopleServiceModule = { __esModule: true, ...peopleServiceMock };

export const tagsServiceMock = { fetchTags: jest.fn() };
export const tagsServiceModule = { __esModule: true, ...tagsServiceMock };

export const areasServiceMock = { fetchAreas: jest.fn() };
export const areasServiceModule = { __esModule: true, ...areasServiceMock };

export const profileServiceModule = {
    __esModule: true,
    getFirstDayOfWeek: jest.fn().mockResolvedValue(1),
};

// ---------------------------------------------------------------------------
// Leaf component stubs (outside the TaskDetails/ folder)
// ---------------------------------------------------------------------------

export const taskTimelineModule = createCaptureStub('TaskTimeline', (props) => (
    <span data-testid="timeline-refresh-key">{String(props.refreshKey)}</span>
));

export const aiActivateMock = jest.fn();

const StubTaskAIInsights = forwardRef<{ activate: () => void }, StubProps>(
    (props, ref) => {
        capturedProps.TaskAIInsights = props;
        useImperativeHandle(ref, () => ({
            activate: () => {
                aiActivateMock();
                props.onActiveChange?.(true);
            },
        }));
        return (
            <div data-testid="stub-TaskAIInsights">
                <span data-testid="ai-project-name">
                    {props.project?.name ?? ''}
                </span>
            </div>
        );
    }
);
StubTaskAIInsights.displayName = 'StubTaskAIInsights';

export const taskAIInsightsModule = {
    __esModule: true,
    default: StubTaskAIInsights,
};

export const taskStatusControlModule = createCaptureStub(
    'TaskStatusControl',
    (props) => (
        <>
            <button type="button" onClick={() => props.onToggleCompletion?.()}>
                stub-toggle-completion
            </button>
            <button
                type="button"
                onClick={() =>
                    props.onTaskUpdate?.({
                        ...props.task,
                        status: 'in_progress',
                    })
                }
            >
                stub-set-status-in-progress
            </button>
        </>
    )
);

export const taskSubtasksSectionModule = createCaptureStub(
    'TaskSubtasksSection',
    (props) => (
        <>
            <ul>
                {(props.subtasks || []).map(
                    (subtask: StubProps, index: number) => (
                        <li key={subtask.uid || subtask.id || index}>
                            {subtask.name}
                        </li>
                    )
                )}
            </ul>
            <button
                type="button"
                onClick={() => props.onSave?.(props.subtasks)}
            >
                stub-save-subtasks
            </button>
        </>
    )
);

export const tagInputModule = createCaptureStub('TagInput');

export const personDropdownModule = createCaptureStub('PersonDropdown');

export const taskRecurrenceSectionModule = createCaptureStub(
    'TaskRecurrenceSection',
    (props) => (
        <span data-testid="recurrence-form-type">{props.recurrenceType}</span>
    )
);

// ---------------------------------------------------------------------------
// Out-of-scope cards (files and props unchanged by the refactor)
// ---------------------------------------------------------------------------

export const taskContentCardModule = createCaptureStub('TaskContentCard');
export const taskProjectCardModule = createCaptureStub('TaskProjectCard');
export const taskAreaCardModule = createCaptureStub('TaskAreaCard');
export const taskDueDateCardModule = createCaptureStub('TaskDueDateCard');
export const taskDeferUntilCardModule = createCaptureStub('TaskDeferUntilCard');
