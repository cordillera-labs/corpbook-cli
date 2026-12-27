/**
 * The company bodies: a company a key creates, and a patch to one.
 *
 * Derived from `app/src/lib/schemas/company.ts` (2026-10-02). The app layers
 * its own checks over these contracts: the `'private'` corporation-type
 * default on create, and the check that a subdivision belongs to its country,
 * which reads the subdivision labels in app config. A body this contract
 * accepts can still fail that check.
 *
 * Neither body is strict: the routes strip a key they do not read.
 */
import { z } from 'zod';
import { jsonValue } from './response-fields.js';
import { ianaTimeZoneSchema } from './time-zone.js';
import {
	INCORPORATION_COUNTRY_CODES,
	INCORPORATION_SUBDIVISION_CODES,
	JURISDICTION_CODES,
} from './vocabularies/incorporation.js';

export const COMPANY_NAME_MAX_LENGTH = 255;
export const CORPORATION_NUMBER_MAX_LENGTH = 50;
export const BUSINESS_NUMBER_MAX_LENGTH = 15;
export const NUANS_REFERENCE_MAX_LENGTH = 100;

/** The terms a company's name may end with. */
export const ENTITY_TERMS = [
	'Company',
	'Corporation',
	'Society',
	'Association',
	'Organization',
	'Co-operative',
	'Foundation',
	'Charity',
	'Venture',
	'Business',
] as const;

export type EntityTerm = (typeof ENTITY_TERMS)[number];

/** The corporation types. The type, the country and the subdivision decide the governing statutes. */
export const CORPORATION_TYPES = [
	'private',
	'public',
	'non_profit',
	'cooperative',
	'unlimited_liability',
	'professional',
	'community_contribution',
	'benefit_company',
	'board_of_trade',
] as const;

export type CorporationType = (typeof CORPORATION_TYPES)[number];

/**
 * `POST /api/companies`. The route defaults an absent `corporation_type` to
 * `'private'`, so the field is optional here and carries no default.
 * `jurisdiction` is deprecated: the route derives the jurisdiction, and it
 * denies a supplied code that differs from the derived one.
 */
export const companyCreateFields = z.object({
	name: z.string().min(1, 'Company name is required').max(COMPANY_NAME_MAX_LENGTH),
	incorporation_country: z.enum(INCORPORATION_COUNTRY_CODES),
	incorporation_subdivision: z.enum(INCORPORATION_SUBDIVISION_CODES),
	jurisdiction: z.enum(JURISDICTION_CODES).optional(),
	corporation_number: z.string().max(CORPORATION_NUMBER_MAX_LENGTH).optional(),
	incorporation_date: z.iso.date('Invalid date format'),
	fiscal_year_end_month: z.number().int().min(1).max(12),
	business_number: z.string().max(BUSINESS_NUMBER_MAX_LENGTH).optional(),
	entity_term: z.enum(ENTITY_TERMS).optional(),
	corporation_type: z.enum(CORPORATION_TYPES).optional(),
	// The federal (CBCA) NUANS name-search reference: recorded, not validated.
	nuans_reference: z.string().max(NUANS_REFERENCE_MAX_LENGTH).optional(),
	// The company time zone. An absent zone takes the unconfirmed default of the subdivision.
	time_zone: ianaTimeZoneSchema.optional(),
});

/** The company create states no cross-field rule, so the body is the fields object. */
export const companyCreateBody = companyCreateFields;

