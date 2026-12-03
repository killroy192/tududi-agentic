const {
    getSafeTimezone,
    processDueDateForResponse,
    processDeferUntilForResponse,
} = require('../../../utils/timezone-utils');
const {
    getTaskTodayMoveCount,
    getTaskTodayMoveCounts,
} = require('../taskEventService');
const taskRepository = require('../repository');
const {
    getTaskAccessMap,
    canWriteAccess,
} = require('../../../services/permissionsService');

// Sort tags alphabetically by name (case-insensitive)
function sortTags(tags) {
    if (!tags || !Array.isArray(tags)) return [];
    return [...tags].sort((a, b) =>
        a.name.toLowerCase().localeCompare(b.name.toLowerCase())
    );
}

function collectTasksWithSubtasks(tasks) {
    return tasks.flatMap((task) => [task, ...(task.Subtasks || [])]);
}

/**
 * Builds a task id → access level map for the given tasks and their nested
 * subtasks, using a fixed number of queries regardless of task count.
 */
async function buildTaskAccessMap(userId, tasks) {
    return getTaskAccessMap(userId, collectTasksWithSubtasks(tasks));
}

/**
 * Returns the access map to use for serialization: an explicit
 * `options.accessMap`, one computed for `options.currentUserId`, or null
 * (in which case `can_edit` is omitted from the output).
 */
async function resolveAccessMap(tasks, options) {
    if (options.accessMap) return options.accessMap;
    if (options.currentUserId === undefined) return null;
    return buildTaskAccessMap(options.currentUserId, tasks);
}

function withCanEdit(serialized, accessMap) {
    if (!accessMap) return serialized;
    return {
        ...serialized,
        can_edit: canWriteAccess(accessMap.get(serialized.id)),
    };
}

async function serializeTask(
    task,
    userTimezone = 'UTC',
    options = {},
    moveCountMap = null
) {
    if (!task) {
        throw new Error('Task is null or undefined');
    }
    const accessMap = await resolveAccessMap([task], options);
    const taskJson = task.toJSON ? task.toJSON() : task;

    const todayMoveCount = taskJson.is_virtual_occurrence
        ? 0
        : moveCountMap
          ? moveCountMap[task.id] || 0
          : await getTaskTodayMoveCount(task.id);

    const safeTimezone = getSafeTimezone(userTimezone);

    const { Subtasks, ...taskWithoutSubtasks } = taskJson;

    let displayName = taskJson.name;
    if (
        !options.skipDisplayNameTransform &&
        !options.preserveOriginalName &&
        taskJson.recurrence_type &&
        taskJson.recurrence_type !== 'none' &&
        !taskJson.recurring_parent_id
    ) {
        switch (taskJson.recurrence_type) {
            case 'daily':
                displayName = 'Daily';
                break;
            case 'weekly':
                displayName = 'Weekly';
                break;
            case 'monthly':
                displayName = 'Monthly';
                break;
            case 'yearly':
                displayName = 'Yearly';
                break;
            default:
                displayName =
                    taskJson.recurrence_type.charAt(0).toUpperCase() +
                    taskJson.recurrence_type.slice(1);
        }
    }

    let recurringParentUid = null;
    if (taskJson.recurring_parent_id) {
        const parentTask = await taskRepository.findById(
            taskJson.recurring_parent_id,
            {
                attributes: ['uid'],
            }
        );
        recurringParentUid = parentTask?.uid || null;
    }

    const serialized = {
        ...taskWithoutSubtasks,
        name: displayName,
        original_name: taskJson.name,
        uid: task.uid,
        project_uid: taskJson.Project?.uid || null,
        area_uid: taskJson.Area?.uid || null,
        recurring_parent_uid: recurringParentUid,
        due_date: processDueDateForResponse(taskJson.due_date, safeTimezone),
        defer_until: processDeferUntilForResponse(
            taskJson.defer_until,
            safeTimezone
        ),
        tags: sortTags(taskJson.Tags),
        Project: taskJson.Project
            ? {
                  ...taskJson.Project,
                  uid: taskJson.Project.uid,
              }
            : null,
        Area: taskJson.Area
            ? {
                  ...taskJson.Area,
                  uid: taskJson.Area.uid,
              }
            : null,
        subtasks: Subtasks
            ? Subtasks.map((subtask) =>
                  withCanEdit(
                      {
                          ...subtask,
                          uid: subtask.uid,
                          tags: sortTags(subtask.Tags),
                          due_date: processDueDateForResponse(
                              subtask.due_date,
                              safeTimezone
                          ),
                          defer_until: processDeferUntilForResponse(
                              subtask.defer_until,
                              safeTimezone
                          ),
                          completed_at: subtask.completed_at
                              ? subtask.completed_at instanceof Date
                                  ? subtask.completed_at.toISOString()
                                  : new Date(subtask.completed_at).toISOString()
                              : null,
                      },
                      accessMap
                  )
              )
            : [],
        completed_at: task.completed_at
            ? task.completed_at instanceof Date
                ? task.completed_at.toISOString()
                : new Date(task.completed_at).toISOString()
            : null,
        today_move_count: todayMoveCount,
    };

    return withCanEdit(serialized, accessMap);
}

async function serializeTasks(tasks, userTimezone = 'UTC', options = {}) {
    if (!tasks || tasks.length === 0) {
        return [];
    }

    const taskIds = tasks.map((task) => task.id);
    const moveCountMap = await getTaskTodayMoveCounts(taskIds);
    const accessMap = await resolveAccessMap(tasks, options);
    const taskOptions = accessMap ? { ...options, accessMap } : options;

    return await Promise.all(
        tasks.map((task) =>
            serializeTask(task, userTimezone, taskOptions, moveCountMap)
        )
    );
}

/**
 * Serializes several task lists, computing permissions once for all of them.
 *
 * @param {Object<string, Array>} listsByKey - key → tasks
 * @returns {Promise<Object<string, Array>>} key → serialized tasks
 */
async function serializeTaskLists(
    listsByKey,
    userTimezone = 'UTC',
    options = {}
) {
    const allTasks = Object.values(listsByKey).flat().filter(Boolean);
    const accessMap = await resolveAccessMap(allTasks, options);
    const listOptions = accessMap ? { ...options, accessMap } : options;

    const serialized = {};
    for (const [key, tasks] of Object.entries(listsByKey)) {
        serialized[key] = await serializeTasks(
            tasks,
            userTimezone,
            listOptions
        );
    }
    return serialized;
}

async function buildMetricsResponse(metrics) {
    return {
        total_open_tasks: metrics.total_open_tasks,
        tasks_pending_over_month: metrics.tasks_pending_over_month,
        tasks_in_progress_count: metrics.tasks_in_progress_count,
        tasks_due_today_count: metrics.tasks_due_today.length,
        today_plan_tasks_count: metrics.today_plan_tasks.length,
        suggested_tasks_count: metrics.suggested_tasks.length,
        tasks_completed_today_count: metrics.tasks_completed_today.length,
        weekly_completions: metrics.weekly_completions,
    };
}

module.exports = {
    serializeTask,
    serializeTasks,
    serializeTaskLists,
    buildTaskAccessMap,
    buildMetricsResponse,
    sortTags,
};
