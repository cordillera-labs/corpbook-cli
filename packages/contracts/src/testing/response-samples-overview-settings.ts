/**
 * Response samples of the overview and settings domain: the governing statutes, the setup row,
 * the pending changes, the access list and the company settings. Each parses with its contract's
 * `response` and returns itself.
 */

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';

export const OVERVIEW_SETTINGS_READ_SAMPLES = {
	governingStatutesList: [
		{
			id: '55555555-5555-4555-8555-555555555555',
			statute_code: 'BCBCA',
			role: 'primary',
			effective_date: '2020-03-15',
			notes: 'Incorporated under the BCBCA.',
			created_at: '2026-01-05T17:00:00.000Z',
			status: 'active',
			governing_statutes: {
				label: 'Business Corporations Act (British Columbia)',
				short_label: 'BCBCA',
				country: 'CA',
				subdivision: 'BC',
				in_force_date: '2004-03-29',
				has_share_capital: true,
				stakeholder_kind: 'shareholder',
				document_vocabulary: { director_term: 'director' },
				compliance_flags: { requires_transparency_register: true },
			},
		},
	],
	companySetupGet: {
		company_id: COMPANY_ID,
		wizard_skipped: false,
		created_at: '2026-01-05T17:00:00.000Z',
		updated_at: '2026-01-06T17:00:00.000Z',
		setup_completed_at: '2026-01-06T17:00:00.000Z',
	},
	pendingChangeList: [
		{
			id: '99999999-9999-4999-8999-999999999991',
			company_id: COMPANY_ID,
			proposer_user_id: '22222222-2222-4222-8222-222222222222',
			proposer_auth_method: 'api_key',
			resource_type: 'agm_history',
			operation: 'create',
			target_resource_id: '99999999-9999-4999-8999-999999999992',
			payload: { agm_date: '2026-03-31', notes: 'Held by written resolution.' },
			idempotency_key: 'agm-2026-03-31',
			status: 'applied',
			reviewer_user_id: '33333333-3333-4333-8333-333333333333',
			decided_at: '2026-04-02T17:00:00.000Z',
			applied_resource_id: '99999999-9999-4999-8999-999999999993',
			failure_reason: 'None.',
			created_at: '2026-04-01T17:00:00.000Z',
			expires_at: '2026-04-15T17:00:00.000Z',
			summary: 'Record the 2026-03-31 AGM',
		},
	],
	companyAccessList: [
		{
			user_id: '22222222-2222-4222-8222-222222222222',
			role: 'owner',
			created_at: '2026-01-05T17:00:00.000Z',
			email: 'owner@example.com',
			is_owner: true,
		},
	],
} as const;

export const OVERVIEW_SETTINGS_WRITE_SAMPLES = {
	companySettingsUpdate: { entity_term: 'Society' },
	companySetupUpdate: {
		company_id: COMPANY_ID,
		wizard_skipped: true,
		created_at: '2026-01-05T17:00:00.000Z',
		updated_at: '2026-01-06T17:00:00.000Z',
		setup_completed_at: null,
	},
} as const;
