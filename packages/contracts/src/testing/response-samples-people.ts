/**
 * Response samples of the people domain: one payload for each read contract and each write contract
 * of the domain. Each parses with its contract's `response` and returns itself, so a sample sets every key the schema
 * names and no key it does not. A nullable key is set to a value in the full sample.
 */

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const PERSON_ID = '33333333-3333-4333-8333-333333333333';
const DIRECTOR_ID = '44444444-4444-4444-8444-444444444444';
const OFFICER_ID = '55555555-5555-4555-8555-555555555555';
const SHAREHOLDER_ID = '66666666-6666-4666-8666-666666666666';
const ADDRESS_ID = '77777777-7777-4777-8777-777777777777';
const ENTRY_ID = '88888888-8888-4888-8888-888888888888';
const CLASS_ID = '99999999-9999-4999-8999-999999999999';
const TRANSACTION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LOT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACTOR_ID = '22222222-2222-4222-8222-222222222222';
const APPOINTED_EVENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccc01';
const RESIGNED_EVENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccc02';
const CORRECTED_EVENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccc03';
const RETRACTED_EVENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccc04';

/** A `people` row with every column. */
const PERSON_ROW = {
	id: PERSON_ID,
	company_id: COMPANY_ID,
	full_name: 'Jane Doe',
	date_of_birth: '1980-04-12',
	citizenships: ['Canada'],
	is_canadian_citizen_or_pr: true,
	canadian_resident: true,
	email: 'jane@example.com',
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
} as const;

/** The six person columns the people routes select. */
const PERSON_SUMMARY = {
	id: PERSON_ID,
	full_name: 'Jane Doe',
	email: 'jane@example.com',
	canadian_resident: true,
	is_canadian_citizen_or_pr: true,
	citizenships: ['Canada'],
} as const;

const DELETION_INFO = {
	deleted_at: '2026-03-01T17:00:00.000Z',
	auth_method: 'session',
	actor_id: ACTOR_ID,
	actor_role: 'user',
	company_role: 'owner',
} as const;

const DIRECTOR_ROW = {
	id: DIRECTOR_ID,
	company_id: COMPANY_ID,
	person_id: PERSON_ID,
	appointed_date: '2020-03-15',
	resigned_date: '2025-06-30',
	is_active: false,
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
	deletion_info: DELETION_INFO,
	person: PERSON_ROW,
} as const;

const OFFICER_ROW = {
	id: OFFICER_ID,
	company_id: COMPANY_ID,
	person_id: PERSON_ID,
	title: 'other',
	title_other: 'Chief Compliance Officer',
	appointed_date: '2021-01-01',
	resigned_date: '2025-12-31',
	is_active: false,
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
	person: PERSON_ROW,
} as const;

const ADDRESS_ROW = {
	id: ADDRESS_ID,
	company_id: COMPANY_ID,
	label: 'Head office',
	line1: '100 Granville St',
	line2: 'Suite 400',
	city: 'Vancouver',
	province: 'BC',
	postal_code: 'V6C 1S4',
	country: 'CA',
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
} as const;

const MEMBERSHIP_CLASS_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const MEMBER_ENTRY = {
	id: ENTRY_ID,
	company_id: COMPANY_ID,
	person_id: PERSON_ID,
	membership_class_id: MEMBERSHIP_CLASS_ID,
	membership_class: 'Regular',
	admission_date: '2024-05-01',
	cessation_date: '2025-05-01',
	cessation_reason: 'resigned',
	notes: 'Founding member',
	created_at: '2026-01-05T17:00:00.000Z',
} as const;

/** A `membership_classes` row with every column. */
const MEMBERSHIP_CLASS_ROW = {
	id: MEMBERSHIP_CLASS_ID,
	company_id: COMPANY_ID,
	name: 'Regular',
	description: 'Pays annual dues.',
	voting_rights: true,
	is_active: true,
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
} as const;

/** A holding row of `v_share_holdings_expanded` with the person and class embedded. */
const HOLDING_ROW = {
	id: LOT_ID,
	created_by_transaction_id: TRANSACTION_ID,
	company_id: COMPANY_ID,
	shareholder_id: SHAREHOLDER_ID,
	share_class_id: CLASS_ID,
	instrument_type: 'share',
	amount: 100,
	updated_at: '2026-02-01T17:00:00.000Z',
	transaction_date: '2024-01-15',
	certificate_number: 'C-001',
	original_issuance_id: TRANSACTION_ID,
	person: {
		id: PERSON_ID,
		full_name: 'Jane Doe',
		email: 'jane@example.com',
		canadian_resident: true,
		is_canadian_citizen_or_pr: true,
	},
	share_class: { id: CLASS_ID, name: 'Common', voting_rights: true, share_type: 'common' },
} as const;

