/**
 * Response samples of the root and overview domain: the companies, the profile, the statute
 * defaults and the address requirements. Each parses with its contract's `response` and returns
 * itself, so a sample sets every
 * key the schema names and no key it does not.
 */

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const OWNER_ID = '22222222-2222-4222-8222-222222222222';

/** A `companies` row with every nullable column set. */
const COMPANY_ROW = {
	id: COMPANY_ID,
	account_principal_id: OWNER_ID,
	name: 'Maple Leaf Ventures Inc.',
	corporation_number: 'BC1234567',
	incorporation_date: '2020-03-15',
	fiscal_year_end_month: 12,
	business_number: '123456789BC0001',
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
	incorporation_country: 'CA',
	incorporation_subdivision: 'BC',
	corporation_type: 'private',
	entity_term: 'Corporation',
	nuans_reference: 'NUANS-2020-001',
	is_active: true,
	archived_at: null,
} as const;

const GOVERNING_STATUTE = {
	statute_code: 'BCBCA',
	role: 'primary',
	effective_date: '2020-03-15',
	governing_statutes: {
		code: 'BCBCA',
		label: 'Business Corporations Act (British Columbia)',
		short_label: 'BCBCA',
		jurisdiction_code: 'BCBCA',
		document_vocabulary: { director_term: 'director' },
	},
} as const;

/** A `feedback_reports` row as the list answers it: no user agent, submitter or key. Every nullable column is set. */
const FEEDBACK_REPORT = {
	id: '55555555-5555-4555-8555-555555555555',
	kind: 'bug',
	severity: 'major',
	title: 'Save fails',
	body: 'Pressing save does nothing.',
	page_path: '/company/abc/people',
	company_id: COMPANY_ID,
	app_version: '1760702400000',
	auth_method: 'session',
	actor_role: 'user',
	created_at: '2026-10-17T12:00:00.123456Z',
	status: 'in_progress',
	status_changed_at: '2026-10-18T09:30:00.000000Z',
	status_message: 'We can reproduce it and are working on a fix.',
	comment_count: 2,
	answer_requested: true,
} as const;

/** The comments of that report as its reporter reads them: an update of theirs, then a question from staff. */
const FEEDBACK_COMMENTS = [
	{
		id: '56565656-5656-4656-8656-565656565656',
		report_id: FEEDBACK_REPORT.id,
		kind: 'reporter_comment',
		body: 'It also fails on the officers page.',
		created_at: '2026-10-18T10:00:00.000000Z',
	},
	{
		id: '57575757-5757-4757-8757-575757575757',
		report_id: FEEDBACK_REPORT.id,
		kind: 'staff_question',
		body: 'Which browser do you use?',
		created_at: '2026-10-18T11:00:00.000000Z',
	},
] as const;

export const ROOT_READ_SAMPLES = {
	companyList: [COMPANY_ROW],
	feedbackList: [FEEDBACK_REPORT],
	feedbackCommentList: FEEDBACK_COMMENTS,
	profileGet: { display_name: 'Jane Doe', profile_icon: 'owl' },
	statuteDefaultsGet: {
		corporation_types: [
			{ value: 'private', label: 'Private company', available: true },
			{ value: 'non_profit', label: 'Non-profit society', available: false },
		],
		derived_statutes: [
			{ statute_code: 'BCBCA', role: 'primary', label: 'Business Corporations Act (British Columbia)', short_label: 'BCBCA', continued_company_date: null },
		],
	},
	jurisdictionAddressRequirementsGet: { company: ['registered_office', 'records_office'], person: ['mailing'] },
	companyGet: { ...COMPANY_ROW, governing_statutes: [GOVERNING_STATUTE] },
} as const;

export const ROOT_WRITE_SAMPLES = {
	companyCreate: { id: COMPANY_ID },
	feedbackCreate: { id: FEEDBACK_REPORT.id, kind: FEEDBACK_REPORT.kind, created_at: FEEDBACK_REPORT.created_at },
	feedbackCommentCreate: FEEDBACK_COMMENTS[0],
	companyUpdate: COMPANY_ROW,
} as const;
