/**
 * One full and one required-only body per write contract. A client test builds
 * its request from these and parses the result with the contract body.
 *
 * `full` sets every field the contract accepts, except a field the server denies
 * to the API key that sends it (`corporation_type`, `incorporation_country` and
 * `incorporation_subdivision` of a company update, `attach_invitation` of a
 * questionnaire send) and a field that another sample field makes invalid (the
 * `minutes_id` of a held meeting). Each sample is a body the server accepts from
 * a key: the spike of 2026-10-08 sent them all. `requiredOnly` is the smallest
 * body the route accepts: the required fields alone, or, for a patch whose
 * fields are all optional, one field, because the route denies an empty patch.
 * Every address sample also passes the app's subdivision and postal-code
 * checks, and every company sample the app's subdivision check, so the app's
 * parity test can read the same samples.
 *
 * A union body (a director, officer, member or attendee create) names each
 * branch's samples under `branches`, keyed by the branch, because a client
 * sends one branch. `full` and `requiredOnly` at the top repeat the branch the
 * first client sends. The agenda item union sits inside the meeting bodies, so
 * its samples are `AGENDA_ITEM_SAMPLES`: one pair for each kind of item.
 */
import type { ReadContractName, READ_CONTRACTS } from '../read-routes.js';
import type { BodylessWriteName, WriteContractName } from '../write-routes.js';
import { MERGED_READ_SAMPLES, MERGED_WRITE_SAMPLES } from './response-samples.js';

export type WriteContractSample = {
	full: unknown;
	requiredOnly: unknown;
	/**
	 * Set for a union body: one pair of samples for each branch. The director,
	 * officer and member creates key them `existing` and `new`; the attendee
	 * add keys them `single` and `batch`.
	 */
	branches?: Record<string, { full: unknown; requiredOnly: unknown }>;
};

const ADDRESS_ID = '4f1c2a9e-8b3d-4c5e-9f6a-7b8c9d0e1f2a';
const SECOND_ADDRESS_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const PERSON_ID = '33333333-3333-4333-8333-333333333333';
const MAILING_ADDRESS_ID = '11111111-1111-4111-8111-111111111111';
const DELIVERY_ADDRESS_ID = '22222222-2222-4222-8222-222222222222';
/** An entry in the history of a director, which a correction names. */
const DIRECTOR_EVENT_ID = '5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f';

/** The new-person fields every director, officer and member create names, beside the branch's own. */
const NEW_PERSON_FULL = {
	full_name: 'Jane Doe',
	email: 'jane@example.com',
	canadian_resident: true,
	is_canadian_citizen_or_pr: true,
	citizenships: ['Canada'],
} as const;

const DIRECTOR_NEW_FULL = {
	mode: 'new',
	...NEW_PERSON_FULL,
	mailing_address_id: MAILING_ADDRESS_ID,
	delivery_address_id: DELIVERY_ADDRESS_ID,
	appointed_date: '2024-01-15',
} as const;
const DIRECTOR_NEW_REQUIRED = {
	mode: 'new',
	full_name: 'Jane Doe',
	mailing_address_id: MAILING_ADDRESS_ID,
	delivery_address_id: DELIVERY_ADDRESS_ID,
	appointed_date: '2024-01-15',
} as const;
const DIRECTOR_EXISTING_FULL = {
	mode: 'existing',
	person_id: PERSON_ID,
	appointed_date: '2024-01-15',
	canadian_resident: true,
	is_canadian_citizen_or_pr: true,
	citizenships: ['Canada'],
} as const;
const DIRECTOR_EXISTING_REQUIRED = { mode: 'existing', person_id: PERSON_ID, appointed_date: '2024-01-15' } as const;

const OFFICER_NEW_FULL = {
	mode: 'new',
	...NEW_PERSON_FULL,
	mailing_address_id: MAILING_ADDRESS_ID,
	delivery_address_id: DELIVERY_ADDRESS_ID,
	title: 'other',
	title_other: 'Chief Records Officer',
	appointed_date: '2024-01-15',
} as const;
const OFFICER_NEW_REQUIRED = {
	mode: 'new',
	full_name: 'Jane Doe',
	mailing_address_id: MAILING_ADDRESS_ID,
	delivery_address_id: DELIVERY_ADDRESS_ID,
	title: 'president',
	appointed_date: '2024-01-15',
} as const;
const OFFICER_EXISTING_FULL = {
	mode: 'existing',
	person_id: PERSON_ID,
	title: 'other',
	title_other: 'Chief Records Officer',
	appointed_date: '2024-01-15',
} as const;
const OFFICER_EXISTING_REQUIRED = {
	mode: 'existing',
	person_id: PERSON_ID,
	title: 'president',
	appointed_date: '2024-01-15',
} as const;

