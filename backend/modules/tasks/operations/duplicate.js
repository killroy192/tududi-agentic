const { Op } = require('sequelize');
const { Task, sequelize } = require('../../../models');
const taskRepository = require('../repository');
const { updateTaskTags } = require('./tags');
const { logTaskCreated } = require('../taskEventService');
const { validateProjectAccess } = require('../utils/validation');
const { TASK_INCLUDES_WITH_SUBTASKS } = require('../utils/constants');
const { serializeTask } = require('../core/serializers');

/**
 * Build whitelist attributes for a duplicated task.
 * Explicit fields only — never spread the source.
 */
function buildDuplicateAttributes(source, userId, { isCrossOwner, projectId }) {
    const attrs = {
        name: source.name,
        note: source.note || null,
        priority:
            source.priority !== null && source.priority !== undefined
                ? source.priority
                : Task.PRIORITY.LOW,
        status: Task.STATUS.NOT_STARTED,
        completed_at: null,
        due_date: null,
        defer_until: null,
        reminder_at: null,
        recurrence_type: 'none',
        recurrence_interval: null,
        recurrence_end_date: null,
        recurrence_weekday: null,
        recurrence_weekdays: null,
        recurrence_month_day: null,
        recurrence_week_of_month: null,
        completion_based: false,
        recurring_parent_id: null,
        user_id: userId,
        project_id: projectId,
        area_id: null,
        assigned_to: null,
        involves: null,
        parent_task_id: null,
        order: null,
        habit_mode: false,
        habit_target_count: null,
        habit_frequency_period: null,
        habit_streak_mode: 'calendar',
        habit_flexibility_mode: 'flexible',
        habit_current_streak: 0,
        habit_best_streak: 0,
        habit_total_completions: 0,
        habit_last_completion_at: null,
        ai_insights: null,
    };

    if (!isCrossOwner) {
        attrs.area_id = source.area_id || null;
        attrs.assigned_to = source.assigned_to || null;
        attrs.involves =
            Array.isArray(source.involves) && source.involves.length > 0
                ? source.involves
                : null;
    }

    return attrs;
}

function getSourceTags(source) {
    const tags = source.Tags || source.tags || [];
    return tags.map((tag) => ({ name: tag.name }));
}

/**
 * Duplicate a task (and its direct subtasks) for the current user.
 *
 * @param {string} sourceUid
 * @param {{ id: number, timezone?: string }} currentUser
 * @returns {Promise<object>} serialized duplicated task
 */
async function duplicateTask(sourceUid, currentUser) {
    const userId = currentUser.id;

    const { newTaskId, sourceUid: duplicatedFrom, taskName } =
        await sequelize.transaction(async (transaction) => {
            const source = await taskRepository.findByUid(sourceUid, {
                include: TASK_INCLUDES_WITH_SUBTASKS,
                transaction,
            });

            if (!source) {
                const error = new Error('Task not found.');
                error.status = 404;
                throw error;
            }

            const isCrossOwner = source.user_id !== userId;
            let projectId = null;

            if (source.project_id) {
                if (isCrossOwner) {
                    try {
                        projectId = await validateProjectAccess(
                            source.project_id,
                            userId
                        );
                    } catch {
                        projectId = null;
                    }
                } else {
                    projectId = source.project_id;
                }
            }

            const attrs = buildDuplicateAttributes(source, userId, {
                isCrossOwner,
                projectId,
            });

            // Subtask source → sibling under the same parent
            if (source.parent_task_id) {
                attrs.parent_task_id = source.parent_task_id;

                const sourceOrder =
                    source.order !== null && source.order !== undefined
                        ? source.order
                        : null;

                if (sourceOrder !== null) {
                    await Task.increment('order', {
                        by: 1,
                        where: {
                            parent_task_id: source.parent_task_id,
                            order: { [Op.gt]: sourceOrder },
                        },
                        transaction,
                    });
                    attrs.order = sourceOrder + 1;
                } else {
                    const siblings = await taskRepository.findAll(
                        { parent_task_id: source.parent_task_id },
                        {
                            attributes: ['order'],
                            order: [['order', 'DESC']],
                            limit: 1,
                            transaction,
                        }
                    );
                    attrs.order = (siblings[0]?.order ?? 0) + 1;
                }
            }

            const newTask = await taskRepository.create(attrs, { transaction });

            const tagsData = getSourceTags(source);
            if (tagsData.length > 0) {
                await updateTaskTags(newTask, tagsData, userId, { transaction });
            }

            const sourceSubtasks = source.Subtasks || [];
            for (const subtask of sourceSubtasks) {
                const subAttrs = buildDuplicateAttributes(subtask, userId, {
                    isCrossOwner,
                    projectId: null,
                });
                subAttrs.parent_task_id = newTask.id;
                subAttrs.order = subtask.order ?? null;
                subAttrs.project_id = null;
                subAttrs.area_id = null;
                subAttrs.assigned_to = null;
                subAttrs.involves = null;

                const newSubtask = await taskRepository.create(subAttrs, {
                    transaction,
                });

                const subTags = getSourceTags(subtask);
                if (subTags.length > 0) {
                    await updateTaskTags(newSubtask, subTags, userId, {
                        transaction,
                    });
                }
            }

            return {
                newTaskId: newTask.id,
                sourceUid: source.uid,
                taskName: newTask.name,
            };
        });

    // Log outside the transaction to avoid SQLITE_BUSY with SQLite
    try {
        await logTaskCreated(
            newTaskId,
            userId,
            { name: taskName },
            { duplicated_from: duplicatedFrom }
        );
    } catch (error) {
        // Event logging must not fail the duplicate response
        console.error('Failed to log duplicate task event:', error);
    }

    const taskWithAssociations = await taskRepository.findById(newTaskId, {
        include: TASK_INCLUDES_WITH_SUBTASKS,
    });

    return await serializeTask(taskWithAssociations, currentUser.timezone, {
        skipDisplayNameTransform: true,
    });
}

module.exports = {
    duplicateTask,
    buildDuplicateAttributes,
};
