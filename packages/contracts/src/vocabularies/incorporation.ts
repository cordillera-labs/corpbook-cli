/**
 * The codes a company's incorporation takes. Values only. The app keeps the
 * labels, the subdivision names and the jurisdiction map in
 * `$lib/config/supported_countries` and `$lib/config/jurisdictions`, keyed by
 * these lists, and holds the lists equal with a test. Each list keeps the
 * app's order, because a `z.enum` names its values in that order in its
 * denial message.
 *
 * A company incorporates in Canada only. The postal-address countries are a
 * separate list (`address-countries.ts`).
 */

/** The countries a company incorporates in. */
export const INCORPORATION_COUNTRY_CODES = ['CA'] as const;

/** Every subdivision of every incorporation country. `CA` is the federal subdivision. */
export const INCORPORATION_SUBDIVISION_CODES = [
	'AB', 'BC', 'CA', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT',
] as const;

/**
 * The legacy jurisdiction codes. The company create route verifies a supplied
 * code against the jurisdiction it derives; the column itself was dropped by
 * migration 133.
 */
export const JURISDICTION_CODES = ['BCBCA', 'OBCA', 'CBCA', 'ABCA', 'SBCA', 'MBCA'] as const;

export type IncorporationCountryCode = (typeof INCORPORATION_COUNTRY_CODES)[number];
export type IncorporationSubdivisionCode = (typeof INCORPORATION_SUBDIVISION_CODES)[number];
export type JurisdictionCode = (typeof JURISDICTION_CODES)[number];