// The class the member samples name, by id and by name: one class, so the route resolves both to it.
const MEMBERSHIP_CLASS_ID = 'c1a55e5e-7b2d-4c3e-8f4a-5b6c7d8e9f0a';

const MEMBER_EXISTING_FULL = {
	mode: 'existing',
	person_id: PERSON_ID,
	membership_class: 'Voting',
	membership_class_id: MEMBERSHIP_CLASS_ID,
	admission_date: '2024-01-15',
	notes: 'Founding member',
} as const;
// No `mode`: the route reads an absent mode as an existing person.
const MEMBER_EXISTING_REQUIRED = { person_id: PERSON_ID, admission_date: '2024-01-15' } as const;
const MEMBER_NEW_FULL = {
	mode: 'new',
	full_name: 'Jane Doe',
	email: 'jane@example.com',
	membership_class: 'Voting',
	membership_class_id: MEMBERSHIP_CLASS_ID,
	admission_date: '2024-01-15',
	notes: 'Founding member',
} as const;
const MEMBER_NEW_REQUIRED = { mode: 'new', full_name: 'Jane Doe', admission_date: '2024-01-15' } as const;

const SHARE_CLASS_ID = '90d5b0a2-6955-472e-bda6-1cd86cef90ec';
const SHARE_SOURCE_ID = '4f1c2a9e-8b3d-4c5e-9f6a-7b8c9d0e1f2a';
const SECOND_SHARE_SOURCE_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

const MEETING_DOCUMENT_ID = '0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d';
const MEETING_MINUTES_ID = '1b2c3d4e-5f6a-4b7c-8d8e-9f0a1b2c3d4e';
const MEETING_TRANSCRIPT_ID = '2c3d4e5f-6a7b-4c8d-9e9f-0a1b2c3d4e5f';
const MEETING_COMPLETION_ID = '3d4e5f6a-7b8c-4d9e-8f0a-1b2c3d4e5f6a';
const ATTENDEE_PERSON_ID = '4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a7b';

/**
 * One full and one required-only sample of each kind of agenda item. The
 * required-only action leaves out `agendaLabel`, which the app defaults.
 */
export const AGENDA_ITEM_SAMPLES = {
	required: {
		full: { kind: 'required', label: 'Call to order', templateKey: 'call_to_order' },
		requiredOnly: { kind: 'required', label: 'Call to order', templateKey: 'call_to_order' },
	},
	text: {
		full: { kind: 'text', label: 'Welcome', body: 'The chair welcomes the directors.' },
		requiredOnly: { kind: 'text', label: 'Welcome' },
	},
	procedural: {
		full: { kind: 'procedural', label: 'Adjournment', templateKey: 'adjournment' },
		requiredOnly: { kind: 'procedural', label: 'Adjournment' },
	},
	action: {
		full: {
			kind: 'action',
			showBody: true,
			clause: {
				templateId: 'approve_budget',
				title: 'Approve the budget',
				agendaLabel: 'Approve the annual budget',
				threshold: 'special',
				body: 'Be it resolved that the annual budget is approved.',
				docType: 'resolution_directors',
				particulars: { amount: 1000 },
			},
		},
		requiredOnly: {
			kind: 'action',
			clause: {
				templateId: 'approve_budget',
				title: 'Approve the budget',
				threshold: 'ordinary',
				body: 'Be it resolved that the annual budget is approved.',
				docType: 'resolution_shareholders',
				particulars: {},
			},
		},
	},
} as const;

const AGENDA_ITEMS_FULL = [
	AGENDA_ITEM_SAMPLES.required.full,
	AGENDA_ITEM_SAMPLES.text.full,
	AGENDA_ITEM_SAMPLES.procedural.full,
	AGENDA_ITEM_SAMPLES.action.full,
] as const;

