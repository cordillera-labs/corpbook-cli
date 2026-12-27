/**
 * The meeting bodies: a create, a patch, the agenda save, the attendee add and
 * patch, and the notice send. The agenda item union is shared by the meeting
 * bodies and the agenda save.
 *
 * Derived from `app/src/lib/schemas/meetings.ts` (2026-10-02). The routes
 * default these fields, so each is optional here and the contract applies no
 * default; the app layers them over these contracts:
 *
 * - `record_flow`, `has_recording` on a meeting create;
 * - `agendaLabel` of an action clause (an empty string);
 * - `source` (`adhoc`), `recipient_classes` (none, repeats removed) of a notice
 *   recipient, and `include_agenda` (`true`).
 *
 * Meeting dates follow the app: `meeting_date` is a calendar date with no zone,
 * `meeting_start_time` is the local start time (`HH:MM`) on that date, and
 * `meeting_timezone` is the IANA zone the meeting is held in. The three are the
 * stored fact. `meeting_starts_at` is deprecated: a request may still send it,
 * and the planner converts it to the wall time; a response derives it from the
 * wall time.
 */
import { z } from 'zod';
import { httpsUrl, isoDate, isoDateTimeWithOffset, uuid } from './field-formats.js';
import { checkPatchNotEmpty } from './patch-rules.js';
import { jsonValue } from './response-fields.js';
import { ianaTimeZoneSchema } from './time-zone.js';
import { GOVERNING_BODIES, MEETING_FORMATS } from './vocabularies/governance.js';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

export const MEETING_STATUSES = ['planned', 'held', 'minutes_pending', 'record_complete'] as const;

export const MEETING_RECORD_FLOWS = ['standard', 'reconstructed'] as const;

/**
 * How people attend a meeting: at a place (`in_person`), with no place (`virtual`), or at a place with virtual
 * attendance available (`hybrid`).
 */
export const MEETING_ATTENDANCE_MODES = ['in_person', 'virtual', 'hybrid'] as const;

export type MeetingAttendanceMode = (typeof MEETING_ATTENDANCE_MODES)[number];

/** The longest meeting link, counted on its normalized form. The database CHECK states the same bound. */
export const MEETING_LINK_MAX_LENGTH = 2000;

/**
 * Whether a person can attend without being present. The deprecated `virtual` field of a meeting reads this value, so a
 * hybrid meeting reads `virtual: true`. The database trigger `meetings_sync_virtual` states the same derivation.
 */
export function attendanceModeOffersVirtual(mode: MeetingAttendanceMode): boolean {
	return mode === 'virtual' || mode === 'hybrid';
}

/** The stub documents a meeting create or patch can ask for. */
export const MEETING_PLACEHOLDER_ARTIFACTS = ['agenda', 'transcript', 'minutes', 'completion_resolution'] as const;

export const ATTENDEE_ROLES = ['chair', 'secretary', 'director', 'shareholder', 'observer', 'counsel'] as const;

/** The classes a notice recipient is notified as. */
export const RECIPIENT_CLASSES = ['shareholders', 'directors', 'members', 'cooperative_members', 'auditor'] as const;

/** The resolution document types an agenda action clause names. The app holds the same list in `RESOLUTION_DOC_TYPES`. */
export const AGENDA_RESOLUTION_DOC_TYPES = ['resolution_directors', 'resolution_shareholders', 'resolution_members'] as const;

export const AGENDA_ACTION_THRESHOLDS = ['ordinary', 'special', 'unanimous'] as const;

/** The fields of a meeting that link a document. */
export const MEETING_LINK_FIELDS = ['agenda_id', 'minutes_id', 'transcript_id', 'completion_resolution_id'] as const;

/** The document types an agenda save writes. */
export const AGENDA_DOCUMENT_TYPES = ['agenda_directors', 'agenda_shareholders'] as const;

export const ATTENDEE_NAME_MAX_LENGTH = 200;

export const ATTENDEE_BATCH_MAX_SIZE = 100;

export const NOTICE_ADDRESS_MAX_LENGTH = 254;

