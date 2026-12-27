/**
 * The membership class bodies: a create, and a patch.
 *
 * A company defines its membership classes once, and a member register entry
 * references one by id (migration 000331). A class carries a name, a
 * description, a voting flag and an active flag. No route deletes a class: a
 * class retires through `is_active: false`.
 *
 * The bounds are the numbers the `membership_classes` CHECK constraints state.
 * The name is trimmed with `String.prototype.trim()`, the class of characters
 * those constraints deny at either end.
 */
import { z } from 'zod';
import { checkPatchNotEmpty } from './patch-rules.js';

export const MEMBERSHIP_CLASS_MAX_LENGTH = 100;
export const MEMBERSHIP_CLASS_DESCRIPTION_MAX_LENGTH = 1000;

/** A class name: trimmed, then 1 to `MEMBERSHIP_CLASS_MAX_LENGTH` characters. */
export const membershipClassNameSchema = z.string().trim().min(1).max(MEMBERSHIP_CLASS_MAX_LENGTH);

const membershipClassDescriptionSchema = z.string().max(MEMBERSHIP_CLASS_DESCRIPTION_MAX_LENGTH).nullable().optional();

/** `POST /api/companies/[id]/membership-classes`. The route defaults `voting_rights` to true. */
export const membershipClassCreateFields = z
	.object({
		name: membershipClassNameSchema,
		description: membershipClassDescriptionSchema,
		voting_rights: z.boolean().optional(),
	})
	.strict();

export const membershipClassCreateBody = membershipClassCreateFields;

/** `PATCH /api/companies/[id]/membership-classes/[classId]`: any one of these. `is_active: false` retires the class. */
export const membershipClassPatchFields = z
	.object({
		name: membershipClassNameSchema.optional(),
		description: membershipClassDescriptionSchema,
		voting_rights: z.boolean().optional(),
		is_active: z.boolean().optional(),
	})
	.strict();

/** The class patch: at least one field. */
export const membershipClassPatchBody = membershipClassPatchFields.superRefine(checkPatchNotEmpty);

/** A `membership_classes` row with every column. */
export const membershipClassRow = z.object({
	id: z.string(),
	company_id: z.string(),
	name: z.string(),
	description: z.string().nullable(),
	voting_rights: z.boolean(),
	is_active: z.boolean(),
	created_at: z.string(),
	updated_at: z.string(),
});

/** A class with `member_count`, the number of active register entries that hold it. */
export const membershipClassListRow = membershipClassRow.extend({ member_count: z.number().int().min(0) });

/** `GET /api/companies/[id]/membership-classes`: every class of the company by name, retired ones included. */
export const membershipClassListResponse = z.array(membershipClassListRow);

/** `POST /api/companies/[id]/membership-classes`: the class it created. */
export const membershipClassCreateResponse = membershipClassRow;

/** `PATCH /api/companies/[id]/membership-classes/[classId]`: the class after the update. */
export const membershipClassUpdateResponse = membershipClassRow;