const MEETING_FORM_FIELDS_FULL = [
	{
		field_key: 'amount',
		type: 'number',
		label: 'Budget amount',
		required: true,
		help_text: 'In Canadian dollars.',
		placeholder: '0',
	},
	{
		field_key: 'approver',
		type: 'people-list',
		label: 'Approver',
		required: false,
		binding: { source: 'people', selection: 'single' },
	},
	{
		field_key: 'basis',
		type: 'select',
		label: 'Basis of approval',
		required: false,
		options: ['Board meeting', 'Written resolution'],
	},
] as const;

const TEMPLATE_BASE = {
	template_key: 'approve_budget',
	jurisdiction: 'BCBCA',
	language: 'en',
	governing_body: 'directors',
	label: 'Approve the budget',
} as const;

const PRESENTATION_FULL = {
	version: 1,
	subtext: 'Read the figures aloud.',
	chair_script: 'The chair asks for a motion to approve the budget.',
	display_hint: 'budget',
} as const;

const DOCUMENT_ID = '5b7e8c1d-2a3f-4b6c-9d0e-1f2a3b4c5d6e';
const TAG_ID = '6c8f9d2e-3b4a-4c7d-8e1f-2a3b4c5d6e7f';
const MEETING_ID = '7d9a0e3f-4c5b-4d8e-9f2a-3b4c5d6e7f80';
const PINNED_FILE_ID = '8e0b1f4a-5d6c-4e9f-8a3b-4c5d6e7f8091';
const FEEDBACK_COMPANY_ID = '9f1a2b3c-4d5e-4f6a-8b7c-8d9e0f1a2b3c';

