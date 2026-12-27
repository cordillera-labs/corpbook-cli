/**
 * Response samples of the compliance domain: one payload for each read contract and each write contract
 * of the domain. Each parses with its contract's `response` and returns itself, so a sample sets every key the schema
 * names and no key it does not. A nullable key is set to a value in the full sample.
 */
const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CONTACT_ROW = {
	id: 'f0f0f0f0-f0f0-40f0-80f0-f0f0f0f0f0f0',
	company_id: COMPANY_ID,
	full_name: 'Morgan Lee',
	email: 'morgan@example.com',
	title: 'Corporate secretary',
	is_active: true,
	receives_core: true,
	receives_proactive: true,
	receives_marketing: false,
	receives_account: false,
	created_at: '2026-02-01T17:00:00.000Z',
	updated_at: '2026-02-02T17:00:00.000Z',
} as const;

const AGM_ROW = {
	id: 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1',
	company_id: COMPANY_ID,
	agm_date: '2026-03-31',
	source: 'manual',
	document_id: '33333333-3333-4333-8333-333333333333',
	notes: 'Held by written resolution.',
	completion_id: 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2',
	is_active: true,
	deactivated_at: '2026-04-10T17:00:00.000Z',
	deactivated_by: USER_ID,
	created_by: USER_ID,
	created_at: '2026-04-01T17:00:00.000Z',
	updated_at: '2026-04-10T17:00:00.000Z',
} as const;

const COMPLETION_ROW = {
	id: 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2',
	company_id: COMPANY_ID,
	reminder_type_code: 'agm_deadline',
	cycle_key: 'agm_deadline_fye2025',
	task_date: '2026-03-31',
	completed_at: '2026-04-01T17:00:00.000Z',
	completed_by: USER_ID,
	notes: 'Resolution signed.',
	created_at: '2026-04-01T17:00:00.000Z',
} as const;

const SNOOZE_ROW = {
	id: 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3',
	company_id: COMPANY_ID,
	reminder_type_code: 'annual_report',
	cycle_key: 'annual_report_fye2025',
	snoozed_until: '2026-12-01T17:00:00.000Z',
	snoozed_by: USER_ID,
	created_at: '2026-10-01T17:00:00.000Z',
} as const;

const LOG_ROW = {
	id: 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4',
	company_id: COMPANY_ID,
	reminder_type_code: 'annual_report',
	cycle_key: 'annual_report_fye2025',
	days_offset: -30,
	to_address: 'morgan@example.com',
	outbox_id: 'e5e5e5e5-e5e5-45e5-85e5-e5e5e5e5e5e5',
	dismissed_at: '2026-10-02T17:00:00.000Z',
	dismissed_by: USER_ID,
	created_at: '2026-09-30T17:00:00.000Z',
} as const;

const PREFERENCES_ROW = {
	company_id: COMPANY_ID,
	opt_out_marketing: true,
	opt_out_proactive: false,
	opt_out_core: false,
	opt_out_account: false,
	updated_by: USER_ID,
	created_at: '2026-02-01T17:00:00.000Z',
	updated_at: '2026-02-03T17:00:00.000Z',
} as const;

export const COMPLIANCE_READ_SAMPLES = {
	complianceContactList: [CONTACT_ROW],
	agmHistoryList: [AGM_ROW],
	reminderList: {
		completions: [COMPLETION_ROW],
		active_snoozes: [SNOOZE_ROW],
		recent_log: [LOG_ROW],
		preferences: PREFERENCES_ROW,
	},
	reminderPreferencesGet: PREFERENCES_ROW,
} as const;

export const COMPLIANCE_WRITE_SAMPLES = {
	complianceContactCreate: CONTACT_ROW,
	complianceContactUpdate: { ...CONTACT_ROW, title: 'Director' },
	agmHistoryCreate: AGM_ROW,
	agmHistoryUpdate: { ...AGM_ROW, notes: 'Date corrected.' },
	reminderComplete: COMPLETION_ROW,
	reminderCompletionUpdate: { ...COMPLETION_ROW, notes: 'Date corrected.' },
	reminderSnooze: SNOOZE_ROW,
	reminderPreferencesUpdate: PREFERENCES_ROW,
	reminderDismiss: LOG_ROW,
} as const;
