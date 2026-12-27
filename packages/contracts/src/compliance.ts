/**
 * The compliance bodies: compliance contacts, AGM history, reminder
 * completions and snoozes, and reminder preferences.
 *
 * Derived from `app/src/lib/schemas/reminders.ts` (2026-10-02). The routes
 * default seven fields, so each is optional here and the contract applies no
 * default; the app layers them over these contracts:
 *
 * - `title` (null) and the four `receives_*` flags of a compliance contact
 *   (core and proactive true, marketing and account false);
 * - `notes` of an AGM history entry (null);
 * - `task_date` and `notes` of a reminder completion (null).
 *
 * Dates follow the app: an AGM date and a reminder task date are checked for
 * their shape, `YYYY-MM-DD`, and not for a day the month has. A snooze instant
 * is an ISO 8601 datetime in UTC.
 */
import { z } from 'zod';
import { checkPatchNotEmpty } from './patch-rules.js';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

export const REMINDER_COMPLETION_UPDATE_EMPTY_MESSAGE = 'At least one field must be provided for update';

/** The shape of a date, `YYYY-MM-DD`, with no check of the calendar. */
const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------------------
// Compliance contacts
// ---------------------------------------------------------------------------

const contactFullNameField = z.string().min(1).max(200);
const contactEmailField = z.email().max(254);

/** The fields a create and a patch both hold in the same form, optional in both. */
const contactTitleField = z.string().max(100).nullable().optional();
const contactReceivesCoreField = z.boolean().optional();
const contactReceivesProactiveField = z.boolean().optional();
const contactReceivesMarketingField = z.boolean().optional();
const contactReceivesAccountField = z.boolean().optional();

/**
 * `POST /api/companies/[id]/compliance-contacts`. Not strict: the route drops
 * an unknown key. The app defaults `title` (null), `receives_core` and
 * `receives_proactive` (true), `receives_marketing` and `receives_account` (false).
 */
export const complianceContactCreateFields = z.object({
	full_name: contactFullNameField,
	email: contactEmailField,
	title: contactTitleField,
	receives_core: contactReceivesCoreField,
	receives_proactive: contactReceivesProactiveField,
	receives_marketing: contactReceivesMarketingField,
	receives_account: contactReceivesAccountField,
});

export const complianceContactCreateBody = complianceContactCreateFields;

/**
 * `PATCH /api/companies/[id]/compliance-contacts/[contactId]`. A body with
 * `is_active: false` is the soft delete that `DELETE` performs, so the route
 * admits it from a signed-in session only. The patch is its own object, sharing
 * the optional field objects the create holds. The body denies an empty patch.
 */
export const complianceContactUpdateFields = z.object({
	full_name: contactFullNameField.optional(),
	email: contactEmailField.optional(),
	title: contactTitleField,
	receives_core: contactReceivesCoreField,
	receives_proactive: contactReceivesProactiveField,
	receives_marketing: contactReceivesMarketingField,
	receives_account: contactReceivesAccountField,
	is_active: z.boolean().optional(),
});

export const complianceContactUpdateBody = complianceContactUpdateFields.superRefine(checkPatchNotEmpty);

// ---------------------------------------------------------------------------
// AGM history
// ---------------------------------------------------------------------------

const agmDateField = z.string().regex(DATE_SHAPE, 'agm_date must be YYYY-MM-DD');
const agmNotesField = z.string().max(1000).nullable().optional();

/** `POST /api/companies/[id]/agm-history`. The app defaults `notes` to null. */
export const agmHistoryCreateFields = z.object({
	agm_date: agmDateField,
	notes: agmNotesField,
});

export const agmHistoryCreateBody = agmHistoryCreateFields;

/** `PATCH /api/companies/[id]/agm-history/[entryId]`. The body denies an empty patch. */
export const agmHistoryUpdateFields = z.object({
	agm_date: agmDateField.optional(),
	notes: agmNotesField,
});

export const agmHistoryUpdateBody = agmHistoryUpdateFields.superRefine(checkPatchNotEmpty);

// ---------------------------------------------------------------------------
// Reminder completions and snoozes
// ---------------------------------------------------------------------------

