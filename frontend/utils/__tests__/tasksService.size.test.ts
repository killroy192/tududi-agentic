import { Task } from '../../entities/Task';
import {
    TaskRequestError,
    toTaskUpdatePayload,
    updateTask,
    updateTaskSize,
} from '../tasksService';

jest.mock('../authUtils', () => ({
    ...jest.requireActual('../authUtils'),
    getPostHeadersWithCsrf: jest.fn().mockResolvedValue({
        'Content-Type': 'application/json',
        'x-csrf-token': 'test-token',
    }),
}));

const mockFetchResponse = (status: number, body: unknown) =>
    ({
        ok: status >= 200 && status < 300,
        status,
        json: jest.fn().mockResolvedValue(body),
    }) as unknown as Response;

const getSentBody = (fetchMock: jest.Mock) =>
    JSON.parse(fetchMock.mock.calls[0][1].body as string);

describe('tasksService size handling', () => {
    let fetchMock: jest.Mock;

    beforeEach(() => {
        fetchMock = jest.fn();
        global.fetch = fetchMock;
    });

    describe('toTaskUpdatePayload', () => {
        it('drops size and can_edit and keeps other fields', () => {
            const task: Task = {
                uid: 'abc',
                name: 'Write report',
                status: 'not_started',
                priority: 'high',
                completed_at: null,
                size: 'L',
                can_edit: true,
            };

            const payload = toTaskUpdatePayload(task);

            expect(payload).toEqual({
                uid: 'abc',
                name: 'Write report',
                status: 'not_started',
                priority: 'high',
                completed_at: null,
            });
            expect(task.size).toBe('L');
        });
    });

    describe('updateTask', () => {
        it('never sends size from a stale whole-object copy', async () => {
            fetchMock.mockResolvedValue(
                mockFetchResponse(200, { uid: 'abc', size: 'M' })
            );

            await updateTask('abc', {
                name: 'Task',
                status: 'done',
                size: 'S',
                can_edit: true,
            });

            const body = getSentBody(fetchMock);
            expect(body).not.toHaveProperty('size');
            expect(body).not.toHaveProperty('can_edit');
            expect(body.status).toBe('done');
        });
    });

    describe('updateTaskSize', () => {
        it('PATCHes only the size field and returns the server task', async () => {
            const serverTask = { uid: 'abc', name: 'Task', size: 'XL' };
            fetchMock.mockResolvedValue(mockFetchResponse(200, serverTask));

            const result = await updateTaskSize('abc', 'XL');

            expect(fetchMock).toHaveBeenCalledTimes(1);
            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toContain('task/abc');
            expect(init.method).toBe('PATCH');
            expect(getSentBody(fetchMock)).toEqual({ size: 'XL' });
            expect(result).toEqual(serverTask);
        });

        it('sends an explicit null to clear the size', async () => {
            fetchMock.mockResolvedValue(
                mockFetchResponse(200, { uid: 'abc', size: null })
            );

            await updateTaskSize('abc', null);

            expect(getSentBody(fetchMock)).toEqual({ size: null });
        });

        it.each([400, 403, 404, 500])(
            'throws a TaskRequestError with status %i on failure',
            async (status) => {
                fetchMock.mockResolvedValue(
                    mockFetchResponse(status, { error: 'nope' })
                );

                const error = await updateTaskSize('abc', 'S').catch(
                    (e: unknown) => e
                );

                expect(error).toBeInstanceOf(TaskRequestError);
                expect((error as TaskRequestError).status).toBe(status);
            }
        );
    });
});
