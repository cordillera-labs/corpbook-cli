/**
 * Response samples of the beneficial-ownership domain: one payload for each read contract and each write contract
 * of the domain. Each parses with its contract's `response` and returns itself, so a sample sets every key the schema
 * names and no key it does not. A nullable key is set to a value in the full sample.
 */
const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const ENTRY_ROW = {
	id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
	company_id: COMPANY_ID,
	person_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
	is_significant: true,
	date_became_significant: '2024-01-15',
	date_ceased_significant: '2026-06-30',
	significance_reason: 'shares_ten_percent_or_more',
	significance_details: { share_percentage: 25 },
	missing_info_description: 'Tax number not yet supplied.',
	capacity_to_manage_affairs: true,
	last_verified_date: '2026-02-01',
	address_for_service: '100 Main Street, Vancouver, BC',
	update_steps_taken: 'Wrote to the individual on 2026-01-10.',
	created_at: '2026-01-20T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
} as const;

const QUESTIONNAIRE = {
	id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
	expires_at: '2026-07-01T17:00:00.000Z',
} as const;

const PERSON = {
	id: ENTRY_ROW.person_id,
	full_name: 'Jordan Reyes',
	date_of_birth: '1980-05-17',
	citizenships: ['CA'],
	is_canadian_citizen_or_pr: true,
	canadian_resident: true,
} as const;

export const BENEFICIAL_OWNERSHIP_READ_SAMPLES = {
	transparencyRegisterGet: {
		entries: [{ ...ENTRY_ROW, person: PERSON }],
		intermediaries: [
			{
				id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
				company_id: COMPANY_ID,
				entity_name: 'Reyes Holdings Ltd.',
				entity_type: 'corporation',
				parent_entity_id: '12121212-1212-4212-8212-121212121212',
				controlled_by_person_id: ENTRY_ROW.person_id,
				ownership_percentage: 62.5,
				control_mechanism: 'shares',
				created_at: '2026-01-20T17:00:00.000Z',
				updated_at: '2026-02-01T17:00:00.000Z',
			},
		],
		questionnaires: [
			{
				id: QUESTIONNAIRE.id,
				display_status: 'pending',
				sent_at: '2026-06-01T17:00:00.000Z',
				sent_to_email: 'jordan.reyes@example.com',
				person: { id: ENTRY_ROW.person_id, full_name: PERSON.full_name },
			},
		],
		questionnaire_window: '2y',
		significance: {
			status: 'measured',
			measured_on: ['voting_rights'],
			not_measured: ['fair_market_value'],
			total_voting_shares: 1000,
			candidates: [{ person_id: ENTRY_ROW.person_id, person_name: PERSON.full_name, percentage: '62.5', share_classes: ['Class A Voting'] }],
		},
	},
} as const;

export const BENEFICIAL_OWNERSHIP_WRITE_SAMPLES = {
	transparencyEntryCreate: { ...ENTRY_ROW, person: PERSON },
	transparencyEntryUpdate: ENTRY_ROW,
	transparencyQuestionnaireSend: QUESTIONNAIRE,
	transparencyQuestionnaireResend: QUESTIONNAIRE,
} as const;