const reminderTaskDateField = z.string().regex(DATE_SHAPE).nullable().optional();
const reminderNotesField = z.string().max(1000).nullable().optional();
/** The key of one cycle: the snake_case code of the reminder type and the year or month, such as `annual_return_ann2026`. */
const reminderCycleKeyField = z
	.string()
	.min(1, { error: 'cycle_key is required', abort: true })
	.max(100)
	.regex(/^[a-z][a-z0-9_]*$/, 'cycle_key must be the key of a reminder cycle, such as annual_return_ann2026');

/**
 * `POST /api/companies/[id]/reminders/[code]/complete`. A date-anchored
 * reminder needs `task_date`; the route answers 422 without it. The app
 * defaults the date and the notes to null. `cycle_key` names the reminder that
 * the task answers. The route uses it for a yearly reminder that was sent, or
 * for the cycle that holds the date, and never for an AGM. In any other case
 * the date picks the cycle. The answer names the cycle that was completed.
 */
export const reminderCompletionCreateFields = z.object({
	cycle_key: reminderCycleKeyField.optional(),
	task_date: reminderTaskDateField,
	notes: reminderNotesField,
});

export const reminderCompletionCreateBody = reminderCompletionCreateFields;

/**
 * `PATCH /api/companies/[id]/reminders/[code]/complete`: correct the latest
 * completion. A field the patch leaves out keeps its value. The patch shares
 * the field objects the create holds.
 */
export const reminderCompletionUpdateFields = z.object({
	task_date: reminderTaskDateField,
	notes: reminderNotesField,
});

/** Denies a patch that names no field: every value is undefined. The issue sits at the root. */
export function checkReminderCompletionUpdateNotEmpty(patch: Record<string, unknown>, context: IssueSink): void {
	if (Object.values(patch).some((value) => value !== undefined)) return;
	context.addIssue({ code: 'custom', message: REMINDER_COMPLETION_UPDATE_EMPTY_MESSAGE });
}

export const reminderCompletionUpdateBody = reminderCompletionUpdateFields.superRefine(
	checkReminderCompletionUpdateNotEmpty,
);

/**
 * `POST /api/companies/[id]/reminders/[code]/snooze`. The instant is an ISO 8601
 * datetime in UTC; the route also denies an instant that is not in the future.
 */
export const reminderSnoozeFields = z.object({
	cycle_key: reminderCycleKeyField,
	snoozed_until: z.iso.datetime({ message: 'snoozed_until must be an ISO 8601 datetime' }),
});

export const reminderSnoozeBody = reminderSnoozeFields;

// ---------------------------------------------------------------------------
// Reminder preferences
// ---------------------------------------------------------------------------

/** `PATCH /api/companies/[id]/reminder-preferences`. An empty patch leaves the saved preferences as they are. */
export const reminderPreferencesUpdateFields = z.object({
	opt_out_marketing: z.boolean().optional(),
	opt_out_proactive: z.boolean().optional(),
	opt_out_core: z.boolean().optional(),
});

export const reminderPreferencesUpdateBody = reminderPreferencesUpdateFields;

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/**
 * The `compliance_contacts` row: the list, the create and the patch answer it. The create answers
 * the row the insert function returns, which holds every column.
 */
export const complianceContactRow = z.object({
	id: z.string(),
	company_id: z.string(),
	full_name: z.string(),
	email: z.string(),
	title: z.string().nullable(),
	is_active: z.boolean(),
	receives_core: z.boolean(),
	receives_proactive: z.boolean(),
	receives_marketing: z.boolean(),
	receives_account: z.boolean(),
	created_at: z.string(),
	updated_at: z.string(),
});

/** `GET /api/companies/[id]/compliance-contacts`: the active contacts. */
export const complianceContactListResponse = z.array(complianceContactRow);

/** `POST /api/companies/[id]/compliance-contacts`. */
export const complianceContactCreateResponse = complianceContactRow;

/** `PATCH /api/companies/[id]/compliance-contacts/[contactId]`. */
export const complianceContactUpdateResponse = complianceContactRow;

/** The `agm_history` row: the list, the create and the patch answer it. The list holds inactive entries too. */
export const agmHistoryRow = z.object({
	id: z.string(),
	company_id: z.string(),
	agm_date: z.string(),
	source: z.string(),
	document_id: z.string().nullable(),
	notes: z.string().nullable(),
	completion_id: z.string().nullable(),
	is_active: z.boolean(),
	deactivated_at: z.string().nullable(),
	deactivated_by: z.string().nullable(),
	created_by: z.string().nullable(),
	created_at: z.string(),
	updated_at: z.string(),
});

