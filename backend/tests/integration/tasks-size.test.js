const request = require('supertest');
const app = require('../../app');
const { Task, Project, Permission, Role, sequelize } = require('../../models');
const { createTestUser } = require('../helpers/testUtils');
const { enableQueryLogging } = require('../../middleware/queryLogger');

const loginAgent = async (user) => {
    const agent = request.agent(app);
    await agent
        .post('/api/login')
        .send({ email: user.email, password: 'password123' });
    return agent;
};

const INVALID_SIZES = ['XXL', 'm', ' M', '', 'null', 3, true, {}, ['M']];

describe('Task size', () => {
    let owner, agent;

    beforeEach(async () => {
        owner = await createTestUser({
            email: `size_owner_${Date.now()}@test.com`,
        });
        agent = await loginAgent(owner);
    });

    const createTask = async (attrs = {}) => {
        const res = await agent
            .post('/api/task')
            .send({ name: 'Sized task', ...attrs });
        expect(res.status).toBe(201);
        return res.body;
    };

    describe('create', () => {
        it('stores a valid size', async () => {
            const task = await createTask({ size: 'M' });

            expect(task.size).toBe('M');
            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.size).toBe('M');
        });

        it('leaves size unset when omitted, with the key present', async () => {
            const task = await createTask();

            expect(task).toHaveProperty('size', null);
        });

        it.each(INVALID_SIZES.map((size) => [JSON.stringify(size), size]))(
            'rejects %s with 400 and creates nothing',
            async (_label, size) => {
                const res = await agent
                    .post('/api/task')
                    .send({ name: 'Should not exist', size });

                expect(res.status).toBe(400);
                expect(res.body.error).toBe(
                    'Invalid size. Allowed values: S, M, L, XL, or null.'
                );
                expect(
                    await Task.count({ where: { name: 'Should not exist' } })
                ).toBe(0);
            }
        );
    });

    describe('update', () => {
        it.each(['S', 'M', 'L', 'XL'])('sets size %s', async (size) => {
            const task = await createTask();

            const res = await agent
                .patch(`/api/task/${task.uid}`)
                .send({ size });

            expect(res.status).toBe(200);
            expect(res.body.size).toBe(size);
        });

        it('clears the size with null', async () => {
            const task = await createTask({ size: 'L' });

            const res = await agent
                .patch(`/api/task/${task.uid}`)
                .send({ size: null });

            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('size', null);
        });

        it('leaves size unchanged when the update omits it', async () => {
            const task = await createTask({ size: 'XL' });

            const res = await agent
                .patch(`/api/task/${task.uid}`)
                .send({ name: 'Renamed' });

            expect(res.status).toBe(200);
            expect(res.body.name).toBe('Renamed');
            expect(res.body.size).toBe('XL');
        });

        it('allows changing size on completed and archived tasks', async () => {
            const done = await createTask({ status: 2 });
            const archived = await createTask({ status: 3 });

            for (const task of [done, archived]) {
                const res = await agent
                    .patch(`/api/task/${task.uid}`)
                    .send({ size: 'S' });
                expect(res.status).toBe(200);
                expect(res.body.size).toBe('S');
            }
        });

        it.each(INVALID_SIZES.map((size) => [JSON.stringify(size), size]))(
            'rejects %s with 400 and saves no other field',
            async (_label, size) => {
                const task = await createTask({ size: 'S', priority: 0 });

                const res = await agent
                    .patch(`/api/task/${task.uid}`)
                    .send({ size, name: 'Should not save', priority: 2 });

                expect(res.status).toBe(400);
                const stored = await Task.findOne({ where: { uid: task.uid } });
                expect(stored.size).toBe('S');
                expect(stored.name).toBe('Sized task');
                expect(stored.priority).toBe(0);
            }
        );

        it('does not update the recurring parent when size is invalid', async () => {
            const parent = await Task.create({
                name: 'Parent',
                user_id: owner.id,
                recurrence_type: 'daily',
                recurrence_interval: 1,
            });
            const instance = await Task.create({
                name: 'Instance',
                user_id: owner.id,
                recurring_parent_id: parent.id,
            });

            const res = await agent.patch(`/api/task/${instance.uid}`).send({
                size: 'XXL',
                update_parent_recurrence: true,
                recurrence_type: 'weekly',
            });

            expect(res.status).toBe(400);
            await parent.reload();
            expect(parent.recurrence_type).toBe('daily');
        });

        it('keeps size and priority independent', async () => {
            const task = await createTask({ size: 'M', priority: 1 });

            const sizeRes = await agent
                .patch(`/api/task/${task.uid}`)
                .send({ size: 'L' });
            expect(sizeRes.body.priority).toBe(1);

            const priorityRes = await agent
                .patch(`/api/task/${task.uid}`)
                .send({ priority: 2 });
            expect(priorityRes.body.size).toBe('L');
            expect(priorityRes.body.priority).toBe(2);
        });

        it('keeps the size when a recurring task advances to its next date', async () => {
            const task = await createTask({
                size: 'L',
                recurrence_type: 'daily',
                recurrence_interval: 1,
                due_date: '2026-01-10',
            });

            const res = await agent
                .patch(`/api/task/${task.uid}`)
                .send({ status: 2 });

            expect(res.status).toBe(200);
            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.status).toBe(Task.STATUS.NOT_STARTED);
            expect(stored.size).toBe('L');
        });
    });

    describe('responses include size and can_edit', () => {
        const expectShape = (task) => {
            expect(task).toHaveProperty('size');
            expect(typeof task.can_edit).toBe('boolean');
        };

        it('on list, details, create, update and nested subtasks', async () => {
            const created = await createTask({
                subtasks: [{ name: 'Child' }],
            });
            expectShape(created);
            created.subtasks.forEach(expectShape);

            const details = await agent.get(`/api/task/${created.uid}`);
            expectShape(details.body);
            expect(details.body.subtasks).toHaveLength(1);
            details.body.subtasks.forEach(expectShape);

            const updated = await agent
                .patch(`/api/task/${created.uid}`)
                .send({ size: 'S' });
            expectShape(updated.body);

            const list = await agent.get('/api/tasks?status=all');
            expect(list.body.tasks.length).toBeGreaterThan(0);
            list.body.tasks.forEach(expectShape);

            const subtasks = await agent.get(
                `/api/task/${created.uid}/subtasks`
            );
            expect(subtasks.body).toHaveLength(1);
            subtasks.body.forEach(expectShape);
        });

        it('on today dashboard lists, grouped upcoming and metrics', async () => {
            const today = new Date().toISOString().split('T')[0];
            await createTask({ size: 'M', due_date: today, status: 1 });
            await createTask({
                name: 'Recurring',
                size: 'XL',
                recurrence_type: 'daily',
                recurrence_interval: 1,
                due_date: today,
            });

            const todayRes = await agent.get(
                '/api/tasks?type=today&include_lists=true'
            );
            expect(todayRes.status).toBe(200);
            Object.values(todayRes.body.dashboard_lists)
                .flat()
                .forEach(expectShape);

            const upcoming = await agent.get(
                '/api/tasks?type=upcoming&groupBy=day&maxDays=7'
            );
            const groupedTasks = Object.values(
                upcoming.body.groupedTasks
            ).flat();
            expect(groupedTasks.length).toBeGreaterThan(0);
            groupedTasks.forEach(expectShape);

            const virtual = groupedTasks.filter((t) => t.is_virtual_occurrence);
            expect(virtual.length).toBeGreaterThan(0);
            virtual.forEach((t) => {
                expect(t.size).toBe('XL');
                expect(t.can_edit).toBe(true);
            });

            const metrics = await agent.get('/api/tasks/metrics');
            Object.values(metrics.body.dashboard_lists || {})
                .flat()
                .forEach(expectShape);
        });

        it('on project details tasks', async () => {
            const projectRes = await agent
                .post('/api/project')
                .send({ name: 'Sized project' });
            await createTask({ project_id: projectRes.body.id, size: 'S' });

            const res = await agent.get(`/api/project/${projectRes.body.uid}`);

            expect(res.status).toBe(200);
            expect(res.body.Tasks).toHaveLength(1);
            expect(res.body.Tasks[0].size).toBe('S');
            expect(res.body.Tasks[0].can_edit).toBe(true);
        });

        it('does not grow the list query count with the number of tasks', async () => {
            const originalLogging = sequelize.options.logging;
            const logSpy = jest
                .spyOn(console, 'log')
                .mockImplementation(() => {});
            enableQueryLogging();

            try {
                const collaborator = await createTestUser({
                    email: `size_count_${Date.now()}@test.com`,
                });
                const project = await Project.create({
                    name: 'Shared ro',
                    user_id: collaborator.id,
                });
                await Permission.create({
                    user_id: owner.id,
                    resource_type: 'project',
                    resource_uid: project.uid,
                    access_level: 'ro',
                    propagation: 'direct',
                    granted_by_user_id: collaborator.id,
                });
                const createSharedTask = (name) =>
                    Task.create({
                        name,
                        user_id: collaborator.id,
                        project_id: project.id,
                    });

                await createTask();
                await createSharedTask('Shared 0');
                const smallRes = await agent.get('/api/tasks?status=all');
                const small = Number(smallRes.headers['x-query-count']);

                for (let i = 1; i <= 10; i++) {
                    await createTask({ name: `Extra ${i}` });
                    await createSharedTask(`Shared ${i}`);
                }
                const largeRes = await agent.get('/api/tasks?status=all');
                const large = Number(largeRes.headers['x-query-count']);

                expect(largeRes.body.tasks.length).toBe(22);
                expect(small).toBeGreaterThan(0);
                expect(large).toBe(small);
            } finally {
                sequelize.options.logging = originalLogging;
                logSpy.mockRestore();
            }
        });
    });

    describe('permissions', () => {
        let collaborator, collaboratorAgent;

        beforeEach(async () => {
            collaborator = await createTestUser({
                email: `size_collab_${Date.now()}@test.com`,
            });
            collaboratorAgent = await loginAgent(collaborator);
        });

        const share = (resourceType, resourceUid, accessLevel) =>
            Permission.create({
                user_id: collaborator.id,
                resource_type: resourceType,
                resource_uid: resourceUid,
                access_level: accessLevel,
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });

        const createProjectTask = async (projectAccess) => {
            const project = await Project.create({
                name: `Project ${projectAccess}`,
                user_id: owner.id,
            });
            await share('project', project.uid, projectAccess);
            return Task.create({
                name: `Task in ${projectAccess} project`,
                user_id: owner.id,
                project_id: project.id,
            });
        };

        it('reports can_edit true for the owner', async () => {
            const task = await createTask();
            expect(task.can_edit).toBe(true);
        });

        it('reports can_edit true for an rw project share and allows saving', async () => {
            const task = await createProjectTask('rw');

            const details = await collaboratorAgent.get(
                `/api/task/${task.uid}`
            );
            expect(details.body.can_edit).toBe(true);

            const res = await collaboratorAgent
                .patch(`/api/task/${task.uid}`)
                .send({ size: 'M' });
            expect(res.status).toBe(200);
            expect(res.body.size).toBe('M');
            expect(res.body.can_edit).toBe(true);
        });

        it('reports can_edit false for an ro share and rejects size updates', async () => {
            const task = await createProjectTask('ro');
            await task.update({ size: 'S' });

            const details = await collaboratorAgent.get(
                `/api/task/${task.uid}`
            );
            expect(details.body.can_edit).toBe(false);
            expect(details.body.size).toBe('S');

            const list = await collaboratorAgent.get('/api/tasks?status=all');
            const listed = list.body.tasks.find((t) => t.uid === task.uid);
            expect(listed.can_edit).toBe(false);

            const res = await collaboratorAgent
                .patch(`/api/task/${task.uid}`)
                .send({ size: 'XL' });
            expect(res.status).toBe(403);
            await task.reload();
            expect(task.size).toBe('S');
        });

        it('lets a project ro share win over a direct task rw share', async () => {
            const task = await createProjectTask('ro');
            await share('task', task.uid, 'rw');

            const details = await collaboratorAgent.get(
                `/api/task/${task.uid}`
            );
            expect(details.body.can_edit).toBe(false);

            const res = await collaboratorAgent
                .patch(`/api/task/${task.uid}`)
                .send({ size: 'M' });
            expect(res.status).toBe(403);
        });

        it('reports can_edit true for a direct rw task share', async () => {
            const task = await Task.create({
                name: 'Direct share',
                user_id: owner.id,
            });
            await share('task', task.uid, 'rw');

            const details = await collaboratorAgent.get(
                `/api/task/${task.uid}`
            );
            expect(details.body.can_edit).toBe(true);
        });

        it('denies an instance admin without a share both reading and changing size, like any other task field', async () => {
            const admin = await createTestUser({
                email: `size_admin_${Date.now()}@test.com`,
            });
            await Role.update(
                { is_admin: true },
                { where: { user_id: admin.id } }
            );
            const adminAgent = await loginAgent(admin);
            const task = await Task.create({
                name: 'Owner only',
                user_id: owner.id,
            });

            const details = await adminAgent.get(`/api/task/${task.uid}`);
            const update = await adminAgent
                .patch(`/api/task/${task.uid}`)
                .send({ size: 'M' });

            expect(details.status).toBe(403);
            expect(update.status).toBe(403);
        });
    });
});
