/**
 * Response samples of the data-room domain: one payload for each read contract and each write contract
 * of the domain. Each parses with its contract's `response` and returns itself, so a sample sets every key the schema
 * names and no key it does not. A nullable key is set to a value in the full sample.
 */
const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const PACKAGE_ID = '77777777-7777-4777-8777-777777777777';

const PACKAGE_ROW = {
	id: PACKAGE_ID,
	company_id: COMPANY_ID,
	name: 'Lender due diligence',
	purpose: 'Term loan with the credit union',
	status: 'draft',
	description: 'Records the lender asked for.',
	downloads_enabled: false,
	nda_mode: 'none',
	nda_version: 1,
	preset_key: 'lender_diligence',
	created_by: USER_ID,
	updated_by: USER_ID,
	created_at: '2026-05-01T17:00:00.000Z',
	updated_at: '2026-05-02T17:00:00.000Z',
} as const;

const PACKAGE_DOCUMENT = {
	id: '88888888-8888-4888-8888-888888888888',
	package_id: PACKAGE_ID,
	document_id: '33333333-3333-4333-8333-333333333333',
	inclusion_source: 'manual',
	slot_key: 'articles',
	sort_order: 0,
	pinned_file_id: '44444444-4444-4444-8444-444444444444',
	created_at: '2026-05-01T17:10:00.000Z',
} as const;

const PACKAGE_EXPORT = {
	id: '99999999-9999-4999-8999-999999999999',
	package_id: PACKAGE_ID,
	export_type: 'notice_compliance_summary',
	delivery_mode: 'live',
	sort_order: 1,
	snapshot_file_id: '44444444-4444-4444-8444-444444444444',
	meeting_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
	created_at: '2026-05-01T17:20:00.000Z',
} as const;

const PACKAGE_RECORD_VIEW = {
	id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
	package_id: PACKAGE_ID,
	record_scope: 'directors',
	sort_order: 2,
	created_at: '2026-05-01T17:30:00.000Z',
} as const;

export const DATA_ROOM_READ_SAMPLES = {
	dataRoomPackageList: [PACKAGE_ROW],
	dataRoomPackageGet: {
		...PACKAGE_ROW,
		documents: [PACKAGE_DOCUMENT],
		exports: [PACKAGE_EXPORT],
		record_views: [PACKAGE_RECORD_VIEW],
	},
} as const;

export const DATA_ROOM_WRITE_SAMPLES = {
	dataRoomPackageCreate: PACKAGE_ROW,
	dataRoomDocumentAdd: { ...PACKAGE_DOCUMENT, company_id: COMPANY_ID },
	dataRoomExportAdd: PACKAGE_EXPORT,
	dataRoomRecordViewAdd: PACKAGE_RECORD_VIEW,
} as const;
