/**
 * The field formats more than one contract shares. Each export is a finished
 * schema or a builder; a contract module composes them and states its own
 * messages.
 */
import { z } from 'zod';

/** A calendar date, `YYYY-MM-DD`, on a day the month has. */
export const isoDate = z.iso.date();

/** An RFC 9562 UUID string. The nil and the max UUID are accepted. */
export const uuid = z.uuid();

/** An ISO 8601 instant, with `Z` or a numeric offset of at most 23:59. */
export const isoDateTimeWithOffset = z.iso.datetime({ offset: true });

/**
 * Text the route trims before it checks it: at least one character after the
 * trim, at most `maxLength`. `requiredMessage` is the message a blank value
 * receives.
 */
export function trimmedText(maxLength: number, requiredMessage?: string) {
	return z.string().trim().min(1, requiredMessage).max(maxLength);
}

/** Text between `minLength` and `maxLength` characters, untrimmed. */
export function boundedText(minLength: number, maxLength: number) {
	return z.string().min(minLength).max(maxLength);
}

/** A character that a link may not hold: any whitespace, and any control character. */
const LINK_DENIED_CHARACTER = /[\s\p{Cc}]/u;

/**
 * An `https` URL, normalized to the `href` of the parsed URL, at most `maxLength` characters after normalization. The
 * input is not trimmed: a value with any whitespace or control character is denied, so the stored value is the one the
 * caller sent, normalized only by URL rules. A URL with a username or a password, or with no host, is denied.
 */
export function httpsUrl(maxLength: number) {
	return z
		.string()
		.transform((value, context) => {
			if (LINK_DENIED_CHARACTER.test(value)) {
				context.addIssue({ code: 'custom', message: 'A link holds no space, line break or control character.' });
				return z.NEVER;
			}
			let parsed: URL;
			try {
				parsed = new URL(value);
			} catch {
				context.addIssue({ code: 'custom', message: 'A link is a complete URL that starts with https://.' });
				return z.NEVER;
			}
			if (parsed.protocol !== 'https:' || parsed.hostname === '' || parsed.username !== '' || parsed.password !== '') {
				context.addIssue({ code: 'custom', message: 'A link starts with https:// and names a host, with no username or password.' });
				return z.NEVER;
			}
			return parsed.href;
		})
		.pipe(z.string().max(maxLength, `A link is at most ${maxLength} characters once normalized.`));
}
