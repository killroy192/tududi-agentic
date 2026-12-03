const { Op } = require('sequelize');
const { Project, Task, Note, Permission } = require('../models');
const { isAdmin } = require('./rolesService');

const ACCESS = { NONE: 'none', RO: 'ro', RW: 'rw', ADMIN: 'admin' };

async function getSharedUidsForUser(resourceType, userId) {
    const rows = await Permission.findAll({
        where: { user_id: userId, resource_type: resourceType },
        attributes: ['resource_uid'],
        raw: true,
    });
    const set = new Set(rows.map((r) => r.resource_uid));
    return Array.from(set);
}

async function getPermissionLevelsByUid(userId, resourceType, resourceUids) {
    if (resourceUids.length === 0) return new Map();

    const rows = await Permission.findAll({
        where: {
            user_id: userId,
            resource_type: resourceType,
            resource_uid: { [Op.in]: resourceUids },
        },
        attributes: ['resource_uid', 'access_level'],
        raw: true,
    });

    const levels = new Map();
    rows.forEach((row) => {
        if (!levels.has(row.resource_uid)) {
            levels.set(row.resource_uid, row.access_level);
        }
    });
    return levels;
}

/**
 * Resolves task access levels for a non-admin user using a fixed number of
 * queries regardless of how many tasks are passed. Rule: task owner → rw;
 * otherwise project access (project owner → rw, else project share) wins when
 * not none; otherwise the direct task share; otherwise none.
 *
 * @param {number} userId
 * @param {Array<{id:number, uid:string, user_id:number, project_id:?number}>} tasks
 * @returns {Promise<Map<number, string>>} task id → access level
 */
async function resolveTaskAccessLevels(userId, tasks) {
    const levels = new Map();
    const notOwned = [];

    tasks.forEach((task) => {
        if (task.user_id === userId) {
            levels.set(task.id, ACCESS.RW);
        } else {
            notOwned.push(task);
        }
    });

    if (notOwned.length === 0) return levels;

    const projectIds = [
        ...new Set(notOwned.map((t) => t.project_id).filter(Boolean)),
    ];
    const projects = projectIds.length
        ? await Project.findAll({
              where: { id: { [Op.in]: projectIds } },
              attributes: ['id', 'uid', 'user_id'],
              raw: true,
          })
        : [];
    const projectsById = new Map(projects.map((p) => [p.id, p]));

    const projectPermissions = await getPermissionLevelsByUid(
        userId,
        'project',
        projects.filter((p) => p.user_id !== userId).map((p) => p.uid)
    );

    const getProjectAccess = (projectId) => {
        const project = projectsById.get(projectId);
        if (!project) return ACCESS.NONE;
        if (project.user_id === userId) return ACCESS.RW;
        return projectPermissions.get(project.uid) || ACCESS.NONE;
    };

    const needingTaskPermission = [];
    notOwned.forEach((task) => {
        const projectAccess = task.project_id
            ? getProjectAccess(task.project_id)
            : ACCESS.NONE;
        if (projectAccess !== ACCESS.NONE) {
            levels.set(task.id, projectAccess);
        } else {
            needingTaskPermission.push(task);
        }
    });

    const taskPermissions = await getPermissionLevelsByUid(userId, 'task', [
        ...new Set(needingTaskPermission.map((t) => t.uid)),
    ]);
    needingTaskPermission.forEach((task) => {
        levels.set(task.id, taskPermissions.get(task.uid) || ACCESS.NONE);
    });

    return levels;
}

/**
 * Batch equivalent of `getAccess(userId, 'task', uid)` for many tasks.
 * Uses a fixed number of queries per call regardless of task count.
 *
 * @param {number} userId
 * @param {Array<{id:number, uid:string, user_id:number, project_id:?number}>} tasks
 * @returns {Promise<Map<number, string>>} task id → access level
 */
async function getTaskAccessMap(userId, tasks) {
    if (!tasks || tasks.length === 0) return new Map();

    if (await isAdmin(userId)) {
        return new Map(tasks.map((task) => [task.id, ACCESS.ADMIN]));
    }

    return resolveTaskAccessLevels(userId, tasks);
}

function canWriteAccess(accessLevel) {
    return accessLevel === ACCESS.RW || accessLevel === ACCESS.ADMIN;
}