// ---------------------------------------------------------------------------
// The agenda item union
// ---------------------------------------------------------------------------

/**
 * One agenda item, as the meeting routes accept it. No branch is strict: the
 * routes have always dropped an unknown key from an item and from a clause. The
 * draft items live on the meeting row until the block editor replaces them.
 */
export const agendaRequiredItemFields = z.object({
	kind: z.literal('required'),
	label: z.string(),
	templateKey: z.string(),
});

export const agendaTextItemFields = z.object({
	kind: z.literal('text'),
	label: z.string(),
	body: z.string().optional(),
});

export const agendaProceduralItemFields = z.object({
	kind: z.literal('procedural'),
	label: z.string(),
	templateKey: z.string().optional(),
});

/** The resolution clause of an action item. The app defaults `agendaLabel` to an empty string. */
export const agendaActionClauseFields = z.object({
	templateId: z.string(),
	title: z.string(),
	agendaLabel: z.string().optional(),
	threshold: z.enum(AGENDA_ACTION_THRESHOLDS),
	body: z.string(),
	docType: z.enum(AGENDA_RESOLUTION_DOC_TYPES),
	particulars: z.record(z.string(), z.unknown()),
});

export const agendaActionItemFields = z.object({
	kind: z.literal('action'),
	showBody: z.boolean().optional(),
	clause: agendaActionClauseFields,
});

export const agendaItemBody = z.discriminatedUnion('kind', [
	agendaRequiredItemFields,
	agendaTextItemFields,
	agendaProceduralItemFields,
	agendaActionItemFields,
]);

// ---------------------------------------------------------------------------
// Meeting create and patch
// ---------------------------------------------------------------------------

/** The stub documents to create: each key names one artifact slot. */
export const meetingPlaceholderArtifactsFields = z
	.object({
		agenda: z.boolean().optional(),
		transcript: z.boolean().optional(),
		minutes: z.boolean().optional(),
		completion_resolution: z.boolean().optional(),
	})
	.strict();

/** The fields a create and a patch both hold in the same form, optional in both. */
const meetingDateField = isoDate.nullable().optional();

/** The local start time of a meeting on its date, on a 24-hour clock. */
export const MEETING_START_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The local start time of a meeting, `HH:MM`, in the zone of the meeting. It is the stored fact. */
export const meetingStartTimeField = z
	.string()
	.regex(MEETING_START_TIME_PATTERN, { message: 'meeting_start_time must be a time as HH:MM, such as 09:30.' })
	.nullable()
	.optional();

/**
 * Deprecated: the start as an instant with an offset. A request that sends it without `meeting_start_time` is converted to
 * the local time in the meeting's zone. A request that sends both must name the same minute, and the server denies one
 * that does not with `422 MEETING_START_MISMATCH`. This contract checks presence alone: a patch can omit the date or the
 * zone, so agreement depends on the stored meeting, and only the server reads it. Send `meeting_start_time`.
 */
const meetingStartsAtField = isoDateTimeWithOffset.nullable().optional();

/**
 * The zone a meeting is held in: an IANA name that `Intl` accepts (plan D4). Every render of a meeting time passes the
 * stored zone to `Intl`, which throws on an unknown one, and the pattern denies an offset form such as `+05:00`.
 */
const meetingTimezoneField = ianaTimeZoneSchema.nullable().optional();
const meetingLocationField = z.string().max(500).nullable().optional();
const meetingAttendanceModeField = z.enum(MEETING_ATTENDANCE_MODES).optional();

/**
 * The link to join a meeting online: an `https` URL, stored in its normalized form. It is optional in every mode, and an
 * `in_person` meeting holds none. A passcode goes in the link, which no audit row records.
 */
export const meetingLinkField = httpsUrl(MEETING_LINK_MAX_LENGTH).nullable().optional();
const meetingStatusField = z.enum(MEETING_STATUSES).optional();
const meetingDocumentField = uuid.nullable().optional();
const meetingPlaceholdersField = meetingPlaceholderArtifactsFields.optional();
const meetingAgendaItemsField = z.array(agendaItemBody).optional();
const meetingVirtualField = z.boolean().optional();
const meetingRecordFlowField = z.enum(MEETING_RECORD_FLOWS).optional();
const meetingHasRecordingField = z.boolean().optional();

