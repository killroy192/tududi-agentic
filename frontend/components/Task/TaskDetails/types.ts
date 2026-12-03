import { RecurrenceType, Task } from '../../../entities/Task';

export interface RecurrenceFormState {
    recurrence_type: RecurrenceType;
    recurrence_interval: number;
    recurrence_end_date: string | null;
    recurrence_weekday: number | null;
    recurrence_weekdays: number[] | null;
    recurrence_month_day: number | null;
    recurrence_week_of_month: number | null;
    completion_based: boolean;
}

export type RecurrenceField = keyof RecurrenceFormState;

export type RecurrenceFieldValue = RecurrenceFormState[RecurrenceField];

export type RecurrenceChangeHandler = (
    field: RecurrenceField,
    value: RecurrenceFieldValue
) => void;

/** A subtask as edited in `TaskSubtasksSection`, carrying its unsaved-change flags. */
export interface SubtaskDraft extends Task {
    _isNew?: boolean;
    _isEdited?: boolean;
    _statusChanged?: boolean;
}