async function getAccess(userId, resourceType, resourceUid) {
    if (await isAdmin(userId)) return ACCESS.ADMIN;

    // ownership via model
    if (resourceType === 'project') {
        const proj = await Project.findOne({
            where: { uid: resourceUid },
            attributes: ['user_id'],
            raw: true,
        });
        if (!proj) return ACCESS.NONE;
        if (proj.user_id === userId) return ACCESS.RW;
    } else if (resourceType === 'task') {
        const t = await Task.findOne({
            where: { uid: resourceUid },
            attributes: ['id', 'uid', 'user_id', 'project_id'],
            raw: true,
        });
        if (!t) return ACCESS.NONE;

        const levels = await resolveTaskAccessLevels(userId, [t]);
        return levels.get(t.id);
    } else if (resourceType === 'note') {
        const n = await Note.findOne({
            where: { uid: resourceUid },
            attributes: ['user_id', 'project_id'],
            raw: true,
        });
        if (!n) return ACCESS.NONE;
        if (n.user_id === userId) return ACCESS.RW;

        // Check if user has access through the parent project
        if (n.project_id) {
            const project = await Project.findOne({
                where: { id: n.project_id },
                attributes: ['uid'],
                raw: true,
            });
            if (project) {
                const projectAccess = await getAccess(
                    userId,
                    'project',
                    project.uid
                );
                if (projectAccess !== ACCESS.NONE) {
                    return projectAccess; // Inherit access from project
                }
            }
        }
    }

    // shared
    const perm = await Permission.findOne({
        where: {
            user_id: userId,
            resource_type: resourceType,
            resource_uid: resourceUid,
        },
        attributes: ['access_level'],
        raw: true,
    });
    return perm ? perm.access_level : ACCESS.NONE;
}

async function ownershipOrPermissionWhere(resourceType, userId, cache = null) {
    // Check cache first (request-scoped)
    const cacheKey = `permission_${resourceType}_${userId}`;
    if (cache && cache.has(cacheKey)) {
        return cache.get(cacheKey);
    }

    // Build WHERE clause for resource queries based on ownership and sharing permissions
    // Note: isAdmin expects a UID, but we might receive a numeric ID
    // Get the user's UID if we received a numeric ID
    let userUid = userId;
    if (typeof userId === 'number' || !isNaN(parseInt(userId))) {
        const { User } = require('../models');
        const user = await User.findByPk(userId, {
            attributes: ['uid', 'email'],
        });
        if (user) {
            userUid = user.uid;
        }
    }

    const isUserAdmin = await isAdmin(userUid);

    // Admin users should NOT see all resources automatically
    // They should only see their own resources and shared resources, like regular users
    // If admin-level system-wide visibility is needed, it should be via dedicated admin endpoints

    const sharedUids = await getSharedUidsForUser(resourceType, userId);

    // For tasks and notes, also include items from shared projects
    if (resourceType === 'task' || resourceType === 'note') {
        const sharedProjectUids = await getSharedUidsForUser('project', userId);

        // Get the project IDs for shared projects
        let sharedProjectIds = [];
        if (sharedProjectUids.length > 0) {
            const projects = await Project.findAll({
                where: { uid: { [Op.in]: sharedProjectUids } },
                attributes: ['id'],
                raw: true,
            });
            sharedProjectIds = projects.map((p) => p.id);
        }

        const conditions = [
            { user_id: userId }, // Items owned by user
        ];

        if (sharedUids.length > 0) {
            conditions.push({ uid: { [Op.in]: sharedUids } }); // Items directly shared with user
        }

        if (sharedProjectIds.length > 0) {
            conditions.push({ project_id: { [Op.in]: sharedProjectIds } }); // Items in shared projects
        }

        const result = { [Op.or]: conditions };
        if (cache) cache.set(cacheKey, result);
        return result;
    }

    // For other resource types (projects, etc.), use the original logic
    const result = {
        [Op.or]: [
            { user_id: userId },
            sharedUids.length
                ? { uid: { [Op.in]: sharedUids } }
                : { uid: null },
        ],
    };
    if (cache) cache.set(cacheKey, result);
    return result;
}

module.exports = {
    ACCESS,
    getAccess,
    getTaskAccessMap,
    canWriteAccess,
    ownershipOrPermissionWhere,
    getSharedUidsForUser,
};