/**
 * The document that the caller expects each changed link to name now, or `null` for no link. A link that names another document answers
 * `409 MEETING_LINK_CHANGED` and nothing is written. A link that already holds the requested value applies, so a repeat succeeds.
 */
export const meetingExpectedLinksFields = z
	.object({
		agenda_id: meetingDocumentField,
		minutes_id: meetingDocumentField,
		transcript_id: meetingDocumentField,
		completion_resolution_id: meetingDocumentField,
	})
	.strict();

const meetingExpectedLinksField = meetingExpectedLinksFields.refine(
	(expected) => MEETING_LINK_FIELDS.some((field) => expected[field] !== undefined),
	{ message: 'expected_links names at least one link.' },
);

const governingBodyField = z.enum(GOVERNING_BODIES);
const meetingFormatField = z.enum(MEETING_FORMATS);

/**
 * `POST /api/companies/[id]/meetings`. Strict, as the route is, so the legacy
 * `meeting_type` is denied. The app defaults `record_flow` (`standard`) and
 * `has_recording` (false) over this contract. `virtual` is deprecated: the
 * meeting reads it from `attendance_mode`, and a request that names it alone
 * maps `true` to `virtual` and `false` to `in_person`.
 */
export const meetingCreateFields = z
	.object({
		governing_body: governingBodyField,
		meeting_format: meetingFormatField,
		meeting_date: meetingDateField,
		meeting_start_time: meetingStartTimeField,
		meeting_starts_at: meetingStartsAtField,
		meeting_timezone: meetingTimezoneField,
		location: meetingLocationField,
		attendance_mode: meetingAttendanceModeField,
		meeting_link: meetingLinkField,
		status: meetingStatusField,
		agenda_id: meetingDocumentField,
		minutes_id: meetingDocumentField,
		transcript_id: meetingDocumentField,
		completion_resolution_id: meetingDocumentField,
		create_placeholders: meetingPlaceholdersField,
		agenda_items: meetingAgendaItemsField,
		virtual: meetingVirtualField,
		record_flow: meetingRecordFlowField,
		has_recording: meetingHasRecordingField,
	})
	.strict();

/**
 * `PATCH /api/companies/[id]/meetings/[meetingId]`. Every field is optional,
 * and the patch is written as given, so it applies no default: a patch that
 * omits `record_flow` must not read as `standard`.
 */
export const meetingUpdateFields = z
	.object({
		governing_body: governingBodyField.optional(),
		meeting_format: meetingFormatField.optional(),
		meeting_date: meetingDateField,
		meeting_start_time: meetingStartTimeField,
		meeting_starts_at: meetingStartsAtField,
		meeting_timezone: meetingTimezoneField,
		location: meetingLocationField,
		attendance_mode: meetingAttendanceModeField,
		meeting_link: meetingLinkField,
		status: meetingStatusField,
		agenda_id: meetingDocumentField,
		minutes_id: meetingDocumentField,
		transcript_id: meetingDocumentField,
		completion_resolution_id: meetingDocumentField,
		create_placeholders: meetingPlaceholdersField,
		agenda_items: meetingAgendaItemsField,
		virtual: meetingVirtualField,
		record_flow: meetingRecordFlowField,
		has_recording: meetingHasRecordingField,
		expected_links: meetingExpectedLinksField.optional(),
	})
	.strict();

/**
 * The start fields of a create body: a start time comes with a zone, and a zone comes with a start time or a legacy
 * instant. A `null` reads as absent. A patch does not apply this check, because it merges with the stored meeting. The
 * server's write planner checks the merged meeting: it converts a legacy instant
 * alone in the stored zone, and it denies an instant and a wall time that name different minutes
 * (`422 MEETING_START_MISMATCH`). This check compares no values.
 */
