/**
 * The member register bodies: an admission, and a patch to an entry.
 *
 * Derived from `app/src/lib/schemas/member-register.ts` (2026-10-02). The
 * bounds are the numbers `public.admit_member` (migration 000261) and the
 * `member_register_entries` CHECK constraints (migration 000262) state. The
 * app layers the route default over these contracts: an absent `mode` reads as
 * an existing person.
 *
 * A register entry references a class of `membership_classes` by id (migration
 * 000331). A body may name the class by `membership_class_id`, by
 * `membership_class` (a name), or both. The route resolves a name against the
 * company's active classes, without regard to case and after trimming, and
 * creates no class: an unknown name answers `422 MEMBERSHIP_CLASS_NOT_FOUND`.
 * The contract states no cross-field rule; the route answers `400` when the
 * two fields name different classes.
 *
 * A response carries `membership_class_id` and, in `membership_class`, the
 * class's current name. A rename of a class changes the name every entry shows.
 */
import { z } from 'zod';
import { checkPatchNotEmpty } from './patch-rules.js';
import { MEMBERSHIP_CLASS_MAX_LENGTH, membershipClassNameSchema } from './membership-classes.js';
import { personIdentitySchema } from './people.js';

// The class name bound lives with the class contracts; its importers here keep their import.
export { MEMBERSHIP_CLASS_MAX_LENGTH };
export const MEMBER_NOTES_MAX_LENGTH = 2000;
export const MEMBER_CESSATION_REASON_MAX_LENGTH = 500;

const membershipClassSchema = membershipClassNameSchema.optional().nullable();
const membershipClassIdSchema = z.uuid('membership_class_id must be a UUID').optional().nullable();
const memberNotesSchema = z.string().max(MEMBER_NOTES_MAX_LENGTH).optional().nullable();

/** Fields an admission carries regardless of which person branch it took. */
const memberAdmissionFields = {
	membership_class: membershipClassSchema,
	membership_class_id: membershipClassIdSchema,
	admission_date: z.iso.date('admission_date must be a valid YYYY-MM-DD calendar date'),
	notes: memberNotesSchema,
};

/**
 * Admit a person already on the company's `people` list.
 *
 * `mode` is optional: every caller that predates the new-person branch omits
 * it, and the route reads an absent `mode` as `existing`. The app layer adds
 * that default.
 */
export const memberRegisterExistingPersonFields = z
	.object({
		mode: z.literal('existing').optional(),
		person_id: z.uuid('person_id must be a UUID'),
		...memberAdmissionFields,
	})
	.strict();

/**
 * Admit a person who is not on the list yet, creating them in the same
 * request. A member has no address, so the branch names none.
 */
export const memberRegisterNewPersonFields = personIdentitySchema
	.extend({
		mode: z.literal('new'),
		...memberAdmissionFields,
	})
	.strict();

/**
 * `POST /api/companies/[id]/members`. A plain union, not `z.discriminatedUnion`:
 * that helper requires the discriminator on the input, which would deny every
 * body written before `mode` existed. The branches stay mutually exclusive:
 * both are strict, so `person_id` cannot appear on the new branch nor
 * `full_name` on the existing one. The union states no cross-field rule.
 */
export const memberRegisterEntryCreateBody = z.union([
	memberRegisterExistingPersonFields,
	memberRegisterNewPersonFields,
]);

/**
 * `PATCH /api/companies/[id]/members/[entryId]`: any one of these. The route
 * strips a key it does not read. The body denies an empty patch.
 */
export const memberRegisterEntryPatchFields = z.object({
	membership_class: membershipClassSchema,
	membership_class_id: membershipClassIdSchema,
	cessation_date: z.iso.date('cessation_date must be a valid YYYY-MM-DD calendar date').optional().nullable(),
	cessation_reason: z.string().max(MEMBER_CESSATION_REASON_MAX_LENGTH).optional().nullable(),
	notes: memberNotesSchema,
});

export const memberRegisterEntryPatchBody = memberRegisterEntryPatchFields.superRefine(checkPatchNotEmpty);

/**
 * A register entry as the create and the patch answer it. `membership_class` is
 * the current name of the class `membership_class_id` names; both are null for
 * an entry with no class.
 */
export const memberRegisterEntryRow = z.object({
	id: z.string(),
	company_id: z.string(),
	person_id: z.string(),
	membership_class_id: z.string().nullable(),
	membership_class: z.string().nullable(),
	admission_date: z.string(),
	cessation_date: z.string().nullable(),
	cessation_reason: z.string().nullable(),
	notes: z.string().nullable(),
	created_at: z.string(),
});

/** A register entry with the member's person embedded, as the list reads it. */
export const memberRegisterListRow = memberRegisterEntryRow.extend({
	person: z
		.object({
			id: z.string(),
			full_name: z.string(),
			email: z.string().nullable(),
			canadian_resident: z.boolean().nullable(),
		})
		.nullable(),
});

/** `GET /api/companies/[id]/members`: the entries by admission date, active ones only unless `active_only=false`. */
export const memberListResponse = z.array(memberRegisterListRow);

/** `POST /api/companies/[id]/members`: the entry `admit_member` created. */
export const memberCreateResponse = memberRegisterEntryRow;

/** `PATCH /api/companies/[id]/members/[entryId]`: the entry after the patch. */
export const memberUpdateResponse = memberRegisterEntryRow;