/** `GET /api/companies/[id]/agm-history`. */
export const agmHistoryListResponse = z.array(agmHistoryRow);

/** `POST /api/companies/[id]/agm-history`. */
export const agmHistoryCreateResponse = agmHistoryRow;

/** `PATCH /api/companies/[id]/agm-history/[entryId]`. */
export const agmHistoryUpdateResponse = agmHistoryRow;

/** The `reminder_completions` row: the reminders read, the completion and its patch answer it. */
export const reminderCompletionRow = z.object({
	id: z.string(),
	company_id: z.string(),
	reminder_type_code: z.string(),
	cycle_key: z.string(),
	task_date: z.string().nullable(),
	completed_at: z.string(),
	completed_by: z.string(),
	notes: z.string().nullable(),
	created_at: z.string(),
});

/** `POST /api/companies/[id]/reminders/[code]/complete`. */
export const reminderCompleteResponse = reminderCompletionRow;

/** `PATCH /api/companies/[id]/reminders/[code]/complete`: the latest completion of the reminder after the patch. */
export const reminderCompletionUpdateResponse = reminderCompletionRow;

/** The `reminder_snoozes` row: the reminders read lists the snoozes still in force, and the snooze answers one. */
export const reminderSnoozeRow = z.object({
	id: z.string(),
	company_id: z.string(),
	reminder_type_code: z.string(),
	cycle_key: z.string(),
	snoozed_until: z.string(),
	snoozed_by: z.string(),
	created_at: z.string(),
});

/** `POST /api/companies/[id]/reminders/[code]/snooze`. */
export const reminderSnoozeResponse = reminderSnoozeRow;

/** The `reminder_log` row: the reminders read lists the last 90 days, and the dismissal answers one. */
export const reminderLogRow = z.object({
	id: z.string(),
	company_id: z.string(),
	reminder_type_code: z.string(),
	cycle_key: z.string(),
	days_offset: z.number().nullable(),
	to_address: z.string(),
	outbox_id: z.string().nullable(),
	dismissed_at: z.string().nullable(),
	dismissed_by: z.string().nullable(),
	created_at: z.string(),
});

/** `POST /api/companies/[id]/reminders/[code]/dismiss`: the log entry after the dismissal. */
export const reminderDismissResponse = reminderLogRow;

/** The `reminder_preferences` row: the patch answers it, and the get answers it once the company has saved a preference. */
export const reminderPreferencesRow = z.object({
	company_id: z.string(),
	opt_out_marketing: z.boolean(),
	opt_out_proactive: z.boolean(),
	opt_out_core: z.boolean(),
	opt_out_account: z.boolean(),
	updated_by: z.string().nullable(),
	created_at: z.string(),
	updated_at: z.string(),
});

/**
 * What the preferences get answers for a company with no saved row: the handler's defaults. It
 * omits `opt_out_account` and holds null timestamps, so it differs from the row.
 */
export const reminderPreferencesDefaults = z.object({
	company_id: z.string(),
	opt_out_marketing: z.boolean(),
	opt_out_proactive: z.boolean(),
	opt_out_core: z.boolean(),
	updated_by: z.null(),
	created_at: z.null(),
	updated_at: z.null(),
});

/** `GET /api/companies/[id]/reminder-preferences`: the saved row, or the defaults when none exists. */
export const reminderPreferencesGetResponse = z.union([reminderPreferencesRow, reminderPreferencesDefaults]);

/** `PATCH /api/companies/[id]/reminder-preferences`: the row after the upsert. */
export const reminderPreferencesUpdateResponse = reminderPreferencesRow;

/** `GET /api/companies/[id]/reminders`: the completions, the snoozes in force, the recent log and the saved preferences (null when none). */
export const reminderListResponse = z.object({
	completions: z.array(reminderCompletionRow),
	active_snoozes: z.array(reminderSnoozeRow),
	recent_log: z.array(reminderLogRow),
	preferences: reminderPreferencesRow.nullable(),
});