export function checkMeetingStartPairing(
	meeting: { meeting_start_time?: string | null; meeting_starts_at?: string | null; meeting_timezone?: string | null },
	context: IssueSink,
): void {
	if ((meeting.meeting_start_time ?? null) !== null && !meeting.meeting_timezone) {
		context.addIssue({
			code: 'custom',
			path: ['meeting_timezone'],
			message: 'meeting_timezone is required when meeting_start_time is provided.',
		});
	}

	if ((meeting.meeting_timezone ?? null) !== null && !meeting.meeting_start_time && !meeting.meeting_starts_at) {
		context.addIssue({
			code: 'custom',
			path: ['meeting_start_time'],
			message: 'meeting_start_time is required when meeting_timezone is provided.',
		});
	}
}

/** A standard record-complete meeting names its minutes. A create that names no flow is a standard one. */
export function checkStandardRecordCompleteHasMinutes(
	meeting: { record_flow?: string; status?: string; minutes_id?: string | null },
	context: IssueSink,
): void {
	if ((meeting.record_flow ?? 'standard') === 'standard' && meeting.status === 'record_complete' && !meeting.minutes_id) {
		context.addIssue({
			code: 'custom',
			path: ['minutes_id'],
			message: 'Standard record-complete meetings require minutes_id.',
		});
	}
}

/** A reconstructed meeting records a meeting that already happened, so it is never planned. */
export function checkReconstructedMeetingNotPlanned(meeting: { record_flow?: string; status?: string }, context: IssueSink): void {
	if (meeting.record_flow === 'reconstructed' && meeting.status === 'planned') {
		context.addIssue({
			code: 'custom',
			path: ['status'],
			message: 'Reconstructed meetings cannot use planned status.',
		});
	}
}

/** The attendance fields of a request, as a create or a patch names them. */
interface MeetingAttendanceInput {
	attendance_mode?: MeetingAttendanceMode;
	virtual?: boolean;
	meeting_link?: string | null;
	location?: string | null;
	record_flow?: string;
}

/**
 * The attendance rules a request states on its own. A request that names both `virtual` and `attendance_mode` names a
 * consistent pair. A link never accompanies `in_person`, named as the mode or as `virtual: false` with no mode. A
 * standard create that names `in_person` or `hybrid` names a location. A patch states no location rule here, because the
 * rule reads the merged meeting, which the write plan holds.
 */
export function checkMeetingAttendance(meeting: MeetingAttendanceInput, context: IssueSink, operation: 'create' | 'update' = 'update'): void {
	const mode = meeting.attendance_mode;
	if (mode !== undefined && meeting.virtual !== undefined && meeting.virtual !== attendanceModeOffersVirtual(mode)) {
		context.addIssue({
			code: 'custom',
			path: ['virtual'],
			message: 'virtual must be true for a virtual or hybrid meeting and false for an in_person meeting.',
		});
	}

	const namesLink = meeting.meeting_link !== undefined && meeting.meeting_link !== null;
	if (namesLink && (mode === 'in_person' || (mode === undefined && meeting.virtual === false))) {
		context.addIssue({ code: 'custom', path: ['meeting_link'], message: 'An in_person meeting holds no meeting_link.' });
	}

	const standard = (meeting.record_flow ?? 'standard') === 'standard';
	if (operation === 'create' && standard && (mode === 'in_person' || mode === 'hybrid') && (meeting.location ?? '').trim() === '') {
		context.addIssue({ code: 'custom', path: ['location'], message: 'location is required for an in_person or hybrid meeting.' });
	}
}

type MeetingCreateInput = Parameters<typeof checkMeetingStartPairing>[0] &
	Parameters<typeof checkStandardRecordCompleteHasMinutes>[0] &
	Parameters<typeof checkReconstructedMeetingNotPlanned>[0] &
	MeetingAttendanceInput;

/** Every rule of a create, in the order the app reports them. */
export function checkMeetingCreate(meeting: MeetingCreateInput, context: IssueSink): void {
	checkMeetingStartPairing(meeting, context);
	checkStandardRecordCompleteHasMinutes(meeting, context);
	checkReconstructedMeetingNotPlanned(meeting, context);
	checkMeetingAttendance(meeting, context, 'create');
}

