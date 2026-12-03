import { test, expect, Page } from '@playwright/test';
import { login, createUniqueEntity } from '../helpers/testHelpers';
import {
    chooseSize,
    createSecondUserViaApi,
    createTaskViaApi,
    deleteTaskViaApi,
    fetchTaskViaApi,
    shareProjectViaApi,
    sizeLabel,
    sizeTrigger,
    taskRow,
} from '../helpers/taskSizeHelpers';

const TASK_PATCH_URL = /\/api\/task\/[^/]+$/;

const isTaskPatch = (method: string, url: string) =>
    method === 'PATCH' && TASK_PATCH_URL.test(url);

const gotoTasks = async (page: Page, appUrl: string) => {
    await page.goto(`${appUrl}/tasks`);
};

test.describe('Task size', () => {
    let appUrl: string;

    test.beforeEach(async ({ page, baseURL }) => {
        appUrl = await login(page, baseURL);
    });

    test('row: set size on /tasks persists after reload and does not navigate', async ({
        page,
        context,
    }) => {
        const task = await createTaskViaApi(context.request, appUrl, {
            name: createUniqueEntity('Size row'),
        });

        await gotoTasks(page, appUrl);
        const row = taskRow(page, task);
        await expect(sizeTrigger(row)).toHaveText(/No size/);

        const urlBefore = page.url();
        await chooseSize(page, row, 'M');

        await expect(sizeTrigger(row)).toHaveText(/^M/);
        await expect(page.getByText('Size updated')).toBeVisible();
        expect(page.url()).toBe(urlBefore);

        await page.reload();
        await expect(sizeTrigger(taskRow(page, task))).toHaveText(/^M/);

        await deleteTaskViaApi(context.request, appUrl, task.uid);
    });

    test('details: set and clear size persist after reload', async ({
        page,
        context,
    }) => {
        const task = await createTaskViaApi(context.request, appUrl, {
            name: createUniqueEntity('Size details'),
        });

        await page.goto(`${appUrl}/task/${task.uid}`);
        await chooseSize(page, page, 'XL', '-details');
        await expect(sizeTrigger(page, '-details')).toHaveText(/^XL/);

        await page.reload();
        await expect(sizeTrigger(page, '-details')).toHaveText(/^XL/);

        await chooseSize(page, page, null, '-details');
        await page.reload();
        await expect(sizeTrigger(page, '-details')).toHaveText(/No size/);
        expect(
            (await fetchTaskViaApi(context.request, appUrl, task.uid)).size
        ).toBeNull();

        await deleteTaskViaApi(context.request, appUrl, task.uid);
    });

    test('sync: list to details and details back to list', async ({
        page,
        context,
    }) => {
        const task = await createTaskViaApi(context.request, appUrl, {
            name: createUniqueEntity('Size sync'),
        });

        await gotoTasks(page, appUrl);
        await chooseSize(page, taskRow(page, task), 'S');

        await page.goto(`${appUrl}/task/${task.uid}`);
        await expect(sizeTrigger(page, '-details')).toHaveText(/^S/);

        await chooseSize(page, page, 'L', '-details');
        await page.goBack();
        await expect(sizeTrigger(taskRow(page, task))).toHaveText(/^L/);

        await deleteTaskViaApi(context.request, appUrl, task.uid);
    });

    test('selecting the current size sends no request', async ({
        page,
        context,
    }) => {
        const task = await createTaskViaApi(context.request, appUrl, {
            name: createUniqueEntity('Size same'),
            size: 'M',
        });
        await gotoTasks(page, appUrl);
        const row = taskRow(page, task);

        let patchCount = 0;
        page.on('request', (request) => {
            if (isTaskPatch(request.method(), request.url())) patchCount += 1;
        });

        await sizeTrigger(row).click();
        await page.getByTestId('task-size-option-M-desktop').click();

        await expect(page.getByTestId('task-size-menu-desktop')).toBeHidden();
        await expect(sizeTrigger(row)).toHaveText(/^M/);
        expect(patchCount).toBe(0);

        await deleteTaskViaApi(context.request, appUrl, task.uid);
    });

    test('failed saves keep the previous value and show the right message', async ({
        page,
        context,
    }) => {
        const task = await createTaskViaApi(context.request, appUrl, {
            name: createUniqueEntity('Size errors'),
            size: 'S',
        });
        await gotoTasks(page, appUrl);
        const row = taskRow(page, task);

        await page.route(TASK_PATCH_URL, (route) =>
            route.request().method() === 'PATCH'
                ? route.fulfill({ status: 500, body: '{}' })
                : route.continue()
        );
        await sizeTrigger(row).click();
        await page.getByTestId('task-size-option-XL-desktop').click();
        await expect(
            page.getByText("Couldn't update size, try again.")
        ).toBeVisible();
        await expect(sizeTrigger(row)).toHaveText(/^S/);

        await page.unroute(TASK_PATCH_URL);
        await page.route(TASK_PATCH_URL, (route) =>
            route.request().method() === 'PATCH'
                ? route.fulfill({ status: 403, body: '{}' })
                : route.continue()
        );
        await sizeTrigger(row).click();
        await page.getByTestId('task-size-option-L-desktop').click();
        await expect(
            page.getByText(
                "You can't change this task's size because you don't have access or it no longer exists."
            )
        ).toBeVisible();
        await expect(sizeTrigger(row)).toHaveText(/^S/);

        await page.unroute(TASK_PATCH_URL);
        expect(
            (await fetchTaskViaApi(context.request, appUrl, task.uid)).size
        ).toBe('S');
        await deleteTaskViaApi(context.request, appUrl, task.uid);
    });

    test('completing a task from a stale row copy keeps the size set elsewhere', async ({
        page,
        context,
    }) => {
        const task = await createTaskViaApi(context.request, appUrl, {
            name: createUniqueEntity('Size stale'),
            size: 'S',
        });
        await gotoTasks(page, appUrl);
        const row = taskRow(page, task);
        await expect(sizeTrigger(row)).toHaveText(/^S/);

        const otherSession = await context.request.patch(
            `${appUrl}/api/task/${task.uid}`,
            { data: { size: 'XL' } }
        );
        expect(otherSession.ok()).toBeTruthy();

        const completionPatch = page.waitForRequest((request) =>
            isTaskPatch(request.method(), request.url())
        );
        await row.hover();
        await row.getByRole('button', { name: 'Mark as done' }).click();
        expect((await completionPatch).postDataJSON()).not.toHaveProperty(
            'size'
        );

        await expect
            .poll(
                async () =>
                    (await fetchTaskViaApi(context.request, appUrl, task.uid))
                        .size
            )
            .toBe('XL');

        await deleteTaskViaApi(context.request, appUrl, task.uid);
    });

    test('read-only collaborator sees a static label without a dropdown', async ({
        page,
        context,
        browser,
        baseURL,
    }) => {
        const projectResponse = await context.request.post(
            `${appUrl}/api/project`,
            { data: { name: createUniqueEntity('Size shared project') } }
        );
        expect(projectResponse.ok()).toBeTruthy();
        const project = await projectResponse.json();
        const task = await createTaskViaApi(context.request, appUrl, {
            name: createUniqueEntity('Size shared'),
            project_id: project.id,
            size: 'L',
        });
        const collaborator = await createSecondUserViaApi(
            context.request,
            appUrl
        );
        await shareProjectViaApi(
            context.request,
            appUrl,
            project.uid,
            collaborator.email,
            'ro'
        );

        const collaboratorContext = await browser.newContext();
        const collaboratorPage = await collaboratorContext.newPage();
        await login(collaboratorPage, baseURL, collaborator);

        await collaboratorPage.goto(`${appUrl}/project/${project.uid}`);
        const row = taskRow(collaboratorPage, task);
        await expect(sizeLabel(row)).toHaveText('L');
        await expect(sizeTrigger(row)).toHaveCount(0);
        await expect(collaboratorPage.getByRole('listbox')).toHaveCount(0);

        await collaboratorPage.goto(`${appUrl}/task/${task.uid}`);
        await expect(sizeLabel(collaboratorPage, '-details')).toHaveText('L');
        await expect(sizeTrigger(collaboratorPage, '-details')).toHaveCount(0);

        await collaboratorContext.close();
        await deleteTaskViaApi(context.request, appUrl, task.uid);
        await page.close();
    });

    test('upcoming: generated recurring occurrences are read-only', async ({
        page,
        context,
    }) => {
        const today = new Date().toISOString().split('T')[0];
        const task = await createTaskViaApi(context.request, appUrl, {
            name: createUniqueEntity('Size recurring'),
            size: 'M',
            recurrence_type: 'daily',
            recurrence_interval: 1,
            due_date: today,
        });

        await page.goto(`${appUrl}/upcoming`);
        const occurrenceRows = page
            .locator('div')
            .filter({ has: page.getByText(task.name, { exact: true }) })
            .filter({ has: sizeLabel(page) });
        await expect(occurrenceRows.last()).toBeVisible();
        await expect(sizeLabel(occurrenceRows.last())).toHaveText('M');
        await expect(sizeTrigger(occurrenceRows.last())).toHaveCount(0);

        await deleteTaskViaApi(context.request, appUrl, task.uid);
    });

    test('subtasks: editable on their own details page, hidden in subtask lists', async ({
        page,
        context,
    }) => {
        const parent = await createTaskViaApi(context.request, appUrl, {
            name: createUniqueEntity('Size parent'),
            subtasks: [{ name: createUniqueEntity('Size child') }],
        });
        const details = await fetchTaskViaApi(
            context.request,
            appUrl,
            parent.uid
        );
        const child = (details as unknown as { subtasks: { uid: string }[] })
            .subtasks[0];

        await page.goto(`${appUrl}/task/${child.uid}`);
        await chooseSize(page, page, 'S', '-details');
        await page.reload();
        await expect(sizeTrigger(page, '-details')).toHaveText(/^S/);

        await page.goto(`${appUrl}/task/${parent.uid}`);
        await expect(sizeTrigger(page, '-details')).toHaveCount(1);
        await expect(page.getByText(/^S$/)).toHaveCount(0);

        await deleteTaskViaApi(context.request, appUrl, parent.uid);
    });

    test.describe('mobile', () => {
        test.use({ viewport: { width: 375, height: 800 } });

        test('control is visible, at least 24px, and causes no horizontal scroll', async ({
            page,
            context,
        }) => {
            const task = await createTaskViaApi(context.request, appUrl, {
                name: createUniqueEntity(
                    'Size mobile with a rather long task title that wraps'
                ),
                size: 'XL',
            });

            await gotoTasks(page, appUrl);
            const trigger = sizeTrigger(taskRow(page, task), '-mobile');
            await expect(trigger).toBeVisible();

            const box = await trigger.boundingBox();
            expect(box?.width ?? 0).toBeGreaterThanOrEqual(24);
            expect(box?.height ?? 0).toBeGreaterThanOrEqual(24);

            const hasHorizontalScroll = await page.evaluate(
                () =>
                    document.documentElement.scrollWidth >
                    document.documentElement.clientWidth
            );
            expect(hasHorizontalScroll).toBe(false);

            const urlBefore = page.url();
            await trigger.click();
            await expect(
                page.getByTestId('task-size-menu-mobile')
            ).toBeVisible();
            expect(page.url()).toBe(urlBefore);

            await deleteTaskViaApi(context.request, appUrl, task.uid);
        });
    });
});
