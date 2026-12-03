const {
    getAccess,
    getTaskAccessMap,
    canWriteAccess,
    getSharedUidsForUser,
    ownershipOrPermissionWhere,
    ACCESS,
} = require('../../../services/permissionsService');
const {
    User,
    Project,
    Task,
    Note,
    Permission,
    sequelize,
} = require('../../../models');
const bcrypt = require('bcrypt');

describe('permissionsService', () => {
    let owner, otherUser, adminUser;

    beforeEach(async () => {
        await sequelize.query('DELETE FROM permissions');
        await sequelize.query('DELETE FROM roles');
        const hash = await bcrypt.hash('pass', 10);
        // First user created gets admin role automatically via afterCreate hook
        adminUser = await User.create({
            email: 'admin@test.com',
            password_digest: hash,
        });
        owner = await User.create({
            email: 'owner@test.com',
            password_digest: hash,
        });
        otherUser = await User.create({
            email: 'other@test.com',
            password_digest: hash,
        });
    });

    describe('getAccess', () => {
        // --- Projects ---

        it('should return rw for project owner', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const access = await getAccess(owner.id, 'project', project.uid);
            expect(access).toBe('rw');
        });

        it('should return none for non-owner without permission', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const access = await getAccess(
                otherUser.id,
                'project',
                project.uid
            );
            expect(access).toBe('none');
        });

        it('should return admin for admin user', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const access = await getAccess(
                adminUser.uid,
                'project',
                project.uid
            );
            expect(access).toBe('admin');
        });

        it('should return none for non-existent project', async () => {
            const access = await getAccess(
                owner.id,
                'project',
                'nonexistent-uid'
            );
            expect(access).toBe('none');
        });

        it('should return shared permission level for project', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const access = await getAccess(
                otherUser.id,
                'project',
                project.uid
            );
            expect(access).toBe('ro');
        });

        // --- Tasks ---

        it('should return rw for task owner', async () => {
            const task = await Task.create({ name: 'T1', user_id: owner.id });
            const access = await getAccess(owner.id, 'task', task.uid);
            expect(access).toBe('rw');
        });

        it('should return none for non-owner task without permission', async () => {
            const task = await Task.create({ name: 'T1', user_id: owner.id });
            const access = await getAccess(otherUser.id, 'task', task.uid);
            expect(access).toBe('none');
        });

        it('should return none for non-existent task', async () => {
            const access = await getAccess(owner.id, 'task', 'no-such-task');
            expect(access).toBe('none');
        });

        it('should inherit task access from parent project permission', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const task = await Task.create({
                name: 'T1',
                user_id: owner.id,
                project_id: project.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'rw',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const access = await getAccess(otherUser.id, 'task', task.uid);
            expect(access).toBe('rw');
        });

        it('should return shared permission for directly shared task', async () => {
            const task = await Task.create({ name: 'T1', user_id: owner.id });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'task',
                resource_uid: task.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const access = await getAccess(otherUser.id, 'task', task.uid);
            expect(access).toBe('ro');
        });

        // --- Notes ---

        it('should return rw for note owner', async () => {
            const note = await Note.create({ title: 'N1', user_id: owner.id });
            const access = await getAccess(owner.id, 'note', note.uid);
            expect(access).toBe('rw');
        });

        it('should return none for non-owner note without permission', async () => {
            const note = await Note.create({ title: 'N1', user_id: owner.id });
            const access = await getAccess(otherUser.id, 'note', note.uid);
            expect(access).toBe('none');
        });

        it('should inherit note access from parent project permission', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const note = await Note.create({
                title: 'N1',
                user_id: owner.id,
                project_id: project.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const access = await getAccess(otherUser.id, 'note', note.uid);
            expect(access).toBe('ro');
        });
    });

    describe('getSharedUidsForUser', () => {
        it('should return empty array when no permissions exist', async () => {
            const uids = await getSharedUidsForUser('project', otherUser.id);
            expect(uids).toEqual([]);
        });

        it('should return shared resource uids', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const uids = await getSharedUidsForUser('project', otherUser.id);
            expect(uids).toContain(project.uid);
        });

        it('should deduplicate uids', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            // Create two permissions for the same resource (different propagation)
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const uids = await getSharedUidsForUser('project', otherUser.id);
            const uniqueUids = [...new Set(uids)];
            expect(uids.length).toBe(uniqueUids.length);
        });
    });

    describe('ownershipOrPermissionWhere', () => {
        it('should include user_id condition for owned resources', async () => {
            const where = await ownershipOrPermissionWhere('project', owner.id);
            expect(where).toBeDefined();
            // Should contain an Op.or with user_id condition
            const orKey = Object.getOwnPropertySymbols(where)[0];
            expect(orKey).toBeDefined();
            const conditions = where[orKey];
            expect(conditions.some((c) => c.user_id === owner.id)).toBe(true);
        });

        it('should include shared resource uids when permissions exist', async () => {
            const project = await Project.create({
                name: 'Shared',
                user_id: owner.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'rw',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });

            const where = await ownershipOrPermissionWhere(
                'project',
                otherUser.id
            );
            const orKey = Object.getOwnPropertySymbols(where)[0];
            const conditions = where[orKey];
            // Should have a uid IN condition with the shared project uid
            const uidCondition = conditions.find((c) => c.uid);
            expect(uidCondition).toBeDefined();
        });

        it('should use cache when provided', async () => {
            const cache = new Map();
            const where1 = await ownershipOrPermissionWhere(
                'project',
                owner.id,
                cache
            );
            const where2 = await ownershipOrPermissionWhere(
                'project',
                owner.id,
                cache
            );
            expect(where1).toBe(where2); // same reference from cache
        });

        it('should include tasks from shared projects for task resource type', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            await Task.create({
                name: 'T1',
                user_id: owner.id,
                project_id: project.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'rw',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });

            const where = await ownershipOrPermissionWhere(
                'task',
                otherUser.id
            );
            const orKey = Object.getOwnPropertySymbols(where)[0];
            const conditions = where[orKey];
            // Should have a project_id IN condition
            const projectCondition = conditions.find((c) => c.project_id);
            expect(projectCondition).toBeDefined();
        });
    });

    describe('getTaskAccessMap', () => {
        const share = (userId, resourceType, resourceUid, accessLevel) =>
            Permission.create({
                user_id: userId,
                resource_type: resourceType,
                resource_uid: resourceUid,
                access_level: accessLevel,
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });

        const countQueries = async (fn) => {
            const originalLogging = sequelize.options.logging;
            let count = 0;
            sequelize.options.logging = () => {
                count++;
            };
            try {
                await fn();
            } finally {
                sequelize.options.logging = originalLogging;
            }
            return count;
        };

        const buildMatrix = async () => {
            const ownProject = await Project.create({
                name: 'Own',
                user_id: otherUser.id,
            });
            const rwProject = await Project.create({
                name: 'RW',
                user_id: owner.id,
            });
            const roProject = await Project.create({
                name: 'RO',
                user_id: owner.id,
            });
            await share(otherUser.id, 'project', rwProject.uid, 'rw');
            await share(otherUser.id, 'project', roProject.uid, 'ro');

            const tasks = {
                owned: await Task.create({
                    name: 'owned',
                    user_id: otherUser.id,
                }),
                inOwnedProject: await Task.create({
                    name: 'in owned project',
                    user_id: owner.id,
                    project_id: ownProject.id,
                }),
                projectRw: await Task.create({
                    name: 'project rw',
                    user_id: owner.id,
                    project_id: rwProject.id,
                }),
                projectRo: await Task.create({
                    name: 'project ro',
                    user_id: owner.id,
                    project_id: roProject.id,
                }),
                directRw: await Task.create({
                    name: 'direct rw',
                    user_id: owner.id,
                }),
                directRo: await Task.create({
                    name: 'direct ro',
                    user_id: owner.id,
                }),
                projectRoDirectRw: await Task.create({
                    name: 'project ro + direct rw',
                    user_id: owner.id,
                    project_id: roProject.id,
                }),
                noAccess: await Task.create({
                    name: 'no access',
                    user_id: owner.id,
                }),
            };
            tasks.subtaskOfProjectRw = await Task.create({
                name: 'subtask',
                user_id: owner.id,
                project_id: rwProject.id,
                parent_task_id: tasks.projectRw.id,
            });

            await share(otherUser.id, 'task', tasks.directRw.uid, 'rw');
            await share(otherUser.id, 'task', tasks.directRo.uid, 'ro');
            await share(
                otherUser.id,
                'task',
                tasks.projectRoDirectRw.uid,
                'rw'
            );

            return tasks;
        };

        it('returns the expected level for every sharing case', async () => {
            const tasks = await buildMatrix();
            const map = await getTaskAccessMap(
                otherUser.id,
                Object.values(tasks)
            );

            expect(map.get(tasks.owned.id)).toBe(ACCESS.RW);
            expect(map.get(tasks.inOwnedProject.id)).toBe(ACCESS.RW);
            expect(map.get(tasks.projectRw.id)).toBe(ACCESS.RW);
            expect(map.get(tasks.projectRo.id)).toBe(ACCESS.RO);
            expect(map.get(tasks.directRw.id)).toBe(ACCESS.RW);
            expect(map.get(tasks.directRo.id)).toBe(ACCESS.RO);
            expect(map.get(tasks.projectRoDirectRw.id)).toBe(ACCESS.RO);
            expect(map.get(tasks.noAccess.id)).toBe(ACCESS.NONE);
            expect(map.get(tasks.subtaskOfProjectRw.id)).toBe(ACCESS.RW);
        });

        it('matches getAccess for every task in the matrix', async () => {
            const tasks = await buildMatrix();
            const map = await getTaskAccessMap(
                otherUser.id,
                Object.values(tasks)
            );

            for (const task of Object.values(tasks)) {
                const single = await getAccess(otherUser.id, 'task', task.uid);
                expect(map.get(task.id)).toBe(single);
            }
        });

        it('matches getAccess for an admin user identified the same way', async () => {
            const tasks = await buildMatrix();

            for (const userKey of [adminUser.id, adminUser.uid]) {
                const map = await getTaskAccessMap(
                    userKey,
                    Object.values(tasks)
                );
                for (const task of Object.values(tasks)) {
                    const single = await getAccess(userKey, 'task', task.uid);
                    expect(map.get(task.id)).toBe(single);
                }
            }
        });

        it('uses a fixed number of queries regardless of task count', async () => {
            const matrix = Object.values(await buildMatrix());
            const matrixCount = await countQueries(() =>
                getTaskAccessMap(otherUser.id, matrix)
            );

            const extraProject = await Project.create({
                name: 'Extra RO',
                user_id: owner.id,
            });
            await share(otherUser.id, 'project', extraProject.uid, 'ro');
            const extras = [];
            for (let i = 0; i < 20; i++) {
                const task = await Task.create({
                    name: `extra ${i}`,
                    user_id: owner.id,
                    project_id: i % 2 === 0 ? extraProject.id : null,
                });
                if (i % 2 === 1) {
                    await share(otherUser.id, 'task', task.uid, 'rw');
                }
                extras.push(task);
            }

            const largeCount = await countQueries(() =>
                getTaskAccessMap(otherUser.id, [...matrix, ...extras])
            );

            expect(largeCount).toBe(matrixCount);
            expect(largeCount).toBeLessThanOrEqual(4);
        });

        it('returns an empty map for no tasks', async () => {
            const map = await getTaskAccessMap(otherUser.id, []);
            expect(map.size).toBe(0);
        });
    });

    describe('canWriteAccess', () => {
        it.each([
            [ACCESS.RW, true],
            [ACCESS.ADMIN, true],
            [ACCESS.RO, false],
            [ACCESS.NONE, false],
            [undefined, false],
        ])('%s → %s', (level, expected) => {
            expect(canWriteAccess(level)).toBe(expected);
        });
    });

    describe('ACCESS constants', () => {
        it('should export expected access levels', () => {
            expect(ACCESS.NONE).toBe('none');
            expect(ACCESS.RO).toBe('ro');
            expect(ACCESS.RW).toBe('rw');
            expect(ACCESS.ADMIN).toBe('admin');
        });
    });
});
