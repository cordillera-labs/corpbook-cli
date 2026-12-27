/**
 * The document bodies: an authored create, a patch, and a tag assignment.
 *
 * Derived from `app/src/lib/schemas/documents.ts` (2026-10-02). The create
 * route defaults `status` to `draft` in its handler, so `status` is optional
 * here and the contract applies no default. A file upload to the same route
 * is not a JSON body: it sends the file bytes and reads `title`, `doc_type`,
 * `event_date` and `status` from the query string, so no contract states it.
 */
import { z } from 'zod';
import { isoDate, trimmedText, uuid } from './field-formats.js';
import { jsonValue } from './response-fields.js';
import { DOC_TYPES } from './vocabularies/document-types.js';

export const DOCUMENT_STATUSES = ['draft', 'approved', 'final', 'signed', 'superseded', 'archived'] as const;

/**
 * The resolution document types, as the GUI's Resolutions page reads them
 * (`RESOLUTION_DOC_TYPES` in `app/src/lib/schemas/resolutions.ts`). A list of
 * resolutions is a read of the documents route with these as a repeated
 * `doc_type`. The vocabulary in `./vocabularies/document-types` is the whole
 * set and keeps no purpose-built subset, so the subset lives here, with the
 * route it filters.
 */
export const RESOLUTION_DOCUMENT_TYPES = [
	'resolution_directors',
	'resolution_shareholders',
	'resolution_members',
] as const satisfies readonly (typeof DOC_TYPES)[number][];

export const DOCUMENT_TITLE_MAX_LENGTH = 500;

export const DOCUMENT_CHANGE_SUMMARY_MAX_LENGTH = 1000;

/** The fields a create and a patch both hold in the same form. */
const documentTitleField = z.string().min(1).max(DOCUMENT_TITLE_MAX_LENGTH);
const documentTypeField = z.enum(DOC_TYPES);
const documentStatusField = z.enum(DOCUMENT_STATUSES).optional();
const documentMarkdownField = z.string().optional();
const documentMetadataField = z.record(z.string(), z.unknown()).optional();
const documentChangeSummaryField = z.string().max(DOCUMENT_CHANGE_SUMMARY_MAX_LENGTH).optional();

/**
 * `POST /api/companies/[id]/documents` with a JSON body: a Markdown-authored
 * document. `origin` may name `authored`, the only origin this route records.
 */
export const documentCreateFields = z
	.object({
		title: documentTitleField,
		doc_type: documentTypeField,
		origin: z.literal('authored').optional(),
		status: documentStatusField,
		current_markdown: documentMarkdownField,
		event_date: isoDate.optional(),
		metadata: documentMetadataField,
		change_summary: documentChangeSummaryField,
	})
	.strict();

/** The document create states no cross-field rule, so the body is the fields object. */
export const documentCreateBody = documentCreateFields;

/**
 * `PATCH /api/companies/[id]/documents/[documentId]`. Every field is optional,
 * and the route accepts a patch that names none. `event_date` takes `null` to
 * clear the date. The patch is written as given, so it applies no default.
 */
export const documentPatchFields = z
	.object({
		title: documentTitleField.optional(),
		doc_type: documentTypeField.optional(),
		status: documentStatusField,
		current_markdown: documentMarkdownField,
		event_date: isoDate.nullable().optional(),
		metadata: documentMetadataField,
		change_summary: documentChangeSummaryField,
	})
	.strict();

export const documentPatchBody = documentPatchFields;

/** `POST /api/companies/[id]/documents/[documentId]/tags`: attach an existing tag. */
export const documentTagAssignFields = z.object({ tag_id: uuid }).strict();

export const documentTagAssignBody = documentTagAssignFields;

/**
 * The query of `POST /api/companies/[id]/documents` with file bytes: `title` and `doc_type` are
 * required, and `event_date` is optional. The route checks only that `doc_type` and `title` are
 * present, and the insert faults on the rest, so the contract states what the `documents` table
 * checks: `doc_type` is a member of `DOC_TYPES` (`documents_doc_type_check`), `title` holds 1 to
 * 500 characters after the trim the route applies (`documents_title_check`), and `event_date` is a
 * calendar date (a `date` column). An optional `status` is a member of `DOCUMENT_STATUSES`, the set
 * the route parses it against; the route denies another value with `INVALID_STATUS`, and stores
 * `draft` when the value is absent.
 */
export const documentUploadQuery = z.strictObject({
	title: trimmedText(DOCUMENT_TITLE_MAX_LENGTH),
	doc_type: documentTypeField,
	event_date: isoDate.optional(),
	status: documentStatusField,
});

/** The roles the file attach route records. A value outside the set reads `attachment`. */
export const DOCUMENT_FILE_ROLES = ['upload', 'signed_copy', 'attachment'] as const;

/** The query of `POST /api/companies/[id]/documents/[docId]/files`. */
export const documentFileAttachQuery = z.strictObject({
	file_role: z.enum(DOCUMENT_FILE_ROLES).optional(),
});

