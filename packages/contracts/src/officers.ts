/**
 * The officer bodies: an appointment, a resignation, and a correction.
 *
 * Derived from `app/src/lib/schemas/officers.ts` (2026-10-02). The app layers
 * the route defaults over these contracts: the new person's residency facts.
 */
import { z } from 'zod';
import { isoDate, uuid } from './field-formats.js';
import { newPersonFields, personRow } from './people.js';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

export const OFFICER_TITLES = ['president', 'secretary', 'treasurer', 'cfo', 'coo', 'cto', 'vp', 'other'] as const;

export const OFFICER_TITLE_OTHER_MAX_LENGTH = 100;

/**
 * The officer title in any letter case. A string value is trimmed and lowercased
 * before the vocabulary reads it, so `"Treasurer"` and `" CFO "` store
 * `treasurer` and `cfo`. A value that is not a string reaches the vocabulary
 * unchanged, and the vocabulary denies it.
 */
const officerTitle = z.preprocess(
	(value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
	z.enum(OFFICER_TITLES),
);

/** The officer appointment fields, whichever person branch the request took. */
const officerAppointmentFields = {
	title: officerTitle,
	title_other: z.string().max(OFFICER_TITLE_OTHER_MAX_LENGTH).optional(),
	appointed_date: isoDate,
};

/** Appoint a person already on the company's list. */
export const officerCreateExistingFields = z.object({
	mode: z.literal('existing'),
	person_id: uuid,
	...officerAppointmentFields,
});

/**
 * Appoint a new person, created in the same request. The route records an
 * omitted residency fact as unknown, so each fact is optional here and carries
 * no default. The app layer adds the defaults.
 */
export const officerCreateNewFields = newPersonFields.extend({
	mode: z.literal('new'),
	mailing_address_id: uuid,
	delivery_address_id: uuid,
	...officerAppointmentFields,
});

/**
 * `POST /api/companies/[id]/officers`. Neither branch is strict: the route has
 * always dropped an unknown key rather than denying the body. The union states
 * no cross-field rule.
 */
export const officerCreateBody = z.discriminatedUnion('mode', [officerCreateExistingFields, officerCreateNewFields]);

/**
 * `PUT /api/companies/[id]/officers/[officerId]`: record a resignation. The
 * route writes only these two facts; it changes no title and no person field.
 */
export const officerResignFields = z.object({
	resigned_date: isoDate,
	is_active: z.literal(false),
});

/** The resignation states no cross-field rule, so the body is the fields object. */
export const officerResignBody = officerResignFields;

/**
 * `PATCH /api/companies/[id]/officers/[officerId]`: correct the officer's own
 * fields. Person fields belong to `PATCH /api/companies/[id]/people/[personId]`
 * and the resignation to `PUT`, so the object is strict and denies both.
 */
export const officerCorrectionFields = z
	.object({
		title: officerTitle.optional(),
		title_other: z.string().max(OFFICER_TITLE_OTHER_MAX_LENGTH).nullable().optional(),
		appointed_date: isoDate.optional(),
	})
	.strict();

/** Denies a patch that names no field. The issue sits at the root. */
export function checkOfficerCorrectionNotEmpty(
	patch: { title?: string; title_other?: string | null; appointed_date?: string },
	context: IssueSink,
): void {
	if (Object.values(patch).some((value) => value !== undefined)) return;
	context.addIssue({ code: 'custom', message: 'At least one field must be provided for update' });
}

/** The officer correction: at least one field. */
export const officerCorrectionBody = officerCorrectionFields.superRefine(checkOfficerCorrectionNotEmpty);

/**
 * An `officers` row with every column and the full `people` row of the officer as `person`
 * (`OFFICER_WITH_PERSON_COLUMNS`). Every officer route answers this row.
 */
export const officerRow = z.object({
	id: z.string(),
	company_id: z.string(),
	person_id: z.string(),
	title: z.string(),
	title_other: z.string().nullable(),
	appointed_date: z.string(),
	resigned_date: z.string().nullable(),
	is_active: z.boolean().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
	person: personRow,
});

/** `GET /api/companies/[id]/officers`: the officers, active first. */
export const officerListResponse = z.array(officerRow);

/** `POST /api/companies/[id]/officers`: the officer it appointed. */
export const officerCreateResponse = officerRow;

/** `PUT /api/companies/[id]/officers/[officerId]`: the officer after the resignation. */
export const officerResignResponse = officerRow;

/** `PATCH /api/companies/[id]/officers/[officerId]`: the officer after the correction. */
export const officerCorrectionResponse = officerRow;
