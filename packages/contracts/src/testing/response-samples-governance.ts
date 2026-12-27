/**
 * Response samples of the governance domain: meetings, attendees, notices, the governance catalog
 * and record approvals. Each parses with its contract's `response` and returns itself, so a sample sets every key the schema
 * names and no key it does not. A nullable key is set to a value in the full sample.
 */

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '22222222-2222-4222-8222-222222222222';
const PERSON_ID = '33333333-3333-4333-8333-333333333333';
const MEETING_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ATTENDEE_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const AGENDA_ID = '12121212-1212-4212-8212-121212121212';
const MINUTES_ID = '13131313-1313-4313-8313-131313131313';
const TRANSCRIPT_ID = '14141414-1414-4414-8414-141414141414';
const RESOLUTION_ID = '15151515-1515-4515-8515-151515151515';
const NOTICE_ID = '16161616-1616-4616-8616-161616161616';
const TEMPLATE_ID = '17171717-1717-4717-8717-171717171717';
const DOCUMENT_ID = '18181818-1818-4818-8818-181818181818';

/** A `meeting_records` row with every column set. */
const MEETING_RECORD = {
	id: MEETING_ID,
	company_id: COMPANY_ID,
	governing_body: 'directors',
	meeting_format: 'regular',
	meeting_date: '2026-03-15',
	meeting_start_time: '10:00',
	meeting_starts_at: '2026-03-15T17:00:00+00:00',
	meeting_timezone: 'America/Vancouver',
	location: 'Head office',
	virtual: true,
	attendance_mode: 'hybrid',
	meeting_link: 'https://example.com/j/123',
	status: 'record_complete',
	record_flow: 'standard',
	agenda_id: AGENDA_ID,
	minutes_id: MINUTES_ID,
	transcript_id: TRANSCRIPT_ID,
	completion_resolution_id: RESOLUTION_ID,
	has_recording: true,
	agenda_items: [{ kind: 'required', label: 'Call to order', templateKey: 'call_to_order' }],
	created_by: ACTOR_ID,
	created_at: '2026-03-01T17:00:00.000Z',
	updated_at: '2026-03-16T17:00:00.000Z',
	has_agenda: true,
	has_recording_artifact: true,
	has_transcript: true,
	has_minutes: true,
	has_completion_resolution: true,
	derived_completion_evidence: 'minutes',
	derived_is_record_complete: true,
	is_standard_complete: true,
	missing_standard_artifacts: ['Transcript'],
} as const;

const ATTENDEE_ROW = {
	id: ATTENDEE_ID,
	meeting_id: MEETING_ID,
	company_id: COMPANY_ID,
	person_id: PERSON_ID,
	name: 'Jane Doe',
	role: 'chair',
	present: true,
	deleted_at: '2026-03-20T17:00:00.000Z',
	created_at: '2026-03-01T17:00:00.000Z',
	updated_at: '2026-03-20T17:00:00.000Z',
} as const;

const ATTENDEE_WITH_PERSON = { ...ATTENDEE_ROW, person: { id: PERSON_ID, full_name: 'Jane Doe' } } as const;

const NOTICE_WARNING = {
	severity: 'compliance',
	code: 'short_notice',
	message: 'This notice gives 3 days. The minimum is 7 days.',
} as const;

const GOVERNANCE_ACTION = {
	id: TEMPLATE_ID,
	company_id: COMPANY_ID,
	template_key: 'appoint_director',
	jurisdiction: 'generic',
	language: 'en',
	label: 'Appoint a director',
	description: 'Appoints a director.',
	default_threshold_key: 'ordinary',
	form_fields: [{ key: 'person', type: 'person', label: 'Director' }],
	body_template: 'RESOLVED that {{person}} is appointed a director.',
	created_by: ACTOR_ID,
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
	agenda_label_template: 'Appointment of {{person}}',
	company_scope: 'company',
	governing_body: 'directors',
	presentation: { version: 1 },
	requires_share_capital: false,
} as const;

const RESOLUTION_TEMPLATE = {
	id: TEMPLATE_ID,
	company_scope: 'company',
	company_id: COMPANY_ID,
	jurisdiction: 'generic',
	language: 'en',
	governing_body: 'directors',
	template_key: 'annual_package',
	label: 'Annual resolutions',
	description: 'The resolutions passed each year.',
	items: [{ governance_action_key: 'appoint_director' }],
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
} as const;

