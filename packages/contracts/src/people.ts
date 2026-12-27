/**
 * The person rules every writer of `people` applies, and the person patch body.
 *
 * Derived from `app/src/lib/schemas/people.ts` (2026-10-01). The bounds are the
 * numbers the `people` CHECK constraints state (migration 000262).
 */
import { z } from 'zod';
import { trimmedText } from './field-formats.js';

/**
 * The resolution picker encodes a person as `person:<id>`, so no person name
 * starts with this prefix. `people_full_name_reserved_prefix_check` states the
 * same rule in the table.
 */
export const RESERVED_PICKER_PERSON_PREFIX = 'person:';

export const PERSON_FULL_NAME_MAX_LENGTH = 200;
export const PERSON_EMAIL_MAX_LENGTH = 254;

/** True when `fullName` does not start with the picker prefix. */
export function lacksReservedPickerPrefix(fullName: string): boolean {
	return !fullName.startsWith(RESERVED_PICKER_PERSON_PREFIX);
}

/**
 * A person's full name. The trim runs first, so a whitespace-only name fails
 * the minimum, and the bounds and the prefix rule read the trimmed name.
 */
export const personFullNameSchema = trimmedText(PERSON_FULL_NAME_MAX_LENGTH, 'Full name is required').refine(
	lacksReservedPickerPrefix,
	`Full name cannot start with '${RESERVED_PICKER_PERSON_PREFIX}'`,
);

/**
 * A person's email address. The trim runs before `z.email()`, because
 * `z.email().trim()` checks the untrimmed value. A blank address is denied: a
 * client omits the field, or sends `null`, for "no email".
 */
export const personEmailSchema = z.string().trim().pipe(z.email().max(PERSON_EMAIL_MAX_LENGTH));

/**
 * The base person. Every schema that writes `people` derives from it. No field
 * carries a default, because `.partial()` would inject the default into every
 * patch.
 */
export const personSchema = z.object({
	full_name: personFullNameSchema,
	email: personEmailSchema.nullable().optional(),
	canadian_resident: z.boolean().nullable(),
	is_canadian_citizen_or_pr: z.boolean().nullable(),
	citizenships: z.array(z.string()),
});

/** The name and the email alone, for a writer that records no residency facts. */
export const personIdentitySchema = personSchema.pick({ full_name: true, email: true });

/** The residency facts alone, each optional, for a writer that updates an existing person. */
export const personResidencyPatchSchema = personSchema
	.pick({ canadian_resident: true, is_canadian_citizen_or_pr: true, citizenships: true })
	.partial();

/**
 * A person a writer creates. The route records an omitted residency fact as
 * unknown (`null`, or no citizenships), so each fact is optional here and
 * carries no default. The app layer adds the defaults.
 */
export const newPersonFields = personSchema.extend({
	canadian_resident: personSchema.shape.canadian_resident.optional(),
	is_canadian_citizen_or_pr: personSchema.shape.is_canadian_citizen_or_pr.optional(),
	citizenships: personSchema.shape.citizenships.optional(),
});

/**
 * `PATCH /api/companies/[id]/people/[personId]`: any base field, none required.
 * The route denies an empty body in its handler (`EMPTY_PATCH`), not here.
 */
export const personPatchFields = personSchema.partial().strict();

/** The person patch states no cross-field rule, so the body is the fields object. */
export const personPatchBody = personPatchFields;

/** A `people` row with every column. The director routes embed it as `person`. */
export const personRow = z.object({
	id: z.string(),
	company_id: z.string(),
	full_name: z.string(),
	date_of_birth: z.string().nullable(),
	citizenships: z.array(z.string()),
	is_canadian_citizen_or_pr: z.boolean().nullable(),
	canadian_resident: z.boolean().nullable(),
	email: z.string().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
});

/**
 * The person columns `GET /api/companies/[id]/people`, `GET .../people/[personId]` and
 * `PATCH .../people/[personId]` select. The list, the get and the patch answer this one row.
 */
export const personSummaryRow = z.object({
	id: z.string(),
	full_name: z.string(),
	email: z.string().nullable(),
	canadian_resident: z.boolean().nullable(),
	is_canadian_citizen_or_pr: z.boolean().nullable(),
	citizenships: z.array(z.string()),
});

/** A person found by the `q` search: the `search_people` function returns these columns and no citizenships. */
export const personSearchRow = z.object({
	id: z.string(),
	full_name: z.string(),
	email: z.string().nullable(),
	canadian_resident: z.boolean().nullable(),
	is_canadian_citizen_or_pr: z.boolean().nullable(),
});

/** A person with the roles they hold, answered when the list is read with `include_roles`. */
export const personWithRolesRow = z.object({
	id: z.string(),
	full_name: z.string(),
	email: z.string().nullable(),
	directors: z.array(z.object({ is_active: z.boolean().nullable() })),
	officers: z.array(z.object({ is_active: z.boolean().nullable() })),
	shareholders: z.array(z.object({ id: z.string() })),
});

/**
 * `GET /api/companies/[id]/people`. The route answers one of three row shapes: the roster page,
 * the roster page with roles (`include_roles=true`), or the search matches (`q` set).
 * `meta` carries the pagination of the roster page and is not modelled.
 */
export const personListResponse = z.union([
	z.array(personWithRolesRow),
	z.array(personSummaryRow),
	z.array(personSearchRow),
]);

/** `GET /api/companies/[id]/people/[personId]`: the person. */
export const personGetResponse = personSummaryRow;

/** `PATCH /api/companies/[id]/people/[personId]`: the person after the patch. */
export const personUpdateResponse = personSummaryRow;
