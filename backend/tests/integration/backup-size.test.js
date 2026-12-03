const { Task } = require('../../models');
const { createTestUser } = require('../helpers/testUtils');
const {
    exportUserData,
    importUserData,
} = require('../../services/backupService');

const exportTasksOnly = async (userId) => {
    const backup = await exportUserData(userId);
    return { ...backup, data: { tasks: backup.data.tasks } };
};

describe('Backup round trip for task size', () => {
    it('preserves every task size, including unset', async () => {
        const source = await createTestUser({
            email: `backup_source_${Date.now()}@test.com`,
        });
        await Task.create({ name: 'Small', user_id: source.id, size: 'S' });
        await Task.create({ name: 'Huge', user_id: source.id, size: 'XL' });
        await Task.create({ name: 'Unsized', user_id: source.id });

        const backup = await exportTasksOnly(source.id);
        await Task.destroy({ where: { user_id: source.id }, force: true });

        const target = await createTestUser({
            email: `backup_target_${Date.now()}@test.com`,
        });
        await importUserData(target.id, backup, { merge: false });

        const restored = await Task.findAll({
            where: { user_id: target.id },
            order: [['name', 'ASC']],
        });
        expect(restored.map((t) => [t.name, t.size])).toEqual([
            ['Huge', 'XL'],
            ['Small', 'S'],
            ['Unsized', null],
        ]);
    });

    it('restores an unknown size from a tampered backup as unset', async () => {
        const source = await createTestUser({
            email: `backup_tampered_${Date.now()}@test.com`,
        });
        await Task.create({ name: 'Tampered', user_id: source.id, size: 'M' });

        const backup = await exportTasksOnly(source.id);
        backup.data.tasks[0].size = 'XXL';
        await Task.destroy({ where: { user_id: source.id }, force: true });

        await importUserData(source.id, backup, { merge: false });

        const restored = await Task.findOne({
            where: { user_id: source.id, name: 'Tampered' },
        });
        expect(restored.size).toBeNull();
    });
});
