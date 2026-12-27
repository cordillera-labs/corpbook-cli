/**
 * The record approval link body: a register record linked to the document that
 * approves it.
 *
 * Derived from `app/src/lib/schemas/record-approvals.ts` (2026-10-02). The
 * route also takes a DELETE with a body of the same shape; no client sends it,
 * so the app keeps that schema.
 */
import { z } from 'zod';
import { uuid } from './field-formats.js';

/** The register records that can carry a board-approval requirement. */
export const APPROVABLE_RESOURCE_TYPES = ['director', 'officer', 'share_transaction', 'transparency_entry'] as const;

/** `POST /api/companies/[id]/record-approvals`. */
export const recordApprovalLinkFields = z
	.object({
		resource_type: z.enum(APPROVABLE_RESOURCE_TYPES),
		resource_id: uuid,
		document_id: uuid,
	})
	.strict();

export const recordApprovalLinkBody = recordApprovalLinkFields;

/**
 * `POST /api/companies/[id]/record-approvals`: the `record_approvals` link it created.
 *
 * `governing_body` names the body whose instrument approves the act: `directors` for a directors' resolution, and
 * `incorporators` for the incorporating document that names a company's first directors. `incorporators`
 * appears on a `director` link only. The server decides the value from the document type, the company's statute and the
 * director's appointment date; the request names the record and the document alone.
 */
export const recordApprovalLinkResponse = z.object({
	id: z.string(),
	company_id: z.string(),
	resource_type: z.string(),
	resource_id: z.string(),
	document_id: z.string(),
	governing_body: z.string(),
	created_by: z.string().nullable(),
	created_at: z.string(),
});
