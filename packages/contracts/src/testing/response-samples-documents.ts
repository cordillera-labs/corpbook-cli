/**
 * Response samples of the documents domain: one payload for each read contract and each write contract
 * of the domain. Each parses with its contract's `response` and returns itself, so a sample sets every key the schema
 * names and no key it does not. A nullable key is set to a value in the full sample.
 */
const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const DOCUMENT_ID = '33333333-3333-4333-8333-333333333333';
const FILE_ID = '44444444-4444-4444-8444-444444444444';
const TAG_ID = '55555555-5555-4555-8555-555555555555';

const DOCUMENT_LIST_ROW = {
	id: DOCUMENT_ID,
	company_id: COMPANY_ID,
	doc_type: 'resolution_directors',
	title: 'Annual resolution of the directors',
	status: 'draft',
	origin: 'authored',
	event_date: '2026-03-31',
	metadata: { source: 'cli' },
	created_at: '2026-04-01T17:00:00.000Z',
	updated_at: '2026-04-02T17:00:00.000Z',
	created_by: USER_ID,
} as const;

const DOCUMENT_ROW = {
	...DOCUMENT_LIST_ROW,
	current_markdown: '# Resolution\n\nBe it resolved.',
} as const;

const VERSION_ROW = {
	id: '66666666-6666-4666-8666-666666666666',
	document_id: DOCUMENT_ID,
	version_number: 2,
	content_hash: 'b1946ac92492d2347c6235b4d2611184',
	byte_size_compressed: 120,
	byte_size_uncompressed: 310,
	author_id: USER_ID,
	created_at: '2026-04-02T17:00:00.000Z',
	change_summary: 'Corrected the signing date.',
} as const;

const FILE_ROW = {
	id: FILE_ID,
	document_id: DOCUMENT_ID,
	version_id: VERSION_ROW.id,
	file_role: 'upload',
	file_format: 'pdf',
	file_name: 'resolution.pdf',
	storage_path: `${COMPANY_ID}/${DOCUMENT_ID}/${FILE_ID}.pdf`,
	file_size: 48213,
	content_hash: 'c0ffee0123456789abcdef0123456789',
	quarantine_path: `${COMPANY_ID}/${FILE_ID}.pdf`,
	sanitize_status: 'clean',
	sanitized_at: '2026-04-01T17:00:05.000Z',
	sanitize_notes: 'No active content found.',
	uploaded_by: USER_ID,
	created_at: '2026-04-01T17:00:01.000Z',
} as const;

/** The file row an upload answers: the row as inserted, before the route sanitises it. */
const PENDING_FILE_ROW = {
	...FILE_ROW,
	version_id: null,
	storage_path: null,
	sanitize_status: 'pending',
	sanitized_at: null,
	sanitize_notes: null,
} as const;

const TAG_ROW = {
	id: TAG_ID,
	company_id: COMPANY_ID,
	name: 'Annual filings',
	path: 'annual_filings',
	created_by: USER_ID,
	created_at: '2026-03-01T17:00:00.000Z',
} as const;

export const DOCUMENTS_READ_SAMPLES = {
	documentList: [DOCUMENT_LIST_ROW],
	documentGet: { ...DOCUMENT_ROW, tags: [{ id: TAG_ID, name: 'Annual filings', path: 'annual_filings' }] },
	documentVersionList: [VERSION_ROW],
	documentVersionGet: {
		markdown: '# Resolution\n\nBe it resolved.',
		version_number: 2,
		content_hash: VERSION_ROW.content_hash,
		created_at: '2026-04-02T17:00:00.000Z',
		change_summary: 'Corrected the signing date.',
	},
	documentFileList: [FILE_ROW],
	documentFileGet: FILE_ROW,
	tagList: [TAG_ROW],
} as const;

export const DOCUMENTS_WRITE_SAMPLES = {
	documentCreate: DOCUMENT_ROW,
	documentUpdate: { document: DOCUMENT_ROW, version: VERSION_ROW },
	documentTagAssign: { document_id: DOCUMENT_ID, tag_id: TAG_ID },
	tagCreate: TAG_ROW,
	tagUpdate: { ...TAG_ROW, name: 'Filings', path: 'filings' },
	documentUpload: {
		document: { ...DOCUMENT_ROW, origin: 'uploaded', current_markdown: null, metadata: { original_filename: 'resolution.pdf' } },
		file: PENDING_FILE_ROW,
	},
	documentFileAttach: { ...PENDING_FILE_ROW, file_role: 'attachment' },
} as const;
