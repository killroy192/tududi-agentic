import { test, expect, Page } from '@playwright/test';
import { login, createUniqueEntity } from '../helpers/testHelpers';

const AREAS_ENDPOINT = /\/api\/areas(\?|$)/;

/** Counts requests to the areas list endpoint made after this call. */
const trackAreaRequests = (page: Page) => {
    const counter = { count: 0 };
    page.on('request', (request) => {
        if (AREAS_ENDPOINT.test(request.url())) {
            counter.count += 1;
        }
    });
    return counter;
};

test.describe('Task details page', () => {
    test('opens a newly created task and keeps it', async ({
        page,
        context,
        baseURL,
    }) => {
        const appUrl = await login(page, baseURL);
        await page.waitForLoadState('networkidle');

        const areaRequests = trackAreaRequests(page);

        await page
            .getByRole('button', { name: 'Add Task', exact: true })
            .click();
        await expect(page).toHaveURL(/\/task\/[^/]+$/);

        const title = page
            .locator('h2', { hasText: 'New Task' })
            .or(page.getByPlaceholder('Enter task title'));
        await expect(title).toBeVisible();

        await page.waitForTimeout(3000);
        expect(areaRequests.count).toBeLessThanOrEqual(1);
        await expect(title).toBeVisible();

        const taskUid = page.url().split('/task/')[1];
        const response = await context.request.get(
            `${appUrl}/api/task/${taskUid}`
        );
        expect(response.status()).toBe(200);

        await context.request.delete(`${appUrl}/api/task/${taskUid}`);
    });

    test('opens an existing task by URL and after a reload', async ({
        page,
        context,
        baseURL,
    }) => {
        const appUrl = await login(page, baseURL);
        const taskName = createUniqueEntity('Task details e2e');

        const createResponse = await context.request.post(
            `${appUrl}/api/task`,
            { data: { name: taskName, status: 0, priority: 1 } }
        );
        expect(createResponse.ok()).toBeTruthy();
        const created = await createResponse.json();

        await page.goto(`${appUrl}/task/${created.uid}`);
        const heading = page.locator('h2', { hasText: taskName });
        await expect(heading).toBeVisible();

        await page.reload();
        await expect(heading).toBeVisible();

        await context.request.delete(`${appUrl}/api/task/${created.uid}`);
    });

    test('shows "Task Not Found" for an unknown task', async ({
        page,
        baseURL,
    }) => {
        const appUrl = await login(page, baseURL);

        await page.goto(`${appUrl}/task/doesnotexist000`);

        await expect(
            page.getByRole('heading', { name: 'Task not found' })
        ).toBeVisible();
    });
});