/**
 * `PUT /api/companies/[id]`: any create field except a setting, none required. An empty body
 * changes nothing. A patch to `corporation_type`, `incorporation_country` or
 * `incorporation_subdivision` rewrites the governing statutes, and the route
 * admits it from a signed-in session only.
 *
 * A company setting (`entity_term`, `time_zone`) is no field of the patch: the route answers 400
 * to it, and `PUT /api/companies/[id]/settings` saves it (`./company-settings.ts`). The create
 * body still takes both, because a new company starts with them. The omit names the keys
 * literally: importing `COMPANY_SETTING_KEYS` here would form a cycle, because
 * `company-settings.ts` imports `ENTITY_TERMS` from this module. A test holds the two equal.
 *
 * The object is built from the partial shape, not by `.partial()` alone.
 * `.partial()` computes its shape lazily, and every clone (`.superRefine()`,
 * `.describe()`) computes it again into new optional fields, so a layer over
 * it would never hold the contract's field objects.
 */
export const companyUpdateFields = z.object(companyCreateFields.omit({ entity_term: true, time_zone: true }).partial().shape);

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

/**
 * Denies a patch that names the incorporation country without the
 * subdivision, or the subdivision without the country. The issue sits at the
 * missing key.
 */
export function checkIncorporationLocationPaired(
	patch: { incorporation_country?: string; incorporation_subdivision?: string },
	context: IssueSink,
): void {
	const hasCountry = patch.incorporation_country !== undefined;
	const hasSubdivision = patch.incorporation_subdivision !== undefined;
	if (hasCountry === hasSubdivision) return;
	context.addIssue({
		code: 'custom',
		path: [hasCountry ? 'incorporation_subdivision' : 'incorporation_country'],
		message: 'incorporation_country and incorporation_subdivision must be updated together',
	});
}

/** The company patch: the country and the subdivision change together. */
export const companyUpdateBody = companyUpdateFields.superRefine(checkIncorporationLocationPaired);

/**
 * The `companies` row, as `GET /api/companies`, `GET /api/companies/[id]` and the company patch answer it.
 * Every key admits a read through `company.read`, which an API key with the `read` scope holds, so each
 * key is required. `created_at` and `updated_at` are the two columns with a default and no NOT NULL.
 * The listing names no zone column, so the two zone fields live in `companyTimeZoneShape` below.
 */
export const companyRow = z.object({
	id: z.string(),
	account_principal_id: z.string(),
	name: z.string(),
	corporation_number: z.string().nullable(),
	incorporation_date: z.string(),
	fiscal_year_end_month: z.number(),
	business_number: z.string().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
	incorporation_country: z.string(),
	incorporation_subdivision: z.string(),
	corporation_type: z.string(),
	entity_term: z.string(),
	nuans_reference: z.string().nullable(),
	is_active: z.boolean(),
	archived_at: z.string().nullable(),
});

/** `GET /api/companies`: the companies the actor may list. */
export const companyListResponse = z.array(companyRow);

/**
 * The company time zone and its confirmation fact, as `GET /api/companies/[id]` and the company patch answer them.
 * `time_zone` is NOT NULL in the database. Both fields are optional, so a client built against an older server still
 * parses its answer.
 */
const companyTimeZoneShape = {
	time_zone: z.string().optional(),
	time_zone_confirmed_at: z.string().nullable().optional(),
};

/** The statute a company is governed by, embedded in `GET /api/companies/[id]`. */
export const governingStatuteSummary = z.object({
	code: z.string(),
	label: z.string(),
	short_label: z.string(),
	jurisdiction_code: z.string(),
	document_vocabulary: jsonValue,
});

/**
 * `GET /api/companies/[id]`: the company with its governing statutes. The zone fields are optional, so a client
 * built against an older server still parses its answer.
 */
export const companyDetailResponse = companyRow.extend({
	...companyTimeZoneShape,
	governing_statutes: z.array(
		z.object({
			statute_code: z.string(),
			role: z.string(),
			effective_date: z.string().nullable(),
			governing_statutes: governingStatuteSummary,
		}),
	),
});

/** `POST /api/companies`: the id of the company it created. */
export const companyCreateResponse = z.object({ id: z.string() });

/** `PUT /api/companies/[id]`: the company row after the patch, which carries the zone fields. */
export const companyUpdateResponse = companyRow.extend(companyTimeZoneShape);