/**
 * The query of `GET /api/companies/[id]/documents`. `doc_type` and `status` repeat to name several values. The route
 * leaves archived documents out unless `include_archived` is true or `status` names `archived`.
 */
export const documentListQuery = z.strictObject({
	q: z.string().optional(),
	tag: z.string().optional(),
	doc_type: z.array(z.enum(DOC_TYPES)).optional(),
	status: z.array(z.enum(DOCUMENT_STATUSES)).optional(),
	include_archived: z.boolean().optional(),
	page: z.number().optional(),
	per_page: z.number().optional(),
});

/** The query of `GET /api/companies/[id]/documents/[docId]/files/[fileId]/download`. */
export const documentFileDownloadQuery = z.strictObject({
	inline: z.boolean().optional(),
});

/**
 * The list row of `GET /api/companies/[id]/documents`. The list leaves out `current_markdown`
 * and `search_vector`.
 */
export const documentListRow = z.object({
	id: z.string(),
	company_id: z.string(),
	doc_type: z.string(),
	title: z.string(),
	status: z.string(),
	origin: z.string(),
	event_date: z.string().nullable(),
	metadata: jsonValue,
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
	created_by: z.string().nullable(),
});

/** `GET /api/companies/[id]/documents`. */
export const documentListResponse = z.array(documentListRow);

/**
 * The `documents` row with its text: the get, the authored create, and both rows of the patch answer it.
 *
 * The routes answer `search_vector` as null for one release, because an older CLI requires the key. The contract names
 * no such key, so this CLI drops it. The column itself is the search index of the text, and no client reads it.
 */
export const documentRow = documentListRow.extend({
	current_markdown: z.string().nullable(),
});

/** A tag as the document get embeds it. */
export const documentTagSummary = z.object({
	id: z.string(),
	name: z.string(),
	path: z.string(),
});

/** `GET /api/companies/[id]/documents/[docId]`: the row with its tags. */
export const documentGetResponse = documentRow.extend({
	tags: z.array(documentTagSummary),
});

/** `POST /api/companies/[id]/documents` with a JSON body. The row is read before `current_markdown` is written, so that key reads null. */
export const documentCreateResponse = documentRow;

/** A version without its content bytes: the version list and the version the patch inserts. */
export const documentVersionRow = z.object({
	id: z.string(),
	document_id: z.string(),
	version_number: z.number(),
	content_hash: z.string(),
	byte_size_compressed: z.number(),
	byte_size_uncompressed: z.number(),
	author_id: z.string().nullable(),
	created_at: z.string().nullable(),
	change_summary: z.string().nullable(),
});

/** `GET /api/companies/[id]/documents/[docId]/versions`. */
export const documentVersionListResponse = z.array(documentVersionRow);

/** `GET /api/companies/[id]/documents/[docId]/versions/[versionId]`: the decompressed Markdown of one version. */
export const documentVersionGetResponse = z.object({
	markdown: z.string(),
	version_number: z.number(),
	content_hash: z.string(),
	created_at: z.string().nullable(),
	change_summary: z.string().nullable(),
});

/**
 * `PATCH /api/companies/[id]/documents/[docId]`. `version` is null unless the patch changed the
 * Markdown to content that differs from the latest version.
 */
export const documentUpdateResponse = z.object({
	document: documentRow,
	version: documentVersionRow.nullable(),
});

/**
 * The `document_files` row. The list, the file attach and the upload answer it. An upload answers
 * the row as inserted, before sanitising: `sanitize_status` is `pending`, `quarantine_path` is set
 * and `storage_path` is null, even for a file the route then cleans.
 */
export const documentFileRow = z.object({
	id: z.string(),
	document_id: z.string(),
	version_id: z.string().nullable(),
	file_role: z.string(),
	file_format: z.string(),
	file_name: z.string(),
	storage_path: z.string().nullable(),
	file_size: z.number(),
	content_hash: z.string(),
	quarantine_path: z.string().nullable(),
	sanitize_status: z.string(),
	sanitized_at: z.string().nullable(),
	sanitize_notes: z.string().nullable(),
	uploaded_by: z.string().nullable(),
	created_at: z.string().nullable(),
});

/** `GET /api/companies/[id]/documents/[docId]/files`. */
export const documentFileListResponse = z.array(documentFileRow);

/** `GET /api/companies/[id]/documents/[docId]/files/[fileId]`. */
export const documentFileGetResponse = documentFileRow;

/** `POST /api/companies/[id]/documents/[docId]/files`. */
export const documentFileAttachResponse = documentFileRow;

/** `POST /api/companies/[id]/documents` with file bytes: the new document and its file row. */
export const documentUploadResponse = z.object({
	document: documentRow,
	file: documentFileRow,
});

/**
 * `POST /api/companies/[id]/documents/[docId]/tags`. A tag that is already assigned answers the
 * same two keys.
 */
export const documentTagAssignResponse = z.object({
	document_id: z.string(),
	tag_id: z.string(),
});