type MeetingUpdateInput = MeetingCreateInput &
	Partial<Record<(typeof MEETING_LINK_FIELDS)[number], string | null>> & { expected_links?: z.infer<typeof meetingExpectedLinksFields> };

/** An expectation is a condition of a change, so each expected link stands beside the new value of that link. */
function checkExpectedLinksAreChanged(meeting: MeetingUpdateInput, context: IssueSink): void {
	for (const field of MEETING_LINK_FIELDS) {
		if (meeting.expected_links?.[field] === undefined || meeting[field] !== undefined) continue;
		context.addIssue({ code: 'custom', path: ['expected_links', field], message: `expected_links.${field} needs ${field} in the same request.` });
	}
}

/**
 * Every rule of a patch. The route checks the minutes, the location and the start of the merged meeting, so the patch
 * states none of those rules. A patch can name the zone alone, or the start time alone, and the server's write planner
 * pairs it with the stored field (`422 MEETING_START_INCOMPLETE` when the merged meeting lacks one).
 */
export function checkMeetingUpdate(meeting: MeetingUpdateInput, context: IssueSink): void {
	checkReconstructedMeetingNotPlanned(meeting, context);
	checkMeetingAttendance(meeting, context, 'update');
	checkExpectedLinksAreChanged(meeting, context);
}

export const meetingCreateBody = meetingCreateFields.superRefine(checkMeetingCreate);

export const meetingUpdateBody = meetingUpdateFields.superRefine(checkMeetingUpdate);

// ---------------------------------------------------------------------------
// Agenda save
// ---------------------------------------------------------------------------

/** `PUT /api/companies/[id]/meetings/[meetingId]/agenda`: the items and the agenda document, saved together. */
export const meetingAgendaSaveFields = z.object({
	agenda_items: z.array(agendaItemBody),
	doc_id: uuid.optional(),
	title: z.string().min(1),
	markdown: z.string(),
	metadata: z.record(z.string(), z.unknown()),
	doc_type: z.enum(AGENDA_DOCUMENT_TYPES),
	event_date: isoDate,
});

export const meetingAgendaSaveBody = meetingAgendaSaveFields;

// ---------------------------------------------------------------------------
// Attendees
// ---------------------------------------------------------------------------

const attendeeNameField = z.string().min(1).max(ATTENDEE_NAME_MAX_LENGTH);
const attendeeRoleField = z.enum(ATTENDEE_ROLES);
const attendeePersonField = uuid.optional();

/** One attendee: a name as the minutes record it, a role, and the person record when there is one. */
export const attendeeAddSingleFields = z.object({
	name: attendeeNameField,
	role: attendeeRoleField,
	person_id: attendeePersonField,
});

/** Several attendees in one request, in one statement. */
export const attendeeAddBatchFields = z.object({
	attendees: z.array(attendeeAddSingleFields).min(1).max(ATTENDEE_BATCH_MAX_SIZE),
});

/** `POST /api/companies/[id]/meetings/[meetingId]/attendees`: a batch, or one attendee. A batch is tried first. */
export const attendeeAddBody = z.union([attendeeAddBatchFields, attendeeAddSingleFields]);

/**
 * `PATCH /api/companies/[id]/meetings/[meetingId]/attendees/[attendeeId]`. Every
 * field is optional and the patch applies no default. The patch edits the name,
 * the role and `present`. It takes no `person_id`: an attendee's person changes
 * by removing the attendee and adding the person (owner decision, 2026-10-02).
 * The body denies an empty patch.
 */
export const attendeeUpdateFields = z.object({
	name: attendeeNameField.optional(),
	role: attendeeRoleField.optional(),
	present: z.boolean().nullable().optional(),
});

export const attendeeUpdateBody = attendeeUpdateFields.superRefine(checkPatchNotEmpty);

// ---------------------------------------------------------------------------
// Notice send
// ---------------------------------------------------------------------------

/**
 * One notice recipient. The address is trimmed before its format is checked, so
 * a value with a line break inside cannot reach the mail server. The method
 * form `.email()` keeps the route's issues for a value that is not a string:
 * the pipe form `.pipe(z.email())` reports one fewer for a long list. The app
 * defaults `source` to `adhoc` and `recipient_classes` to none, and removes a
 * repeated class.
 */
