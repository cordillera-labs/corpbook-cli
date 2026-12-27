/**
 * The address bodies: an address in the company pool, and the assignments that
 * attach one to a person or to a company office.
 *
 * Derived from `app/src/lib/schemas/address.ts` (2026-10-01). The app layers
 * its own checks over these contracts: the `'CA'` country default, and the
 * subdivision and postal-code checks, which need app config and
 * `postal-codes-js`. A body this contract accepts can still fail those.
 */
import { z } from 'zod';
import { boundedText, uuid } from './field-formats.js';
import { ADDRESS_COUNTRY_CODES } from './vocabularies/address-countries.js';

export const ADDRESS_LABEL_MAX_LENGTH = 200;
export const ADDRESS_LINE_MAX_LENGTH = 200;
export const ADDRESS_CITY_MAX_LENGTH = 120;
export const ADDRESS_PROVINCE_MAX_LENGTH = 100;
export const ADDRESS_POSTAL_CODE_MAX_LENGTH = 40;

/** An address country: a code in the vocabulary, exactly. */
export const addressCountrySchema = z.enum(ADDRESS_COUNTRY_CODES);

const addressLabel = boundedText(0, ADDRESS_LABEL_MAX_LENGTH).nullable().optional();
const addressLine1 = boundedText(1, ADDRESS_LINE_MAX_LENGTH);
const addressLine2 = boundedText(0, ADDRESS_LINE_MAX_LENGTH).nullable().optional();
const addressCity = boundedText(1, ADDRESS_CITY_MAX_LENGTH);
/**
 * Free text: Canadian provinces, US states, and whatever a country calls its
 * first-level division. The app narrows it per country.
 */
const addressProvince = boundedText(1, ADDRESS_PROVINCE_MAX_LENGTH);
const addressPostalCode = boundedText(1, ADDRESS_POSTAL_CODE_MAX_LENGTH);

/**
 * `POST /api/companies/[id]/addresses`. The route defaults an absent `country`
 * to `'CA'`, so the field is optional here and carries no default.
 */
export const addressCreateFields = z
	.object({
		label: addressLabel,
		line1: addressLine1,
		line2: addressLine2,
		city: addressCity,
		province: addressProvince,
		postal_code: addressPostalCode,
		country: addressCountrySchema.optional(),
	})
	.strict();

/** The address create states no cross-field rule, so the body is the fields object. */
export const addressCreateBody = addressCreateFields;

/** True when the object names at least one key. A key whose value is `undefined` counts. */
export function hasAtLeastOneField(value: object): boolean {
	return Object.keys(value).length > 0;
}

/** `PUT /api/companies/[id]/addresses/[addressId]`: any field, each optional. An absent `country` changes nothing. */
export const addressPatchFields = z
	.object({
		label: addressLabel,
		line1: addressLine1.optional(),
		line2: addressLine2,
		city: addressCity.optional(),
		province: addressProvince.optional(),
		postal_code: addressPostalCode.optional(),
		country: addressCountrySchema.optional(),
	})
	.strict();

/** The address patch: at least one field. */
export const addressPatchBody = addressPatchFields.refine(hasAtLeastOneField, { message: 'At least one field required' });

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

/**
 * Denies an assignment list that carries one `purpose` twice. The upsert behind
 * both assignment routes conflicts on `(..., purpose)`, so a repeated purpose
 * reaches Postgres as a duplicate `ON CONFLICT` target and fails with a
 * cardinality violation in place of a 400. Each repeat is one issue at
 * `[index, 'purpose']`.
 */
export function checkNoRepeatedPurpose(assignments: ReadonlyArray<{ purpose: string }>, context: IssueSink): void {
	const seenPurposes = new Set<string>();
	for (const [index, assignment] of assignments.entries()) {
		if (seenPurposes.has(assignment.purpose)) {
			context.addIssue({
				code: 'custom',
				path: [index, 'purpose'],
				message: `Duplicate address purpose "${assignment.purpose}" — each purpose may appear at most once`,
			});
		}
		seenPurposes.add(assignment.purpose);
	}
}

// ── Person address assignments ────────────────────────────────────────────────

export const PERSON_ADDRESS_PURPOSES = ['mailing', 'delivery'] as const;

export const personAddressPurposeSchema = z.enum(PERSON_ADDRESS_PURPOSES);

/** One row of `PUT /api/companies/[id]/people/[personId]/address-assignments`. */
export const personAddressAssignmentFields = z
	.object({
		purpose: personAddressPurposeSchema,
		address_id: uuid,
	})
	.strict();

/** `PUT /api/companies/[id]/people/[personId]/address-assignments`: one row per purpose, at least one. */
export const personAddressAssignmentsBody = z.array(personAddressAssignmentFields).min(1).superRefine(checkNoRepeatedPurpose);

// ── Company address assignments ───────────────────────────────────────────────

export const COMPANY_ADDRESS_PURPOSES = [
	'registered_office_mailing',
	'registered_office_delivery',
	'records_office_mailing',
	'records_office_delivery',
] as const;

export const companyAddressPurposeSchema = z.enum(COMPANY_ADDRESS_PURPOSES);

/** One row of `PUT /api/companies/[id]/address-assignments`. */
export const companyAddressAssignmentFields = z
	.object({
		purpose: companyAddressPurposeSchema,
		address_id: uuid,
	})
	.strict();

/** `PUT /api/companies/[id]/address-assignments`: one row per office purpose, at least one. */
export const companyAddressAssignmentsBody = z
	.array(companyAddressAssignmentFields)
	.min(1)
	.superRefine(checkNoRepeatedPurpose);

/**
 * `GET /api/jurisdictions/[code]/address-requirements`: the address purposes a jurisdiction
 * requires of a company and of a person.
 */
export const jurisdictionAddressRequirementsResponse = z.object({
	company: z.array(z.string()),
	person: z.array(z.string()),
});

/** An `addresses` row with every column. */
export const addressRow = z.object({
	id: z.string(),
	company_id: z.string(),
	label: z.string().nullable(),
	line1: z.string(),
	line2: z.string().nullable(),
	city: z.string(),
	province: z.string(),
	postal_code: z.string(),
	country: z.string(),
	created_at: z.string(),
	updated_at: z.string(),
});

/** `GET /api/companies/[id]/addresses`: the address pool, newest first. */
export const addressListResponse = z.array(addressRow);

/** `POST /api/companies/[id]/addresses`: the address it created. */
export const addressCreateResponse = addressRow;

/** `PUT /api/companies/[id]/addresses/[addressId]`: the address after the update. */
export const addressUpdateResponse = addressRow;

/** `PUT /api/companies/[id]/people/[personId]/address-assignments`: the assignments it wrote. */
export const personAddressAssignmentsResponse = z.array(
	z.object({
		person_id: z.string(),
		address_id: z.string(),
		purpose: z.string(),
	}),
);

/** `PUT /api/companies/[id]/address-assignments`: the `company_address_assignments` rows it wrote. */
export const companyAddressAssignmentsResponse = z.array(
	z.object({
		company_id: z.string(),
		address_id: z.string(),
		purpose: z.string(),
	}),
);
