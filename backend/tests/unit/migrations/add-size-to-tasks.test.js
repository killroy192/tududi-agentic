const { Sequelize, DataTypes } = require('sequelize');
const migration = require('../../../migrations/20261202000001-add-size-to-tasks');

describe('migration: add size to tasks', () => {
    let sequelize;
    let queryInterface;

    beforeEach(async () => {
        sequelize = new Sequelize('sqlite::memory:', { logging: false });
        queryInterface = sequelize.getQueryInterface();
        await queryInterface.createTable('tasks', {
            id: {
                type: DataTypes.INTEGER,
                primaryKey: true,
                autoIncrement: true,
            },
            name: { type: DataTypes.TEXT, allowNull: false },
            priority: { type: DataTypes.INTEGER, allowNull: true },
        });
        await queryInterface.bulkInsert('tasks', [
            { name: 'Existing A', priority: 2 },
            { name: 'Existing B', priority: 0 },
        ]);
    });

    afterEach(async () => {
        await sequelize.close();
    });

    const selectTasks = () =>
        sequelize.query('SELECT * FROM tasks ORDER BY id', {
            type: Sequelize.QueryTypes.SELECT,
        });

    it('adds a nullable size column and leaves existing rows unset', async () => {
        await migration.up(queryInterface, Sequelize);

        const columns = await queryInterface.describeTable('tasks');
        expect(columns.size).toBeDefined();
        expect(columns.size.allowNull).toBe(true);

        const rows = await selectTasks();
        expect(rows.map((r) => r.size)).toEqual([null, null]);
        expect(rows.map((r) => [r.name, r.priority])).toEqual([
            ['Existing A', 2],
            ['Existing B', 0],
        ]);
    });

    it('can be reverted and re-applied without losing data', async () => {
        await migration.up(queryInterface, Sequelize);
        await migration.down(queryInterface, Sequelize);

        let columns = await queryInterface.describeTable('tasks');
        expect(columns.size).toBeUndefined();
        expect(await selectTasks()).toHaveLength(2);

        await migration.up(queryInterface, Sequelize);
        await migration.up(queryInterface, Sequelize);

        columns = await queryInterface.describeTable('tasks');
        expect(columns.size).toBeDefined();
        expect(await selectTasks()).toHaveLength(2);
    });
});
