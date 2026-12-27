/**
 * The data-room package bodies a client sends: a package create, and the three
 * attachments (a document, an export offering, a record scope).
 *
 * Derived from `app/src/lib/schemas/data-room.ts` (2026-10-02). None of the four
 * is strict: the routes have always dropped an unknown key. The package
 * update, the grant mint and the grant update stay in the app: no client sends
 * them, and the grant mint is session-only.
 */
import { z } from 'zod';
import { uuid } from './field-formats.js';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

/**
 * The live record scopes a package may grant. `transparency_register` is absent
 * on purpose: the database check denies it, so no beneficial-ownership data is
 * ever attached.
 */
export const DATA_ROOM_RECORD_SCOPES = [
	'company_profile',
	'directors',
	'officers',
	'shareholders',
	'share_classes',
	'cap_table',
] as const;

/** The exports a package may offer. */
export const DATA_ROOM_EXPORT_TYPES = [
	'corporate_records_packet',
	'cap_table_pdf',
	/** Meeting-scoped: it carries a `meeting_id`. */
	'notice_compliance_summary',
] as const;

/** The one export type that names a meeting. */
export const MEETING_SCOPED_EXPORT_TYPE = 'notice_compliance_summary';

export const EXPORT_MEETING_PAIR_MESSAGE =
	'meeting_id is required for notice_compliance_summary and not allowed otherwise';

/** `POST /api/companies/[id]/data-room/packages`. The route checks `preset_key` against its registry. */
export const dataRoomPackageCreateFields = z.object({
	name: z.string().trim().min(1, 'Name is required').max(200),
	purpose: z.string().trim().max(500).optional(),
	description: z.string().trim().max(2000).optional(),
	preset_key: z.string().trim().max(100).optional(),
});

export const dataRoomPackageCreateBody = dataRoomPackageCreateFields;

/**
 * `POST /api/companies/[id]/data-room/packages/[packageId]/documents`. The route
 * checks `slot_key` against the package's preset, and `pinned_file_id` against
 * the document.
 */
export const dataRoomDocumentAddFields = z.object({
	document_id: uuid,
	slot_key: z.string().trim().min(1).max(100).optional(),
	sort_order: z.number().int().min(0).optional(),
	pinned_file_id: uuid.optional(),
});

export const dataRoomDocumentAddBody = dataRoomDocumentAddFields;

/** `POST /api/companies/[id]/data-room/packages/[packageId]/exports`. */
export const dataRoomExportAddFields = z.object({
	export_type: z.enum(DATA_ROOM_EXPORT_TYPES),
	meeting_id: uuid.optional(),
	sort_order: z.number().int().min(0).optional(),
});

/** Denies a meeting-scoped export without a meeting, and any other export with one. The issue sits at the root. */
export function checkExportMeetingPaired(
	offering: { export_type: string; meeting_id?: string },
	context: IssueSink,
): void {
	if ((offering.export_type === MEETING_SCOPED_EXPORT_TYPE) === (offering.meeting_id !== undefined)) return;
	context.addIssue({ code: 'custom', message: EXPORT_MEETING_PAIR_MESSAGE });
}

export const dataRoomExportAddBody = dataRoomExportAddFields.superRefine(checkExportMeetingPaired);

/** `POST /api/companies/[id]/data-room/packages/[packageId]/record-views`. */
export const dataRoomRecordViewAddFields = z.object({
	record_scope: z.enum(DATA_ROOM_RECORD_SCOPES),
	sort_order: z.number().int().min(0).optional(),
});

export const dataRoomRecordViewAddBody = dataRoomRecordViewAddFields;

/** The `data_room_packages` row: the list, the get and the create answer it. */
export const dataRoomPackageRow = z.object({
	id: z.string(),
	company_id: z.string(),
	name: z.string(),
	purpose: z.string().nullable(),
	status: z.string(),
	description: z.string().nullable(),
	downloads_enabled: z.boolean(),
	nda_mode: z.string(),
	nda_version: z.number().nullable(),
	preset_key: z.string().nullable(),
	created_by: z.string().nullable(),
	updated_by: z.string().nullable(),
	created_at: z.string(),
	updated_at: z.string(),
});

/** `GET /api/companies/[id]/data-room/packages`. */
export const dataRoomPackageListResponse = z.array(dataRoomPackageRow);

/** `POST /api/companies/[id]/data-room/packages`. */
export const dataRoomPackageCreateResponse = dataRoomPackageRow;

/** A document attached to a package, as the package get lists it. */
export const dataRoomPackageDocumentSummary = z.object({
	id: z.string(),
	package_id: z.string(),
	document_id: z.string(),
	inclusion_source: z.string(),
	slot_key: z.string().nullable(),
	sort_order: z.number(),
	pinned_file_id: z.string().nullable(),
	created_at: z.string(),
});

/** An export a package offers, as the package get lists it and the export add answers it. */
export const dataRoomPackageExportRow = z.object({
	id: z.string(),
	package_id: z.string(),
	export_type: z.string(),
	delivery_mode: z.string(),
	sort_order: z.number(),
	snapshot_file_id: z.string().nullable(),
	meeting_id: z.string().nullable(),
	created_at: z.string(),
});

/** A record scope a package grants, as the package get lists it and the record view add answers it. */
export const dataRoomPackageRecordViewRow = z.object({
	id: z.string(),
	package_id: z.string(),
	record_scope: z.string(),
	sort_order: z.number(),
	created_at: z.string(),
});

/** `GET /api/companies/[id]/data-room/packages/[packageId]`: the package with its three attachment lists. */
export const dataRoomPackageGetResponse = dataRoomPackageRow.extend({
	documents: z.array(dataRoomPackageDocumentSummary),
	exports: z.array(dataRoomPackageExportRow),
	record_views: z.array(dataRoomPackageRecordViewRow),
});

/** `POST /api/companies/[id]/data-room/packages/[packageId]/documents`. The row carries `company_id`, which the package get list leaves out. */
export const dataRoomDocumentAddResponse = dataRoomPackageDocumentSummary.extend({
	company_id: z.string(),
});

/** `POST /api/companies/[id]/data-room/packages/[packageId]/exports`. */
export const dataRoomExportAddResponse = dataRoomPackageExportRow;

/** `POST /api/companies/[id]/data-room/packages/[packageId]/record-views`. */
export const dataRoomRecordViewAddResponse = dataRoomPackageRecordViewRow;
