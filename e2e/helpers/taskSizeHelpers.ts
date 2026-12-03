import { APIRequestContext, Locator, Page, expect } from '@playwright/test';

export type TaskSize = 'S' | 'M' | 'L' | 'XL';

export interface CreatedTask {
    id: number;
    uid: string;
    name: string;
    size: TaskSize | null;
}

export interface SecondUser {
    email: string;
    password: string;
}

/** Creates a task through the API using the page's logged-in session. */
export async function createTaskViaApi(
    request: APIRequestContext,
    appUrl: string,
    data: Record<string, unknown>
): Promise<CreatedTask> {
    const response = await request.post(`${appUrl}/api/task`, { data });
    expect(response.ok()).toBeTruthy();
    return response.json();
}

export async function fetchTaskViaApi(
    request: APIRequestContext,
    appUrl: string,
    uid: string
): Promise<CreatedTask> {
    const response = await request.get(`${appUrl}/api/task/${uid}`);
    expect(response.ok()).toBeTruthy();
    return response.json();
}

export async function deleteTaskViaApi(
    request: APIRequestContext,
    appUrl: string,
    uid: string
): Promise<void> {
    await request.delete(`${appUrl}/api/task/${uid}`);
}

/** Creates another user via the admin API (the default e2e user is an admin). */
export async function createSecondUserViaApi(
    request: APIRequestContext,
    appUrl: string
): Promise<SecondUser> {
    const user = {
        email: `size-collaborator-${Date.now()}@tududi.test`,
        password: 'password123',
    };
    const response = await request.post(`${appUrl}/api/admin/users`, {
        data: user,
    });
    expect(response.status()).toBe(201);
    return user;
}

export async function shareProjectViaApi(
    request: APIRequestContext,
    appUrl: string,
    projectUid: string,
    targetEmail: string,
    accessLevel: 'ro' | 'rw'
): Promise<void> {
    // Parallel workers share one SQLite file, so a write can hit SQLITE_BUSY.
    await expect(async () => {
        const response = await request.post(`${appUrl}/api/shares`, {
            data: {
                resource_type: 'project',
                resource_uid: projectUid,
                target_user_email: targetEmail,
                access_level: accessLevel,
            },
        });
        expect(response.ok()).toBeTruthy();
    }).toPass({ timeout: 10_000 });
}

/** The row wrapper rendered by `TaskList` for a task. */
export const taskRow = (page: Page, task: CreatedTask): Locator =>
    page.getByTestId(`task-item-${task.id}`);

export const sizeTrigger = (scope: Page | Locator, suffix = '-desktop') =>
    scope.getByTestId(`task-size-trigger${suffix}`);

export const sizeLabel = (scope: Page | Locator, suffix = '-desktop') =>
    scope.getByTestId(`task-size-label${suffix}`);

/** Opens the size dropdown and picks a value, waiting for the server to confirm it. */
export async function chooseSize(
    page: Page,
    scope: Page | Locator,
    size: TaskSize | null,
    suffix = '-desktop'
): Promise<void> {
    await sizeTrigger(scope, suffix).click();
    const saved = page.waitForResponse(
        (response) =>
            response.request().method() === 'PATCH' &&
            /\/api\/task\/[^/]+$/.test(response.url())
    );
    await page
        .getByTestId(`task-size-option-${size ?? 'none'}${suffix}`)
        .click();
    expect((await saved).ok()).toBeTruthy();
}
