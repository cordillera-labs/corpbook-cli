/**
 * The director bodies: an appointment, and the event commands that change one after it (migration 000394): a resignation,
 * a correction, the undo of an entry, and a restore.
 *
 * Derived from `app/src/lib/schemas/directors.ts` and `app/src/lib/server/mutations/directors.ts`. The app layers the route
 * defaults over these contracts: the new person's residency facts. A body this contract accepts can still fail an app layer.
 */
import { z } from 'zod';
import { isoDate, uuid } from './field-formats.js';
import { jsonValue } from './response-fields.js';
import { newPersonFields, personResidencyPatchSchema, personRow } from './people.js';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

/**
 * Appoint a person already on the company's list. The residency facts are an
 * optional update to that person: a person created as a shareholder or an
 * officer may lack them.
 */
export const directorCreateExistingFields = personResidencyPatchSchema
	.extend({
		mode: z.literal('existing'),
		person_id: uuid,
		appointed_date: isoDate,
	})
	.strict();

/**
 * Appoint a new person, created in the same request. The route records an
 * omitted residency fact as unknown, so each fact is optional here and carries
 * no default. The app layer adds the defaults.
 */
export const directorCreateNewFields = newPersonFields
	.extend({
		mode: z.literal('new'),
		mailing_address_id: uuid,
		delivery_address_id: uuid,
		appointed_date: isoDate,
	})
	.strict();

/**
 * Denies a new person who is not a Canadian citizen or permanent resident and
 * names no citizenship. The issue sits at `citizenships`. A person of unknown
 * status (`null`) and the existing-person branch pass.
 */
export function checkDirectorCitizenships(
	director: { mode: string; is_canadian_citizen_or_pr?: boolean | null; citizenships?: readonly string[] },
	context: IssueSink,
): void {
	if (director.mode !== 'new' || director.is_canadian_citizen_or_pr !== false) return;
	if ((director.citizenships ?? []).length > 0) return;
	context.addIssue({
		code: 'custom',
		path: ['citizenships'],
		message: 'At least one citizenship is required when the director is not a Canadian citizen or permanent resident',
	});
}

/** `POST /api/companies/[id]/directors`: the branch is named by `mode`. */
export const directorCreateBody = z
	.discriminatedUnion('mode', [directorCreateExistingFields, directorCreateNewFields])
	.superRefine(checkDirectorCitizenships);

/**
 * A written reason for a change to the register: a correction, or the undo of an entry. Inside the 30-day undo window the
 * database fills an omitted reason with "Entered in error"; a removal, a restore and an undo after the window need one.
 */
export const registerChangeReason = z.string().trim().min(1).max(2000);

/** `POST /api/companies/[id]/directors/[directorId]/resignation`: the day the resignation took effect. */
export const directorResignBody = z.object({ resigned_date: isoDate }).strict();

/**
 * `POST /api/companies/[id]/directors/[directorId]/correction`: the appointed, resigned or corrected event whose date the
 * correction states again, and the date it states.
 */
export const directorCorrectionBody = z
	.object({ event_id: uuid, effective_on: isoDate, reason: registerChangeReason.optional() })
	.strict();

/**
 * `POST /api/companies/[id]/directors/[directorId]/events/[eventId]/retraction`: the undo of one entry of the director, as
 * entered in error. Retracting the appointment removes the director.
 */
export const directorRetractionBody = z.object({ reason: registerChangeReason.optional() }).strict();

/** `POST /api/companies/[id]/directors/[directorId]/restore`: the restore of a removed director needs a written reason. */
export const directorRestoreBody = z.object({ reason: registerChangeReason }).strict();

/**
 * A `directors` row with every column and the full `people` row of its director as `person`.
 * The list, the create and the update answer this one row.
 */
export const directorRow = z.object({
	id: z.string(),
	company_id: z.string(),
	person_id: z.string(),
	appointed_date: z.string(),
	resigned_date: z.string().nullable(),
	is_active: z.boolean().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
	deletion_info: jsonValue,
	person: personRow,
});

/** `GET /api/companies/[id]/directors`: the directors, active first. */
export const directorListResponse = z.array(directorRow);

/** `POST /api/companies/[id]/directors`: the director it appointed, with its person. */
export const directorCreateResponse = directorRow;

/** `POST .../resignation`, `.../correction` and `.../events/[eventId]/retraction`: the director after the change. */
export const directorEventResponse = directorRow;

/** The kinds of entry in the history of a director. */
export const DIRECTOR_EVENT_TYPES = ['appointed', 'resigned', 'corrected', 'retracted'] as const;

/**
 * One entry in the history of a director. `effective_on` is the date the entry states: the appointment, the resignation or
 * the corrected date. It is null for a retraction. `corrects_event_id` names the entry whose date a correction states again,
 * and `retracts_event_id` names the entry that a retraction undoes. `live` is false when a live retraction undoes the entry.
 */
export const directorEventRow = z.object({
	id: z.string(),
	event_type: z.enum(DIRECTOR_EVENT_TYPES),
	effective_on: z.string().nullable(),
	recorded_at: z.string(),
	reason: z.string().nullable(),
	corrects_event_id: z.string().nullable(),
	retracts_event_id: z.string().nullable(),
	live: z.boolean(),
});

/**
 * `GET /api/companies/[id]/directors/[directorId]/events`: the history of the director, oldest first. A client reads the id of
 * an entry here to correct it or to undo it.
 */
export const directorEventListResponse = z.array(directorEventRow);

/**
 * A removed director as `GET /api/companies/[id]/directors/deleted` lists it: a subset of the director columns and a summary of
 * the person. `retracted_at` is when the appointment was removed. `deletion_info` is the provenance of a soft delete made before
 * migration 000394, and null for a removal made after it.
 */
export const deletedDirectorRow = z.object({
	id: z.string(),
	appointed_date: z.string(),
	resigned_date: z.string().nullable(),
	is_active: z.boolean().nullable(),
	retracted_at: z.string(),
	deletion_info: jsonValue,
	person: z
		.object({
			id: z.string(),
			full_name: z.string(),
			email: z.string().nullable(),
			canadian_resident: z.boolean().nullable(),
		})
		.nullable(),
});

/** `GET /api/companies/[id]/directors/deleted`: the removed directors, latest removal first. */
export const deletedDirectorListResponse = z.array(deletedDirectorRow);

/** `POST /api/companies/[id]/directors/[directorId]/restore`: always `{ restored: true }` when it answers 200. */
export const directorRestoreResponse = z.object({ restored: z.boolean() });