const AGENDA_TEMPLATE = {
	id: TEMPLATE_ID,
	company_scope: 'company',
	company_id: COMPANY_ID,
	jurisdiction: 'generic',
	language: 'en',
	governing_body: 'directors',
	template_key: 'regular_board',
	label: 'Regular board meeting',
	description: 'The usual board agenda.',
	items: [{ kind: 'procedural', template_key: 'call_to_order' }],
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
	meeting_format: 'regular',
} as const;

const PROCEDURAL_ITEM = {
	id: TEMPLATE_ID,
	company_scope: 'company',
	company_id: COMPANY_ID,
	jurisdiction: 'generic',
	language: 'en',
	governing_body: 'directors',
	template_key: 'call_to_order',
	label: 'Call to order',
	description: 'The chair opens the meeting.',
	presentation: { version: 1 },
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
} as const;

export const GOVERNANCE_READ_SAMPLES = {
	meetingList: [{ ...MEETING_RECORD, attendee_count: 3 }],
	meetingGet: { ...MEETING_RECORD, attendee_count: 1, attendees: [ATTENDEE_WITH_PERSON] },
	meetingAttendeeList: [ATTENDEE_WITH_PERSON],
	meetingNoticeCandidateList: {
		candidates: [
			{
				person_id: PERSON_ID,
				name: 'Jane Doe',
				email: 'jane@example.com',
				source: 'register',
				recipient_classes: ['directors'],
			},
		],
		requirements: {
			id: TEMPLATE_ID,
			jurisdiction: 'generic',
			governing_body: 'directors',
			meeting_format: 'regular',
			minimum_notice_days: 7,
			maximum_notice_days: 60,
			articles_sensitive: true,
			required_classes: ['directors'],
			statutory_reference: 'BCBCA s. 140',
		},
		preflight_warnings: { advisory: [{ ...NOTICE_WARNING, severity: 'advisory' }], compliance: [NOTICE_WARNING] },
	},
	meetingNoticeList: [
		{
			id: NOTICE_ID,
			sent_at: '2026-03-01T17:00:00.000Z',
			sent_by: ACTOR_ID,
			governing_body: 'directors',
			meeting_format: 'regular',
			jurisdiction: 'generic',
			meeting_date: '2026-03-15',
			meeting_time: '10:00',
			meeting_starts_at: '2026-03-15T17:00:00+00:00',
			meeting_timezone: 'America/Vancouver',
			location_text: 'Head office',
			attendance_mode: 'hybrid',
			meeting_link: 'https://example.com/j/123',
			subject_snapshot: 'Notice of a regular directors meeting',
			recipient_count: 3,
		},
	],
	governanceActionList: [GOVERNANCE_ACTION],
	resolutionTemplateList: [RESOLUTION_TEMPLATE],
	agendaTemplateList: [AGENDA_TEMPLATE],
	proceduralItemList: [PROCEDURAL_ITEM],
	requiredAgendaItemList: [
		{ procedural_item_key: 'call_to_order', label: 'Call to order', position: 1, position_constraint: 'start' },
	],
} as const;

export const GOVERNANCE_WRITE_SAMPLES = {
	meetingCreate: { ...MEETING_RECORD, attendee_count: 0 },
	meetingUpdate: { ...MEETING_RECORD, attendee_count: 3 },
	meetingAgendaSave: { agenda_id: AGENDA_ID },
	meetingAttendeeAdd: ATTENDEE_ROW,
	meetingAttendeeUpdate: ATTENDEE_ROW,
	meetingNoticeSend: {
		notice_id: NOTICE_ID,
		recipient_count: 3,
		sent_at: '2026-03-01T17:00:00.000Z',
		advisory_warnings: [{ ...NOTICE_WARNING, severity: 'advisory' }],
		compliance_warnings: [NOTICE_WARNING],
	},
	meetingAttendeeRemove: null,
	governanceActionCreate: GOVERNANCE_ACTION,
	governanceActionUpdate: GOVERNANCE_ACTION,
	resolutionTemplateCreate: RESOLUTION_TEMPLATE,
	resolutionTemplateUpdate: RESOLUTION_TEMPLATE,
	agendaTemplateCreate: AGENDA_TEMPLATE,
	agendaTemplateUpdate: AGENDA_TEMPLATE,
	proceduralItemCreate: PROCEDURAL_ITEM,
	proceduralItemUpdate: PROCEDURAL_ITEM,
	recordApprovalLink: {
		id: TEMPLATE_ID,
		company_id: COMPANY_ID,
		resource_type: 'share_transaction',
		resource_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
		document_id: DOCUMENT_ID,
		governing_body: 'directors',
		created_by: ACTOR_ID,
		created_at: '2026-03-01T17:00:00.000Z',
	},
} as const;