export const noticeRecipientFields = z.object({
	name: z.string().min(1),
	to_address: z.string().trim().email().max(NOTICE_ADDRESS_MAX_LENGTH),
	person_id: uuid.nullable().optional(),
	source: z.enum(['register', 'adhoc']).optional(),
	recipient_classes: z.array(z.enum(RECIPIENT_CLASSES)).optional(),
});

/**
 * `POST /api/companies/[id]/meetings/[meetingId]/notices`: email the notice to
 * each recipient. The route needs the send grant of an API key. The app
 * defaults `include_agenda` to `true`.
 */
export const noticeSendFields = z.object({
	recipients: z.array(noticeRecipientFields).min(1),
	include_agenda: z.boolean().optional(),
});

export const noticeSendBody = noticeSendFields;

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/**
 * A row of the `meeting_records` view: the `meetings` columns and the completion facts the view derives.
 * `agenda_items` is a list of agenda items, a `jsonb` shape; the route sends an empty list for a non-array value.
 */
export const meetingRecordRow = z.object({
	id: z.string(),
	company_id: z.string(),
	governing_body: z.string(),
	meeting_format: z.string(),
	meeting_date: z.string().nullable(),
	/** The local start time, `HH:MM`, in `meeting_timezone`. */
	meeting_start_time: z.string().nullable(),
	/** Deprecated: derived from the wall time. Null with no start time, or for a wall time that does not exist in its zone. */
	meeting_starts_at: z.string().nullable(),
	meeting_timezone: z.string().nullable(),
	location: z.string().nullable(),
	virtual: z.boolean(),
	attendance_mode: z.enum(MEETING_ATTENDANCE_MODES),
	meeting_link: z.string().nullable(),
	status: z.string(),
	record_flow: z.string(),
	agenda_id: z.string().nullable(),
	minutes_id: z.string().nullable(),
	transcript_id: z.string().nullable(),
	completion_resolution_id: z.string().nullable(),
	has_recording: z.boolean(),
	agenda_items: z.array(jsonValue),
	created_by: z.string().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
	has_agenda: z.boolean(),
	has_recording_artifact: z.boolean(),
	has_transcript: z.boolean(),
	has_minutes: z.boolean(),
	has_completion_resolution: z.boolean(),
	derived_completion_evidence: z.string().nullable(),
	derived_is_record_complete: z.boolean(),
	is_standard_complete: z.boolean(),
	missing_standard_artifacts: z.array(z.string()),
});

/** A meeting record with the count of its attendees that are not removed. */
export const meetingWithCountRow = meetingRecordRow.extend({ attendee_count: z.number() });

/** A `meeting_attendees` row with every column. */
export const meetingAttendeeRow = z.object({
	id: z.string(),
	meeting_id: z.string(),
	company_id: z.string(),
	person_id: z.string().nullable(),
	name: z.string(),
	role: z.string(),
	present: z.boolean().nullable(),
	deleted_at: z.string().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
});

/** An attendee with the person it names embedded (null when the attendee names no person). */
export const meetingAttendeeWithPersonRow = meetingAttendeeRow.extend({
	person: z.object({ id: z.string(), full_name: z.string() }).nullable(),
});

/** `GET /api/companies/[id]/meetings`: the meetings, with attendee counts. */
export const meetingListResponse = z.array(meetingWithCountRow);

/** `GET /api/companies/[id]/meetings/[meetingId]`: the meeting with its attendees that are not removed. */
export const meetingGetResponse = meetingWithCountRow.extend({
	attendees: z.array(meetingAttendeeWithPersonRow),
});

/** `POST /api/companies/[id]/meetings`: the meeting it created, with `attendee_count` 0. */
export const meetingCreateResponse = meetingWithCountRow;

/** `PATCH /api/companies/[id]/meetings/[meetingId]`: the meeting after the update. */
export const meetingUpdateResponse = meetingWithCountRow;

