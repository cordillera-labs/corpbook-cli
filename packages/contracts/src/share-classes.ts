/**
 * The share class bodies: a create, and a patch.
 *
 * Derived from `app/src/lib/schemas/share-classes.ts` (2026-10-02). The route
 * defaults `share_type` to `common` and `voting_rights` to `true` in its
 * handler, so both are optional here and the contract applies no default. Neither
 * body is strict: the routes have always dropped an unknown key.
 */
import { z } from 'zod';
import { uuid } from './field-formats.js';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

export const SHARE_TYPES = ['common', 'preferred', 'other'] as const;

export const SHARE_CLASS_NAME_MAX_LENGTH = 100;

export const CONVERSION_PAIR_MESSAGE = 'converts_to_class_id and conversion_ratio must both be set or both be null';

const shareClassNameField = z.string().min(1).max(SHARE_CLASS_NAME_MAX_LENGTH);

/** The fields a create and a patch both leave optional. */
const shareClassOptionalFields = {
	share_type: z.enum(SHARE_TYPES).optional(),
	voting_rights: z.boolean().optional(),
	par_value: z.number().positive().nullable().optional(),
	authorized_shares: z.number().int().positive().nullable().optional(),
	dividend_cumulative: z.boolean().nullable().optional(),
	dividend_participating: z.boolean().nullable().optional(),
	liquidation_priority: z.number().int().min(0).nullable().optional(),
	converts_to_class_id: uuid.nullable().optional(),
	conversion_ratio: z.number().int().positive().nullable().optional(),
};

/** `POST /api/companies/[id]/share-classes`. */
export const shareClassCreateFields = z.object({
	name: shareClassNameField,
	...shareClassOptionalFields,
});

/** Denies a class that names a conversion target without a ratio, or a ratio without a target. The issue sits at the root. */
export function checkConversionPaired(
	shareClass: { converts_to_class_id?: string | null; conversion_ratio?: number | null },
	context: IssueSink,
): void {
	if ((shareClass.converts_to_class_id == null) === (shareClass.conversion_ratio == null)) return;
	context.addIssue({ code: 'custom', message: CONVERSION_PAIR_MESSAGE });
}

export const shareClassCreateBody = shareClassCreateFields.superRefine(checkConversionPaired);

/**
 * `PATCH /api/companies/[id]/share-classes/[classId]`. The conversion pair is
 * not stated here: the route checks it against the class's stored state merged
 * with the patch.
 */
export const shareClassPatchFields = z.object({
	name: shareClassNameField.optional(),
	...shareClassOptionalFields,
});

/** Denies a patch that holds no key. The issue sits at the root. */
export function checkShareClassPatchNotEmpty(patch: object, context: IssueSink): void {
	if (Object.keys(patch).length > 0) return;
	context.addIssue({ code: 'custom', message: 'At least one field required' });
}

/** The share class patch: at least one field. */
export const shareClassPatchBody = shareClassPatchFields.superRefine(checkShareClassPatchNotEmpty);

/** A `share_classes` row with every column. `PATCH .../share-classes/[classId]` answers it. */
export const shareClassRow = z.object({
	id: z.string(),
	company_id: z.string(),
	name: z.string(),
	par_value: z.number().nullable(),
	voting_rights: z.boolean().nullable(),
	authorized_shares: z.number().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
	share_type: z.string(),
	dividend_cumulative: z.boolean().nullable(),
	dividend_participating: z.boolean().nullable(),
	liquidation_priority: z.number().nullable(),
	converts_to_class_id: z.string().nullable(),
	conversion_ratio: z.number().nullable(),
});

/** A share class with the count of shares held in it (`issued_shares`, share instruments only). */
export const shareClassWithIssuedRow = shareClassRow.extend({ issued_shares: z.number() });

/** `GET /api/companies/[id]/share-classes`: the classes by name, with issued shares. */
export const shareClassListResponse = z.array(shareClassWithIssuedRow);

/** `POST /api/companies/[id]/share-classes`: the class it created, with `issued_shares` 0. */
export const shareClassCreateResponse = shareClassWithIssuedRow;

/** `PATCH /api/companies/[id]/share-classes/[classId]`: the class after the update, without `issued_shares`. */
export const shareClassUpdateResponse = shareClassRow;
