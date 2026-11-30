const request = require('supertest');
const app = require('../../app');
const { Task, Project, Area } = require('../../models');
const { createTestUser } = require('../helpers/testUtils');

describe('Task Duplicate API', () => {
    let testUser;
    let agent;

    beforeEach(async () => {
        await Task.destroy({ where: {}, truncate: true });

        testUser = await createTestUser();

        agent = request.agent(app);
        await agent.post('/api/login').send({
            email: testUser.email,
            password: 'password123',
        });
    });

    describe('POST /api/task/:uid/duplicate', () => {
        it('should duplicate a task with copied fields and tags', async () => {
            const project = await Project.create({
                name: 'Work',
                user_id: testUser.id,
            });
            const area = await Area.create({
                name: 'Focus',
                user_id: testUser.id,
            });

            const createResponse = await agent.post('/api/task').send({
                name: 'Original Task',
                note: 'Detailed note',
                priority: 'high',
                status: 'done',
                project_id: project.id,
                area_id: area.id,
                due_date: '2025-06-15',
                tags: [{ name: 'work' }, { name: 'urgent' }],
            });

            expect(createResponse.status).toBe(201);
            const source = createResponse.body;

            const response = await agent
                .post(`/api/task/${source.uid}/duplicate`)
                .expect(201);

            expect(response.body.uid).toBeDefined();
            expect(response.body.uid).not.toBe(source.uid);
            expect(response.body.name).toBe('Original Task');
            expect(response.body.note).toBe('Detailed note');
            expect(response.body.priority).toBe(Task.PRIORITY.HIGH);
            expect(response.body.status).toBe(Task.STATUS.NOT_STARTED);
            expect(response.body.completed_at).toBeNull();
            expect(response.body.due_date).toBeNull();
            expect(response.body.defer_until).toBeNull();
            expect(response.body.reminder_at).toBeNull();
            expect(response.body.project_id).toBe(project.id);
            expect(response.body.area_id).toBe(area.id);
            expect(response.body.recurrence_type).toBe('none');
            expect(response.body.recurring_parent_id).toBeNull();

            const tagNames = (response.body.tags || response.body.Tags || [])
                .map((t) => t.name)
                .sort();
            expect(tagNames).toEqual(['urgent', 'work']);

            // Original remains unchanged
            const original = await Task.findByPk(source.id);
            expect(original.name).toBe('Original Task');
            expect(original.status).toBe(Task.STATUS.DONE);
            expect(original.uid).toBe(source.uid);
        });

        it('should reset status and clear dates even when source is completed', async () => {
            const task = await Task.create({
                name: 'Done Task',
                user_id: testUser.id,
                status: Task.STATUS.DONE,
                completed_at: new Date(),
                due_date: new Date('2025-01-01'),
                defer_until: new Date('2024-12-01'),
                reminder_at: new Date('2024-12-15'),
                priority: Task.PRIORITY.MEDIUM,
            });

            const response = await agent
                .post(`/api/task/${task.uid}/duplicate`)
                .expect(201);

            expect(response.body.status).toBe(Task.STATUS.NOT_STARTED);
            expect(response.body.completed_at).toBeNull();
            expect(response.body.due_date).toBeNull();
            expect(response.body.defer_until).toBeNull();
            expect(response.body.reminder_at).toBeNull();
        });

        it('should deep-copy subtasks reset to not started', async () => {
            const createResponse = await agent.post('/api/task').send({
                name: 'Parent',
                subtasks: [
                    { name: 'Sub A', status: 'done' },
                    { name: 'Sub B', status: 'in_progress' },
                ],
            });

            expect(createResponse.status).toBe(201);
            const source = createResponse.body;

            // Mark first subtask done in DB to ensure reset works
            const sourceSubtasks = await Task.findAll({
                where: { parent_task_id: source.id },
                order: [['order', 'ASC']],
            });
            await sourceSubtasks[0].update({
                status: Task.STATUS.DONE,
                completed_at: new Date(),
            });

            const response = await agent
                .post(`/api/task/${source.uid}/duplicate`)
                .expect(201);

            expect(response.body.uid).not.toBe(source.uid);
            expect(response.body.subtasks).toHaveLength(2);
            expect(response.body.subtasks[0].name).toBe('Sub A');
            expect(response.body.subtasks[1].name).toBe('Sub B');
            expect(response.body.subtasks[0].status).toBe(
                Task.STATUS.NOT_STARTED
            );
            expect(response.body.subtasks[1].status).toBe(
                Task.STATUS.NOT_STARTED
            );
            expect(response.body.subtasks[0].completed_at).toBeNull();
            expect(response.body.subtasks[0].parent_task_id).toBe(
                response.body.id
            );

            // Original subtasks untouched
            await sourceSubtasks[0].reload();
            expect(sourceSubtasks[0].status).toBe(Task.STATUS.DONE);
            expect(sourceSubtasks[0].completed_at).not.toBeNull();
        });

        it('should place a duplicated subtask as a sibling right after the original', async () => {
            const createResponse = await agent.post('/api/task').send({
                name: 'Parent',
                subtasks: [
                    { name: 'First' },
                    { name: 'Second' },
                    { name: 'Third' },
                ],
            });

            expect(createResponse.status).toBe(201);
            const parent = createResponse.body;

            const siblings = await Task.findAll({
                where: { parent_task_id: parent.id },
                order: [['order', 'ASC']],
            });
            expect(siblings.map((s) => s.name)).toEqual([
                'First',
                'Second',
                'Third',
            ]);

            const response = await agent
                .post(`/api/task/${siblings[1].uid}/duplicate`)
                .expect(201);

            expect(response.body.name).toBe('Second');
            expect(response.body.parent_task_id).toBe(parent.id);
            expect(response.body.order).toBe(siblings[1].order + 1);

            const after = await Task.findAll({
                where: { parent_task_id: parent.id },
                order: [['order', 'ASC']],
            });

            expect(after.map((s) => s.name)).toEqual([
                'First',
                'Second',
                'Second',
                'Third',
            ]);
            expect(after[2].uid).toBe(response.body.uid);
            expect(after[3].order).toBeGreaterThan(after[2].order);
        });

        it('should drop recurrence when duplicating a recurring task', async () => {
            const task = await Task.create({
                name: 'Daily Habit-like',
                user_id: testUser.id,
                status: Task.STATUS.NOT_STARTED,
                priority: Task.PRIORITY.LOW,
                recurrence_type: 'daily',
                recurrence_interval: 1,
                due_date: new Date('2025-03-01'),
            });

            const response = await agent
                .post(`/api/task/${task.uid}/duplicate`)
                .expect(201);

            expect(response.body.recurrence_type).toBe('none');
            expect(response.body.recurrence_interval).toBeNull();
            expect(response.body.due_date).toBeNull();
            expect(response.body.recurring_parent_id).toBeNull();
        });

        it('should drop recurring_parent_id when duplicating a recurring instance', async () => {
            const parent = await Task.create({
                name: 'Recurring Parent',
                user_id: testUser.id,
                status: Task.STATUS.NOT_STARTED,
                priority: Task.PRIORITY.LOW,
                recurrence_type: 'weekly',
                recurrence_interval: 1,
            });

            const instance = await Task.create({
                name: 'Recurring Parent',
                user_id: testUser.id,
                status: Task.STATUS.DONE,
                completed_at: new Date(),
                priority: Task.PRIORITY.LOW,
                recurrence_type: 'none',
                recurring_parent_id: parent.id,
                due_date: new Date('2025-03-01'),
            });

            const response = await agent
                .post(`/api/task/${instance.uid}/duplicate`)
                .expect(201);

            expect(response.body.recurring_parent_id).toBeNull();
            expect(response.body.recurrence_type).toBe('none');
            expect(response.body.status).toBe(Task.STATUS.NOT_STARTED);
            expect(response.body.due_date).toBeNull();
        });

        it('should not allow another user to duplicate a private task', async () => {
            const otherUser = await createTestUser({
                email: 'other-dup@test.com',
            });
            const otherAgent = request.agent(app);
            await otherAgent.post('/api/login').send({
                email: otherUser.email,
                password: 'password123',
            });

            const task = await Task.create({
                name: 'Private',
                user_id: testUser.id,
                status: Task.STATUS.NOT_STARTED,
                priority: Task.PRIORITY.LOW,
            });

            const response = await otherAgent.post(
                `/api/task/${task.uid}/duplicate`
            );

            expect([403, 404]).toContain(response.status);

            const copies = await Task.findAll({
                where: { user_id: otherUser.id, name: 'Private' },
            });
            expect(copies).toHaveLength(0);
        });

        it('should require authentication', async () => {
            const task = await Task.create({
                name: 'Task',
                user_id: testUser.id,
                status: Task.STATUS.NOT_STARTED,
                priority: Task.PRIORITY.LOW,
            });

            await request(app)
                .post(`/api/task/${task.uid}/duplicate`)
                .expect(401);
        });

        it('should reject unknown task', async () => {
            const response = await agent.post(
                '/api/task/abcdef123456789/duplicate'
            );
            // Access middleware returns 403 when the resource is not visible
            expect([403, 404]).toContain(response.status);
        });
    });
});