export const WRITE_CONTRACT_SAMPLES = {
	personUpdate: {
		full: {
			full_name: 'Jane Doe',
			email: 'jane@example.com',
			canadian_resident: true,
			is_canadian_citizen_or_pr: true,
			citizenships: ['Canada'],
		},
		requiredOnly: { full_name: 'Jane Doe' },
	},
	personAddressAssignments: {
		full: [
			{ purpose: 'mailing', address_id: ADDRESS_ID },
			{ purpose: 'delivery', address_id: SECOND_ADDRESS_ID },
		],
		requiredOnly: [{ purpose: 'mailing', address_id: ADDRESS_ID }],
	},
	companyAddressAssignments: {
		full: [
			{ purpose: 'registered_office_mailing', address_id: ADDRESS_ID },
			{ purpose: 'registered_office_delivery', address_id: ADDRESS_ID },
			{ purpose: 'records_office_mailing', address_id: SECOND_ADDRESS_ID },
			{ purpose: 'records_office_delivery', address_id: SECOND_ADDRESS_ID },
		],
		requiredOnly: [{ purpose: 'registered_office_mailing', address_id: ADDRESS_ID }],
	},
	addressCreate: {
		full: {
			label: 'Head office',
			line1: '1 Main Street',
			line2: 'Suite 200',
			city: 'Vancouver',
			province: 'BC',
			postal_code: 'V6B 1A1',
			country: 'CA',
		},
		requiredOnly: { line1: '1 Main Street', city: 'Vancouver', province: 'BC', postal_code: 'V6B 1A1' },
	},
	addressUpdate: {
		full: {
			label: 'Records office',
			line1: '2 Harbour Road',
			line2: null,
			city: 'Victoria',
			province: 'BC',
			postal_code: 'V8W 1A1',
			country: 'CA',
		},
		requiredOnly: { city: 'Victoria' },
	},
	companyCreate: {
		full: {
			name: 'Example Holdings Ltd.',
			incorporation_country: 'CA',
			incorporation_subdivision: 'BC',
			jurisdiction: 'BCBCA',
			corporation_number: 'BC1234567',
			incorporation_date: '2020-01-15',
			fiscal_year_end_month: 12,
			business_number: '123456789',
			entity_term: 'Corporation',
			corporation_type: 'private',
			nuans_reference: '123456789',
		},
		requiredOnly: {
			name: 'Example Holdings Ltd.',
			incorporation_country: 'CA',
			incorporation_subdivision: 'BC',
			incorporation_date: '2020-01-15',
			fiscal_year_end_month: 12,
		},
	},
	companyUpdate: {
		full: {
			name: 'Example Holdings Inc.',
			jurisdiction: 'OBCA',
			corporation_number: '1234567',
			incorporation_date: '2021-03-01',
			fiscal_year_end_month: 6,
			business_number: '987654321',
			nuans_reference: '987654321',
		},
		requiredOnly: { name: 'Example Holdings Inc.' },
	},
	companySettingsUpdate: {
		full: { entity_term: 'Society' },
		requiredOnly: { entity_term: 'Society' },
	},
	companySetupUpdate: {
		full: { wizard_skipped: true },
		requiredOnly: { wizard_skipped: false },
	},
	directorCreate: {
		full: DIRECTOR_NEW_FULL,
		requiredOnly: DIRECTOR_NEW_REQUIRED,
		branches: {
			new: { full: DIRECTOR_NEW_FULL, requiredOnly: DIRECTOR_NEW_REQUIRED },
			existing: { full: DIRECTOR_EXISTING_FULL, requiredOnly: DIRECTOR_EXISTING_REQUIRED },
		},
	},
	directorResign: {
		full: { resigned_date: '2025-01-31' },
		requiredOnly: { resigned_date: '2025-01-31' },
	},
	directorCorrection: {
		full: { event_id: DIRECTOR_EVENT_ID, effective_on: '2024-01-16', reason: 'The minutes record the appointment on 16 January' },
		requiredOnly: { event_id: DIRECTOR_EVENT_ID, effective_on: '2024-01-16' },
	},
	directorRetraction: {
		full: { reason: 'Entered against the wrong director' },
		requiredOnly: {},
	},
	directorRestore: {
		full: { reason: 'Removed in error' },
		requiredOnly: { reason: 'Removed in error' },
	},
	officerCreate: {
		full: OFFICER_NEW_FULL,
		requiredOnly: OFFICER_NEW_REQUIRED,
		branches: {
			new: { full: OFFICER_NEW_FULL, requiredOnly: OFFICER_NEW_REQUIRED },
			existing: { full: OFFICER_EXISTING_FULL, requiredOnly: OFFICER_EXISTING_REQUIRED },
		},
	},
	officerResign: {
		full: { resigned_date: '2025-01-31', is_active: false },
		requiredOnly: { resigned_date: '2025-01-31', is_active: false },
	},
	officerCorrection: {
		full: { title: 'other', title_other: 'Chief Records Officer', appointed_date: '2024-01-15' },
		requiredOnly: { title: 'president' },
	},
	shareholderCreate: {
		full: {
			full_name: 'Jane Doe',
			email: 'jane@example.com',
			mailing_address_id: MAILING_ADDRESS_ID,
			delivery_address_id: DELIVERY_ADDRESS_ID,
		},
		requiredOnly: {
			full_name: 'Jane Doe',
			mailing_address_id: MAILING_ADDRESS_ID,
			delivery_address_id: DELIVERY_ADDRESS_ID,
		},
	},
	memberCreate: {
		full: MEMBER_EXISTING_FULL,
		requiredOnly: MEMBER_EXISTING_REQUIRED,
		branches: {
			existing: { full: MEMBER_EXISTING_FULL, requiredOnly: MEMBER_EXISTING_REQUIRED },
			new: { full: MEMBER_NEW_FULL, requiredOnly: MEMBER_NEW_REQUIRED },
		},
	},
	memberUpdate: {
		full: {
			membership_class: 'Voting',
			membership_class_id: MEMBERSHIP_CLASS_ID,
			cessation_date: '2025-12-31',
			cessation_reason: 'Resigned',
			notes: 'Left the society',
		},
		requiredOnly: { cessation_date: '2025-12-31' },
	},
	membershipClassCreate: {
		full: {
			name: 'Honorary',
			description: 'Granted by the board. Pays no dues.',
			voting_rights: false,
		},
		requiredOnly: { name: 'Associate' },
	},
	membershipClassUpdate: {
		full: {
			name: 'Life',
			description: 'Admitted for life by a special resolution.',
			voting_rights: true,
			is_active: true,
		},
		requiredOnly: { is_active: false },
	},
	shareIssue: {
		full: {
			person_id: PERSON_ID,
			share_class_id: SHARE_CLASS_ID,
			num_shares: 100,
			certificate_number: 'C-001',
			acquired_date: '2024-01-15',
			consideration_amount: 1000.5,
			consideration_type: 'cash',
		},
		requiredOnly: {
			person_id: PERSON_ID,
			share_class_id: SHARE_CLASS_ID,
			num_shares: 100,
			acquired_date: '2024-01-15',
		},
	},
	shareTransfer: {
		full: {
			to_person_id: PERSON_ID,
			sources: [
				{ source_transaction_id: SHARE_SOURCE_ID, amount: 50 },
				{ source_transaction_id: SECOND_SHARE_SOURCE_ID, amount: 25 },
			],
			certificate_number: 'C-002',
			transaction_date: '2024-06-30',
			consideration_amount: 500,
			consideration_type: 'mixed',
		},
		requiredOnly: {
			to_person_id: PERSON_ID,
			sources: [{ source_transaction_id: SHARE_SOURCE_ID, amount: 50 }],
			transaction_date: '2024-06-30',
		},
	},
	shareRedeem: {
		full: {
			person_id: PERSON_ID,
			sources: [{ source_transaction_id: SHARE_SOURCE_ID, amount: 50 }],
			transaction_date: '2024-12-31',
			consideration_amount: 250,
			consideration_type: 'non_cash',
		},
		requiredOnly: {
			person_id: PERSON_ID,
			sources: [{ source_transaction_id: SHARE_SOURCE_ID, amount: 50 }],
			transaction_date: '2024-12-31',
		},
	},
	shareClassCreate: {
		full: {
			name: 'Class B Preferred',
			share_type: 'preferred',
			voting_rights: false,
			par_value: 0.0001,
			authorized_shares: 1000000,
			dividend_cumulative: true,
			dividend_participating: false,
			liquidation_priority: 1,
			converts_to_class_id: SHARE_CLASS_ID,
			conversion_ratio: 2,
		},
		requiredOnly: { name: 'Class A Common' },
	},
	shareClassUpdate: {
		full: {
			name: 'Class B Preferred',
			share_type: 'preferred',
			voting_rights: false,
			par_value: 0.0001,
			authorized_shares: 1000000,
			dividend_cumulative: true,
			dividend_participating: false,
			liquidation_priority: 1,
			converts_to_class_id: SHARE_CLASS_ID,
			conversion_ratio: 2,
		},
		requiredOnly: { name: 'Class A Common' },
	},
	documentCreate: {
		full: {
			title: 'Directors resolution, January 2024',
			doc_type: 'resolution_directors',
			origin: 'authored',
			status: 'approved',
			current_markdown: '# Resolution\n\nBe it resolved.',
			event_date: '2024-01-15',
			metadata: { source: 'contract sample' },
			change_summary: 'First draft',
		},
		requiredOnly: { title: 'Directors resolution, January 2024', doc_type: 'resolution_directors' },
	},
	documentUpdate: {
		full: {
			title: 'Directors resolution, January 2024 (signed)',
			doc_type: 'resolution_directors',
			status: 'signed',
			current_markdown: '# Resolution\n\nBe it resolved, and signed.',
			event_date: '2024-01-16',
			metadata: { source: 'contract sample' },
			change_summary: 'Signed copy',
		},
		requiredOnly: { title: 'Directors resolution, January 2024 (signed)' },
	},
	documentTagAssign: {
		full: { tag_id: TAG_ID },
		requiredOnly: { tag_id: TAG_ID },
	},
	tagCreate: {
		full: { name: 'board', parent_path: 'minutes' },
		requiredOnly: { name: 'board' },
	},
	tagUpdate: {
		full: { name: 'board_2024', parent_path: 'minutes' },
		requiredOnly: { name: 'board_2024' },
	},
	recordApprovalLink: {
		full: { resource_type: 'share_transaction', resource_id: SHARE_SOURCE_ID, document_id: DOCUMENT_ID },
		requiredOnly: { resource_type: 'share_transaction', resource_id: SHARE_SOURCE_ID, document_id: DOCUMENT_ID },
	},
	dataRoomPackageCreate: {
		full: {
			name: 'Term loan diligence',
			purpose: 'Lender review',
			description: 'The records the lender asked for.',
			preset_key: 'lender_financing',
		},
		requiredOnly: { name: 'Term loan diligence' },
	},
	dataRoomDocumentAdd: {
		full: { document_id: DOCUMENT_ID, slot_key: 'articles', sort_order: 2, pinned_file_id: PINNED_FILE_ID },
		requiredOnly: { document_id: DOCUMENT_ID },
	},
	// The full sample is the meeting-scoped export, which names a meeting; the required-only sample is the other kind.
	dataRoomExportAdd: {
		full: { export_type: 'notice_compliance_summary', meeting_id: MEETING_ID, sort_order: 1 },
		requiredOnly: { export_type: 'cap_table_pdf' },
	},
	dataRoomRecordViewAdd: {
		full: { record_scope: 'cap_table', sort_order: 3 },
		requiredOnly: { record_scope: 'cap_table' },
	},
	meetingCreate: {
		full: {
			governing_body: 'directors',
			meeting_format: 'annual',
			meeting_date: '2026-03-15',
			meeting_start_time: '10:00',
			meeting_starts_at: '2026-03-15T10:00:00-07:00',
			meeting_timezone: 'America/Vancouver',
			location: 'Dial-in 555-0100',
			attendance_mode: 'virtual',
			meeting_link: 'https://example.com/j/123',
			status: 'held',
			agenda_id: MEETING_DOCUMENT_ID,
			transcript_id: MEETING_TRANSCRIPT_ID,
			completion_resolution_id: MEETING_COMPLETION_ID,
			create_placeholders: { agenda: true },
			agenda_items: AGENDA_ITEMS_FULL,
			virtual: true,
			record_flow: 'standard',
			has_recording: true,
		},
		requiredOnly: { governing_body: 'directors', meeting_format: 'regular' },
	},
	meetingUpdate: {
		full: {
			governing_body: 'shareholders',
			meeting_format: 'special',
			meeting_date: '2026-04-20',
			meeting_start_time: '14:30',
			meeting_starts_at: '2026-04-20T14:30:00-07:00',
			meeting_timezone: 'America/Vancouver',
			location: 'Boardroom',
			attendance_mode: 'hybrid',
			meeting_link: 'https://example.com/j/123',
			status: 'minutes_pending',
			agenda_id: MEETING_DOCUMENT_ID,
			minutes_id: MEETING_MINUTES_ID,
			transcript_id: MEETING_TRANSCRIPT_ID,
			completion_resolution_id: MEETING_COMPLETION_ID,
			create_placeholders: { transcript: true, completion_resolution: true },
			agenda_items: AGENDA_ITEMS_FULL,
			virtual: true,
			record_flow: 'standard',
			has_recording: false,
		},
		requiredOnly: { location: 'Boardroom' },
	},
	meetingAgendaSave: {
		full: {
			agenda_items: AGENDA_ITEMS_FULL,
			doc_id: MEETING_DOCUMENT_ID,
			title: 'Directors meeting agenda, March 2026',
			markdown: '# Agenda\n\n1. Call to order',
			metadata: { source: 'contract sample' },
			doc_type: 'agenda_directors',
			event_date: '2026-03-15',
		},
		requiredOnly: {
			agenda_items: [],
			title: 'Directors meeting agenda, March 2026',
			markdown: '# Agenda',
			metadata: {},
			doc_type: 'agenda_shareholders',
			event_date: '2026-03-15',
		},
	},
	meetingAttendeeAdd: {
		full: { name: 'Jane Doe', role: 'director', person_id: ATTENDEE_PERSON_ID },
		requiredOnly: { name: 'Jane Doe', role: 'chair' },
		branches: {
			single: {
				full: { name: 'Jane Doe', role: 'director', person_id: ATTENDEE_PERSON_ID },
				requiredOnly: { name: 'Jane Doe', role: 'chair' },
			},
			batch: {
				full: {
					attendees: [
						{ name: 'Jane Doe', role: 'director', person_id: ATTENDEE_PERSON_ID },
						{ name: 'Ravi Patel', role: 'counsel' },
					],
				},
				requiredOnly: { attendees: [{ name: 'Jane Doe', role: 'secretary' }] },
			},
		},
	},
	meetingAttendeeUpdate: {
		full: { name: 'Jane Doe', role: 'secretary', present: true },
		requiredOnly: { present: false },
	},
	meetingNoticeSend: {
		full: {
			recipients: [
				{
					name: 'Jane Doe',
					to_address: 'jane@example.com',
					person_id: ATTENDEE_PERSON_ID,
					source: 'register',
					recipient_classes: ['directors', 'shareholders'],
				},
				{ name: 'Ravi Patel', to_address: 'ravi@example.com', source: 'adhoc' },
			],
			include_agenda: false,
		},
		requiredOnly: { recipients: [{ name: 'Jane Doe', to_address: 'jane@example.com' }] },
	},
	governanceActionCreate: {
		full: {
			...TEMPLATE_BASE,
			description: 'Approves the annual budget.',
			default_threshold_key: 'majority_of_votes_cast',
			form_fields: MEETING_FORM_FIELDS_FULL,
			body_template: 'Be it resolved that the budget of {{amount}} is approved.',
			agenda_label_template: 'Approve the budget',
		},
		requiredOnly: {
			...TEMPLATE_BASE,
			default_threshold_key: 'unanimous',
			form_fields: [],
			body_template: 'Be it resolved that the budget is approved.',
			agenda_label_template: 'Approve the budget',
		},
	},
	governanceActionUpdate: {
		full: {
			label: 'Approve the annual budget',
			description: 'Approves the annual budget of the company.',
			governing_body: 'shareholders',
			jurisdiction: 'OBCA',
			language: 'fr',
			default_threshold_key: 'two_thirds',
			form_fields: MEETING_FORM_FIELDS_FULL,
			body_template: 'Il est résolu que le budget de {{amount}} est approuvé.',
			agenda_label_template: 'Approuver le budget',
		},
		requiredOnly: { label: 'Approve the annual budget' },
	},
	resolutionTemplateCreate: {
		full: {
			...TEMPLATE_BASE,
			description: 'The annual budget package.',
			items: [{ governance_action_key: 'approve_budget' }, { governance_action_key: 'appoint_auditor' }],
		},
		requiredOnly: { ...TEMPLATE_BASE, items: [{ governance_action_key: 'approve_budget' }] },
	},
	resolutionTemplateUpdate: {
		full: {
			label: 'The annual budget and audit package',
			description: 'The budget and the auditor.',
			governing_body: 'shareholders',
			jurisdiction: 'OBCA',
			language: 'fr',
			items: [{ governance_action_key: 'approve_budget' }],
		},
		requiredOnly: { label: 'The annual budget and audit package' },
	},
	agendaTemplateCreate: {
		full: {
			...TEMPLATE_BASE,
			meeting_format: 'annual',
			description: 'The annual directors meeting.',
			items: [
				{ kind: 'procedural', template_key: 'call_to_order' },
				{ kind: 'action', template_key: 'approve_budget', show_body: true },
			],
		},
		requiredOnly: {
			...TEMPLATE_BASE,
			meeting_format: 'annual',
			items: [{ kind: 'procedural', template_key: 'call_to_order' }],
		},
	},
	agendaTemplateUpdate: {
		full: {
			template_key: 'special_shareholders',
			jurisdiction: 'OBCA',
			language: 'fr',
			governing_body: 'shareholders',
			meeting_format: 'special',
			label: 'The special shareholders meeting',
			description: 'The special shareholders meeting.',
			items: [
				{ kind: 'procedural', template_key: 'call_to_order' },
				{ kind: 'procedural', template_key: 'proof_of_notice_and_quorum' },
				{ kind: 'action', template_key: 'approve_budget', show_body: false },
				{ kind: 'procedural', template_key: 'adjournment' },
			],
		},
		requiredOnly: { label: 'The annual shareholders meeting' },
	},
	proceduralItemCreate: {
		full: { ...TEMPLATE_BASE, description: 'Open the meeting.', presentation: PRESENTATION_FULL },
		requiredOnly: { ...TEMPLATE_BASE },
	},
	proceduralItemUpdate: {
		full: {
			jurisdiction: 'OBCA',
			language: 'fr',
			governing_body: 'shareholders',
			label: 'Open the meeting',
			description: 'Open the meeting with a call to order.',
			presentation: PRESENTATION_FULL,
		},
		requiredOnly: { label: 'Open the meeting' },
	},
	transparencyEntryCreate: {
		full: {
			person_id: PERSON_ID,
			date_became_significant: '2024-01-15',
			significance_reason: 'voting_rights',
			missing_info_description: 'Date of birth not yet obtained.',
			capacity_to_manage_affairs: true,
			address_for_service: '1 Main Street, Vancouver BC V6B 1A1',
			update_steps_taken: 'Sent the questionnaire to the individual.',
		},
		requiredOnly: { person_id: PERSON_ID, date_became_significant: '2024-01-15', significance_reason: 'direct_shares' },
	},
	transparencyEntryUpdate: {
		full: {
			date_became_significant: '2024-01-15',
			date_ceased_significant: '2025-01-15',
			significance_reason: 'joint_acting',
			missing_info_description: 'Date of birth not yet obtained.',
			capacity_to_manage_affairs: false,
			address_for_service: '2 Main Street, Vancouver BC V6B 1A1',
			update_steps_taken: 'Letter sent to the individual.',
			last_verified_date: '2025-02-01',
		},
		requiredOnly: { significance_reason: 'joint_acting' },
	},
	transparencyQuestionnaireSend: {
		full: { person_id: PERSON_ID, sent_to_email: 'jane@example.com' },
		requiredOnly: { person_id: PERSON_ID, sent_to_email: 'jane@example.com' },
	},
	complianceContactCreate: {
		full: {
			full_name: 'Jane Accountant',
			email: 'jane@example.com',
			title: 'Accountant',
			receives_core: false,
			receives_proactive: false,
			receives_marketing: true,
			receives_account: true,
		},
		requiredOnly: { full_name: 'Jane Accountant', email: 'jane@example.com' },
	},
	complianceContactUpdate: {
		full: {
			full_name: 'Jane Bookkeeper',
			email: 'jane.bookkeeper@example.com',
			title: 'Bookkeeper',
			receives_core: false,
			receives_proactive: false,
			receives_marketing: true,
			receives_account: true,
			is_active: true,
		},
		requiredOnly: { full_name: 'Jane Bookkeeper' },
	},
	agmHistoryCreate: {
		full: { agm_date: '2025-06-30', notes: 'Held online.' },
		requiredOnly: { agm_date: '2025-06-30' },
	},
	agmHistoryUpdate: {
		full: { agm_date: '2025-07-15', notes: 'Rescheduled and held in person.' },
		requiredOnly: { agm_date: '2025-07-15' },
	},
	reminderComplete: {
		full: { cycle_key: 'annual_return_ann2025', task_date: '2025-06-30', notes: 'Filed with the registry.' },
		requiredOnly: {},
	},
	reminderCompletionUpdate: {
		full: { task_date: '2025-07-15', notes: 'Corrected the filing date.' },
		requiredOnly: { task_date: '2025-07-15' },
	},
	// The route answers 422 to a snooze that does not end in the future, and these bodies reach
	// the real route (write-contracts-registry.integration.test.ts, contract-fixtures.ts). The
	// instant is far ahead so it cannot pass; 2026-12-01T17:00Z did, and broke `test` from then on.
	reminderSnooze: {
		full: { cycle_key: 'directors_compliance_2026_01', snoozed_until: '2099-12-01T17:00:00Z' },
		requiredOnly: { cycle_key: 'directors_compliance_2026_01', snoozed_until: '2099-12-01T17:00:00Z' },
	},
	reminderPreferencesUpdate: {
		full: { opt_out_marketing: true, opt_out_proactive: false, opt_out_core: false },
		requiredOnly: { opt_out_marketing: true },
	},
	feedbackCommentCreate: {
		full: { body: 'Re-tested today: the export works again. Verified fixed.' },
		requiredOnly: { body: 'It still fails in Firefox.' },
	},
	feedbackCreate: {
		full: {
			kind: 'bug',
			title: 'The export button does nothing',
			body: 'I open the register and press Export. No file arrives and no message appears.',
			severity: 'major',
			page_path: '/company/abc/shares/register',
			company_id: FEEDBACK_COMPANY_ID,
		},
		requiredOnly: {
			kind: 'feature_request',
			title: 'Export the register as a spreadsheet',
			body: 'A CSV of the securities register for the auditors.',
		},
	},
} as const satisfies Record<WriteContractName, WriteContractSample>;

/** The read contracts that answer an envelope: every one but a file download. */
type EnvelopeReadName = {
	[Name in ReadContractName]: (typeof READ_CONTRACTS)[Name]['response'] extends 'binary' ? never : Name;
}[ReadContractName];

/**
 * One response payload for each read contract that answers an envelope. Each parses with its
 * contract's `response` and returns itself, and the app's conformance suite holds the same
 * schema to the real handler. The domains' samples live in `./response-samples/`.
 */
export const READ_RESPONSE_SAMPLES = MERGED_READ_SAMPLES satisfies Record<EnvelopeReadName, unknown>;

/** One response payload for each write and bodyless contract: the payload the route answers when it applies the write. */
export const WRITE_RESPONSE_SAMPLES = MERGED_WRITE_SAMPLES satisfies Record<WriteContractName | BodylessWriteName, unknown>;
