import { act, renderHook } from '@testing-library/react';
import { useTaskSizeUpdate } from '../useTaskSizeUpdate';
import { TaskRequestError, updateTaskSize } from '../../utils/tasksService';
import { Task, TaskSize } from '../../entities/Task';

const mockShowSuccessToast = jest.fn();
const mockShowErrorToast = jest.fn();
const mockUpdateTaskInStore = jest.fn();

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, fallback: string) => fallback ?? key,
    }),
}));

jest.mock('../../components/Shared/ToastContext', () => ({
    useToast: () => ({
        showSuccessToast: mockShowSuccessToast,
        showErrorToast: mockShowErrorToast,
    }),
}));

jest.mock('../../store/useStore', () => ({
    useStore: {
        getState: () => ({
            tasksStore: { updateTaskInStore: mockUpdateTaskInStore },
        }),
    },
}));

jest.mock('../../utils/tasksService', () => {
    const actual = jest.requireActual('../../utils/tasksService');
    return {
        TaskRequestError: actual.TaskRequestError,
        updateTaskSize: jest.fn(),
    };
});

const mockUpdateTaskSize = updateTaskSize as jest.MockedFunction<
    typeof updateTaskSize
>;

const buildServerTask = (size: TaskSize | null): Task => ({
    uid: 'task-1',
    name: 'Task',
    status: 'not_started',
    completed_at: null,
    size,
});

const deferred = <T>() => {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

const renderSizeHook = (size: TaskSize | null = null) =>
    renderHook(
        ({ size: currentSize }) =>
            useTaskSizeUpdate({ taskUid: 'task-1', size: currentSize }),
        { initialProps: { size } }
    );

describe('useTaskSizeUpdate', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('keeps the previous value while saving and applies the server value after success', async () => {
        const request = deferred<Task>();
        mockUpdateTaskSize.mockReturnValue(request.promise);
        const { result } = renderSizeHook('S');

        let savePromise!: Promise<void>;
        act(() => {
            savePromise = result.current.handleSizeChange('L');
        });

        expect(result.current.isSaving).toBe(true);
        expect(result.current.size).toBe('S');

        const serverTask = buildServerTask('L');
        await act(async () => {
            request.resolve(serverTask);
            await savePromise;
        });

        expect(mockUpdateTaskSize).toHaveBeenCalledWith('task-1', 'L');
        expect(result.current.isSaving).toBe(false);
        expect(result.current.size).toBe('L');
        expect(mockUpdateTaskInStore).toHaveBeenCalledWith(serverTask);
        expect(mockShowSuccessToast).toHaveBeenCalledWith('Size updated');
    });

    it('can clear the size back to unset', async () => {
        mockUpdateTaskSize.mockResolvedValue(buildServerTask(null));
        const { result } = renderSizeHook('M');

        await act(() => result.current.handleSizeChange(null));

        expect(mockUpdateTaskSize).toHaveBeenCalledWith('task-1', null);
        expect(result.current.size).toBeNull();
    });

    it('does not send a request when the current value is selected', async () => {
        const { result } = renderSizeHook('M');

        await act(() => result.current.handleSizeChange('M'));

        expect(mockUpdateTaskSize).not.toHaveBeenCalled();
        expect(mockShowSuccessToast).not.toHaveBeenCalled();
    });

    it('keeps the previous value and shows a generic error on failure', async () => {
        mockUpdateTaskSize.mockRejectedValue(
            new TaskRequestError('boom', 500)
        );
        const { result } = renderSizeHook('S');

        await act(() => result.current.handleSizeChange('XL'));

        expect(result.current.size).toBe('S');
        expect(result.current.isSaving).toBe(false);
        expect(mockUpdateTaskInStore).not.toHaveBeenCalled();
        expect(mockShowErrorToast).toHaveBeenCalledWith(
            "Couldn't update size, try again."
        );
    });

    it('treats a network failure as a generic error', async () => {
        mockUpdateTaskSize.mockRejectedValue(new TypeError('Failed to fetch'));
        const { result } = renderSizeHook(null);

        await act(() => result.current.handleSizeChange('S'));

        expect(result.current.size).toBeNull();
        expect(mockShowErrorToast).toHaveBeenCalledWith(
            "Couldn't update size, try again."
        );
    });

    it.each([403, 404])(
        'shows the no-access error for HTTP %i',
        async (status) => {
            mockUpdateTaskSize.mockRejectedValue(
                new TaskRequestError('denied', status)
            );
            const { result } = renderSizeHook('S');

            await act(() => result.current.handleSizeChange('M'));

            expect(result.current.size).toBe('S');
            expect(mockShowErrorToast).toHaveBeenCalledWith(
                "You can't change this task's size because you don't have access or it no longer exists."
            );
        }
    );

    it('keeps the confirmed value when the caller still passes a stale size', async () => {
        mockUpdateTaskSize.mockResolvedValue(buildServerTask('L'));
        const { result, rerender } = renderSizeHook('S');

        await act(() => result.current.handleSizeChange('L'));
        rerender({ size: 'S' });

        expect(result.current.size).toBe('L');
    });

    it('follows a new size coming from another view', () => {
        const { result, rerender } = renderSizeHook('S');

        rerender({ size: 'XL' });

        expect(result.current.size).toBe('XL');
    });
});