/** `PUT /api/companies/[id]/meetings/[meetingId]/agenda`: the id of the agenda document it saved. */
export const meetingAgendaSaveResponse = z.object({ agenda_id: z.string() });

/** `GET /api/companies/[id]/meetings/[meetingId]/attendees`: the attendees, oldest first. */
export const meetingAttendeeListResponse = z.array(meetingAttendeeWithPersonRow);

/** `POST /api/companies/[id]/meetings/[meetingId]/attendees`: the attendee for a single body, the list for a batch. */
export const meetingAttendeeAddResponse = z.union([meetingAttendeeRow, z.array(meetingAttendeeRow)]);

/** `PATCH /api/companies/[id]/meetings/[meetingId]/attendees/[attendeeId]`: the attendee after the update. */
export const meetingAttendeeUpdateResponse = meetingAttendeeRow;

/** `DELETE /api/companies/[id]/meetings/[meetingId]/attendees/[attendeeId]`: the soft delete answers `null`. */
export const meetingAttendeeRemoveResponse = z.null();

/** A notice warning from the notice rules. */
export const noticeWarningRow = z.object({
	severity: z.string(),
	code: z.string(),
	message: z.string(),
});

/** The advisory and compliance warnings of a notice. */
const noticeWarnings = z.object({
	advisory: z.array(noticeWarningRow),
	compliance: z.array(noticeWarningRow),
});

/** `GET /api/companies/[id]/meetings/[meetingId]/notices/candidates`: the register recipients, the rules and the preflight warnings. */
export const meetingNoticeCandidateListResponse = z.object({
	candidates: z.array(
		z.object({
			person_id: z.string(),
			name: z.string(),
			email: z.string(),
			source: z.string(),
			recipient_classes: z.array(z.string()),
		}),
	),
	requirements: z.object({
		id: z.string(),
		jurisdiction: z.string(),
		governing_body: z.string(),
		meeting_format: z.string(),
		minimum_notice_days: z.number().nullable(),
		maximum_notice_days: z.number().nullable(),
		articles_sensitive: z.boolean(),
		required_classes: z.array(z.string()),
		statutory_reference: z.string().nullable(),
	}),
	preflight_warnings: noticeWarnings,
});

/** `GET /api/companies/[id]/meetings/[meetingId]/notices`: the notices sent, latest first, with recipient counts. */
export const meetingNoticeListResponse = z.array(
	z.object({
		id: z.string(),
		sent_at: z.string(),
		sent_by: z.string().nullable(),
		governing_body: z.string(),
		meeting_format: z.string(),
		jurisdiction: z.string(),
		meeting_date: z.string().nullable(),
		/** The local start time the notice announced, `HH:MM`. Null on a legacy notice. */
		meeting_time: z.string().nullable(),
		/** Deprecated: derived from the notice's date, time and zone. */
		meeting_starts_at: z.string().nullable(),
		meeting_timezone: z.string().nullable(),
		location_text: z.string().nullable(),
		attendance_mode: z.enum(MEETING_ATTENDANCE_MODES).nullable(),
		meeting_link: z.string().nullable(),
		subject_snapshot: z.string(),
		recipient_count: z.number(),
	}),
);

/** `POST /api/companies/[id]/meetings/[meetingId]/notices`: on an idempotent replay, `sent_at` is the original send time. */
export const meetingNoticeSendResponse = z.object({
	notice_id: z.string(),
	recipient_count: z.number(),
	sent_at: z.string(),
	advisory_warnings: z.array(noticeWarningRow),
	compliance_warnings: z.array(noticeWarningRow),
});

/** `GET /api/companies/[id]/meetings`: the `view` filters on completion; `upcoming` keeps open records and `past` keeps complete ones. */
export const meetingListQuery = z.strictObject({ view: z.enum(['all', 'upcoming', 'past']).optional() });

/** `GET /api/companies/[id]/meetings/[meetingId]/attendees`: `include_removed=true` adds soft-deleted attendees. */
export const meetingAttendeeListQuery = z.strictObject({ include_removed: z.enum(['true', 'false']).optional() });