export const PEOPLE_READ_SAMPLES = {
	// A mutable array: the contract test casts this sample to a list of records.
	directorList: [DIRECTOR_ROW] as Array<typeof DIRECTOR_ROW>,
	directorDeletedList: [
		{
			id: DIRECTOR_ID,
			appointed_date: '2020-03-15',
			resigned_date: '2025-06-30',
			is_active: false,
			retracted_at: '2026-03-01T17:00:00.000Z',
			deletion_info: DELETION_INFO,
			person: { id: PERSON_ID, full_name: 'Jane Doe', email: 'jane@example.com', canadian_resident: true },
		},
	],
	// The appointment, a resignation, a correction of its date, and the undo of the correction.
	directorEventList: [
		{
			id: APPOINTED_EVENT_ID,
			event_type: 'appointed',
			effective_on: '2020-03-15',
			recorded_at: '2026-01-05T17:00:00.000000Z',
			reason: null,
			corrects_event_id: null,
			retracts_event_id: null,
			live: true,
		},
		{
			id: RESIGNED_EVENT_ID,
			event_type: 'resigned',
			effective_on: '2025-06-30',
			recorded_at: '2026-02-01T17:00:00.000000Z',
			reason: null,
			corrects_event_id: null,
			retracts_event_id: null,
			live: true,
		},
		{
			id: CORRECTED_EVENT_ID,
			event_type: 'corrected',
			effective_on: '2025-07-31',
			recorded_at: '2026-02-02T17:00:00.000000Z',
			reason: 'The resignation letter is dated 31 July',
			corrects_event_id: RESIGNED_EVENT_ID,
			retracts_event_id: null,
			live: false,
		},
		{
			id: RETRACTED_EVENT_ID,
			event_type: 'retracted',
			effective_on: null,
			recorded_at: '2026-02-03T17:00:00.000000Z',
			reason: 'Entered in error',
			corrects_event_id: null,
			retracts_event_id: CORRECTED_EVENT_ID,
			live: true,
		},
	],
	officerList: [OFFICER_ROW],
	shareholderList: [
		{
			id: SHAREHOLDER_ID,
			created_at: '2026-01-05T17:00:00.000Z',
			person: {
				id: PERSON_ID,
				full_name: 'Jane Doe',
				email: 'jane@example.com',
				canadian_resident: true,
				is_canadian_citizen_or_pr: true,
			},
			total_shares: 100,
			equity_pct: 50,
			voting_shares: 100,
			voting_pct: 50,
			is_active: true,
		},
	],
	shareholderGet: {
		shareholder: {
			id: SHAREHOLDER_ID,
			created_at: '2026-01-05T17:00:00.000Z',
			person: {
				id: PERSON_ID,
				full_name: 'Jane Doe',
				email: 'jane@example.com',
				canadian_resident: true,
				is_canadian_citizen_or_pr: true,
			},
		},
		addresses: { mailing: ADDRESS_ROW, delivery: ADDRESS_ROW },
		current_holdings: [HOLDING_ROW],
		transactions: [
			{
				id: TRANSACTION_ID,
				user_action_id: LOT_ID,
				original_issuance_id: LOT_ID,
				transaction_type: 'issuance',
				instrument_type: 'share',
				amount: 100,
				transaction_date: '2024-01-15',
				certificate_number: 'C-001',
				share_class: { id: CLASS_ID, name: 'Common' },
				counterparty: { id: ACTOR_ID, full_name: 'John Roe' },
				direction: 'in',
			},
		],
	},
	memberList: [
		{
			...MEMBER_ENTRY,
			person: { id: PERSON_ID, full_name: 'Jane Doe', email: 'jane@example.com', canadian_resident: true },
		},
	],
	membershipClassList: [{ ...MEMBERSHIP_CLASS_ROW, member_count: 1 }],
	personList: [PERSON_SUMMARY],
	personGet: PERSON_SUMMARY,
	addressList: [ADDRESS_ROW],
} as const;

export const PEOPLE_WRITE_SAMPLES = {
	personUpdate: PERSON_SUMMARY,
	personAddressAssignments: [{ person_id: PERSON_ID, address_id: ADDRESS_ID, purpose: 'mailing' }],
	companyAddressAssignments: [{ company_id: COMPANY_ID, address_id: ADDRESS_ID, purpose: 'registered_office' }],
	addressCreate: ADDRESS_ROW,
	addressUpdate: ADDRESS_ROW,
	directorCreate: DIRECTOR_ROW,
	directorResign: DIRECTOR_ROW,
	directorCorrection: DIRECTOR_ROW,
	directorRetraction: DIRECTOR_ROW,
	directorRestore: { restored: true },
	officerCreate: OFFICER_ROW,
	officerResign: OFFICER_ROW,
	officerCorrection: OFFICER_ROW,
	shareholderCreate: {
		person: { id: PERSON_ID, full_name: 'Jane Doe', email: 'jane@example.com' },
		shareholder: { id: SHAREHOLDER_ID, person_id: PERSON_ID, created_at: '2026-01-05T17:00:00.000Z' },
	},
	memberCreate: MEMBER_ENTRY,
	memberUpdate: MEMBER_ENTRY,
	membershipClassCreate: MEMBERSHIP_CLASS_ROW,
	membershipClassUpdate: MEMBERSHIP_CLASS_ROW,
} as const;
