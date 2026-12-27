/**
 * The statutes that govern a company, and the defaults that pick them.
 */
import { z } from 'zod';
import { jsonValue } from './response-fields.js';

/**
 * The date of a continued company that its annual return counts from: the day it came under its current act, or the day of its
 * original incorporation or amalgamation.
 */
export const CONTINUED_COMPANY_DATES = ['continuance', 'original'] as const;
export type ContinuedCompanyDate = (typeof CONTINUED_COMPANY_DATES)[number];

/** `GET /api/statute-defaults`: the corporation types, and the statutes a type and a subdivision derive. */
export const statuteDefaultsResponse = z.object({
	corporation_types: z.array(
		z.object({
			value: z.string(),
			label: z.string(),
			available: z.boolean(),
		}),
	),
	derived_statutes: z.array(
		z.object({
			statute_code: z.string(),
			role: z.string(),
			label: z.string(),
			short_label: z.string(),
			/** Which date of a continued company its annual return counts from. Null means the continuance. A server before migration 000416 sends no key. */
			continued_company_date: z.enum(CONTINUED_COMPANY_DATES).nullable().optional(),
		}),
	),
});

/**
 * The statute row of `GET /api/companies/[id]/governing-statutes`. `status` is derived at read time
 * from the dates. The embedded statute holds the columns the route selects.
 */
export const companyGoverningStatuteRow = z.object({
	id: z.string(),
	statute_code: z.string(),
	role: z.string(),
	effective_date: z.string().nullable(),
	notes: z.string().nullable(),
	created_at: z.string(),
	status: z.string(),
	governing_statutes: z.object({
		label: z.string(),
		short_label: z.string(),
		country: z.string(),
		subdivision: z.string(),
		in_force_date: z.string(),
		has_share_capital: z.boolean(),
		stakeholder_kind: z.string(),
		document_vocabulary: jsonValue,
		compliance_flags: jsonValue,
	}),
});

/** `GET /api/companies/[id]/governing-statutes`. */
export const governingStatutesListResponse = z.array(companyGoverningStatuteRow);
