/**
 * An IANA time-zone name, as a request body names it: the zone a company stores (`companies.time_zone`), or the zone a
 * meeting is held in (`meetings.meeting_timezone`).
 *
 * The pattern is the one the database states in `companies_time_zone_pattern_check` and `is_iana_time_zone()`
 * (migration 000332): `UTC`, or an `Area/Location` name, never a `posix/` or `right/` alias. The refinement probes the
 * runtime: a name that `Intl.DateTimeFormat` cannot resolve is denied, and so is a name in the wrong letter case. The
 * database trigger repeats the test against the names that `pg_timezone_names` lists. A name the two layers judge apart
 * (a link spelled in the wrong case) is denied by the trigger, and the route answers 400.
 */
import { z } from 'zod';

/** The longest zone name the schema accepts. The longest IANA name today has 32 characters. */
export const TIME_ZONE_MAX_LENGTH = 64;

/** The shape of an IANA name: `UTC`, or an area and one or more locations. */
export const IANA_TIME_ZONE_PATTERN = /^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/;

const ALIAS_TREE_PATTERN = /^(posix|right)\//;

export const TIME_ZONE_INVALID_MESSAGE = 'Choose a valid IANA time zone, such as America/Vancouver.';

/**
 * How the runtime reads `zone`: whether it resolves the name at all, and the name it reports. Some runtimes resolve a
 * zone and report no name (`resolvedOptions().timeZone` reads undefined), so `resolvedName` is null there.
 */
function runtimeResolution(zone: string): { resolves: boolean; resolvedName: string | null } {
	try {
		const reported: unknown = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).resolvedOptions().timeZone;
		return { resolves: true, resolvedName: typeof reported === 'string' ? reported : null };
	} catch {
		return { resolves: false, resolvedName: null };
	}
}

/** True when the runtime resolves the name as a zone. */
export function runtimeResolvesTimeZone(zone: string): boolean {
	return runtimeResolution(zone).resolves;
}

/**
 * True when `zone` has the shape of an IANA name, the runtime resolves it, and it is spelled in the letter case of
 * the name it resolves to. `Intl` resolves a name in any case, and the database holds the listed spelling only, so a
 * name that differs from its resolution in case alone is denied (`america/vancouver`). A link resolves to another
 * name (`America/Montreal` to `America/Toronto`), and keeps its own spelling. A runtime that reports no resolved name
 * cannot compare the case, so the name passes on resolution alone, and the database guard tests its spelling.
 */
export function isIanaTimeZoneName(zone: string): boolean {
	if (zone.length > TIME_ZONE_MAX_LENGTH || !IANA_TIME_ZONE_PATTERN.test(zone) || ALIAS_TREE_PATTERN.test(zone)) return false;
	const { resolves, resolvedName } = runtimeResolution(zone);
	if (!resolves) return false;
	if (resolvedName === null) return true;
	return resolvedName === zone || resolvedName.toLowerCase() !== zone.toLowerCase();
}

/** A validated IANA time-zone name. */
export const ianaTimeZoneSchema = z.string().refine(isIanaTimeZoneName, { message: TIME_ZONE_INVALID_MESSAGE });
