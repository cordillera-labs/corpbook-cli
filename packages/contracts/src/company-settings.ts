/**
 * The company settings body: the settings a company stores, which are their own resource apart from the
 * information of the company.
 *
 * `settings.read` and `settings.update` gate them, and `company.read` and `company.update` gate the company
 * itself. Today the company stores two settings: the entity term and the time zone. The language and the date
 * format join `COMPANY_SETTING_KEYS` when they ship.
 *
 * A body that names `time_zone` is session-only, because the zone shifts every legal day of the company. A save of `time_zone` also confirms the zone.
 *
 * The body is not strict: the contract strips a key the route does not read. The app's route is stricter and
 * denies an unknown key, which a client that builds its body from these fields never sends. A body that names no
 * setting changes nothing, so the contract denies it.
 */
import { z } from 'zod';
import { ENTITY_TERMS } from './company.js';
import { ianaTimeZoneSchema } from './time-zone.js';

/** Every key of the body of `PUT /api/companies/[id]/settings`: the settings a company stores. */
export const COMPANY_SETTING_KEYS = ['entity_term', 'time_zone'] as const;

export type CompanySettingKey = (typeof COMPANY_SETTING_KEYS)[number];

export const NO_SETTING_NAMED_MESSAGE = 'Provide at least one setting to change.';

/** `PUT /api/companies/[id]/settings`: each setting optional. */
export const companySettingsUpdateFields = z.object({
	entity_term: z.enum(ENTITY_TERMS).optional(),
	time_zone: ianaTimeZoneSchema.optional(),
});

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

/** Denies a body that names no setting. The issue sits at the root. */
export function checkSettingNamed(settings: Record<string, unknown>, context: IssueSink): void {
	if (COMPANY_SETTING_KEYS.some((key) => settings[key] !== undefined)) return;
	context.addIssue({ code: 'custom', path: [], message: NO_SETTING_NAMED_MESSAGE });
}

/** The settings patch: at least one setting. */
export const companySettingsUpdateBody = companySettingsUpdateFields.superRefine(checkSettingNamed);

/**
 * `PUT /api/companies/[id]/settings`: the settings after the write. The zone fields are optional, so a client built
 * against an older server still parses its answer.
 */
export const companySettingsUpdateResponse = z.object({
	entity_term: z.string(),
	time_zone: z.string().optional(),
	time_zone_confirmed_at: z.string().nullable().optional(),
});
