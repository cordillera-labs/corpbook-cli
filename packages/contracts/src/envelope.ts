/**
 * The envelope every API answer is wrapped in, and the error it carries.
 *
 * `apiResponse` and `apiError` in `app/src/lib/server/api.ts` build these
 * shapes. The browser parser (`app/src/lib/api-envelope.ts`) and the CLI client
 * read them through these schemas, so the two readers share one definition.
 */
import { z } from 'zod';

/**
 * The `error` member of an error envelope. `details` is optional
 * machine-readable structure, such as `{ blockers: string[] }`, that a client
 * renders without re-parsing the message. The schema is strict: a key the
 * server does not send to a client today is a fault the browser parser reports.
 */
export const apiErrorBodySchema = z
	.object({
		message: z.string(),
		code: z.string(),
		details: z.record(z.string(), z.unknown()).optional(),
	})
	.strict();

export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

/** The `meta` member: free-form keys, such as `{ created: true }` or `{ captured: true }`. */
export const envelopeMetaSchema = z.record(z.string(), z.unknown());

/**
 * A success envelope: `{ data, error: null, meta }`. The `data` member is the
 * route's payload, which a route's response contract describes.
 */
export const successEnvelopeSchema = z.object({
	data: z.unknown(),
	error: z.null(),
	meta: envelopeMetaSchema,
});

export type SuccessEnvelope = z.infer<typeof successEnvelopeSchema>;

/** An error envelope: `{ data: null, error: { code, message, details? }, meta }`. */
export const errorEnvelopeSchema = z.object({
	data: z.null(),
	error: apiErrorBodySchema,
	meta: envelopeMetaSchema,
});

export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;
