/**
 * The transparency register bodies: registering a significant individual,
 * correcting an entry or recording its cessation, and sending the secure
 * questionnaire.
 *
 * Derived from `app/src/lib/schemas/transparency.ts` (2026-10-02). The
 * questionnaire route defaults `attach_invitation` (false), so the field is
 * optional here and the contract applies no default; the app layers it.
 *
 * Dates follow the app: each date is a calendar date with no zone. The bodies
 * carry no date of birth, SIN or individual tax number: the secure questionnaire
 * alone fills those, and the strict bodies deny them.
 *
 * The register read (`GET /api/companies/[id]/transparency`) answers what the
 * transparency page shows: the entries, the intermediaries, the questionnaires in
 * a window, and the significance candidates. Its schemas
 * name every field it returns. No schema here names a field of
 * `transparency_sensitive_fields`.
 */
import { z } from 'zod';
import { jsonValue } from './response-fields.js';
import { isoDate, uuid } from './field-formats.js';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

export const SIGNIFICANCE_REASONS = [
	'direct_shares',
	'voting_rights',
	'director_control',
	'indirect_control',
	'joint_acting',
] as const;

export const TRANSPARENCY_PATCH_EMPTY_MESSAGE = 'At least one field must be provided for update';

/** The free-text fields a create and a patch hold in the same form, optional in both. */
const missingInfoDescriptionField = z.string().max(1000).nullable().optional();
const capacityToManageAffairsField = z.boolean().nullable().optional();
const addressForServiceField = z.string().max(1000).nullable().optional();
const updateStepsTakenField = z.string().max(2000).nullable().optional();

const significanceReasonField = z.enum(SIGNIFICANCE_REASONS);

/**
 * `POST /api/companies/[id]/transparency`: register a significant individual.
 * Strict, as the route is. The CBCA ISC fields (`address_for_service`,
 * `update_steps_taken`) are optional and nullable: BC entries omit them.
 */
export const transparencyEntryCreateFields = z
	.object({
		person_id: uuid,
		date_became_significant: isoDate,
		significance_reason: significanceReasonField,
		missing_info_description: missingInfoDescriptionField,
		capacity_to_manage_affairs: capacityToManageAffairsField,
		address_for_service: addressForServiceField,
		update_steps_taken: updateStepsTakenField,
	})
	.strict();

export const transparencyEntryCreateBody = transparencyEntryCreateFields;

/**
 * `PATCH /api/companies/[id]/transparency/[entryId]`: correct an entry, or
 * record the date the individual ceased being significant. Strict: it denies
 * the subject person, the derived `is_significant`, `significance_details`, and
 * every field the secure questionnaire alone fills. The patch is its own
 * object, sharing the optional field objects the create holds.
 */
export const transparencyEntryPatchFields = z
	.object({
		date_became_significant: isoDate.optional(),
		date_ceased_significant: isoDate.optional(),
		significance_reason: significanceReasonField.optional(),
		missing_info_description: missingInfoDescriptionField,
		capacity_to_manage_affairs: capacityToManageAffairsField,
		address_for_service: addressForServiceField,
		update_steps_taken: updateStepsTakenField,
		last_verified_date: isoDate.nullable().optional(),
	})
	.strict();

/** Denies a patch that names no field: every value is undefined. The issue sits at the root. */
export function checkTransparencyEntryPatchNotEmpty(patch: Record<string, unknown>, context: IssueSink): void {
	if (Object.values(patch).some((value) => value !== undefined)) return;
	context.addIssue({ code: 'custom', message: TRANSPARENCY_PATCH_EMPTY_MESSAGE });
}

export const transparencyEntryPatchBody = transparencyEntryPatchFields.superRefine(checkTransparencyEntryPatchNotEmpty);

/**
 * `POST /api/companies/[id]/transparency/questionnaire`: send the questionnaire
 * to one person. `sent_to_email` is trimmed before `z.email()` runs: `z.email().trim()`
 * would validate the untrimmed value. `attach_invitation` states whether
 * completing the survey admits the recipient to the company; the app defaults it
 * to false.
 */
export const questionnaireSendFields = z
	.object({
		person_id: uuid,
		sent_to_email: z.string().trim().pipe(z.email()),
		attach_invitation: z.boolean().optional(),
	})
	.strict();

export const questionnaireSendBody = questionnaireSendFields;

/** The `transparency_entries` row: the patch answers it. */
export const transparencyEntryRow = z.object({
	id: z.string(),
	company_id: z.string(),
	person_id: z.string(),
	is_significant: z.boolean().nullable(),
	date_became_significant: z.string(),
	date_ceased_significant: z.string().nullable(),
	significance_reason: z.string(),
	significance_details: jsonValue.nullable(),
	missing_info_description: z.string().nullable(),
	capacity_to_manage_affairs: z.boolean().nullable(),
	last_verified_date: z.string().nullable(),
	address_for_service: z.string().nullable(),
	update_steps_taken: z.string().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
});

/** The person a new entry embeds. */
export const transparencyEntryPerson = z.object({
	id: z.string(),
	full_name: z.string(),
	date_of_birth: z.string().nullable(),
	citizenships: z.array(z.string()),
	is_canadian_citizen_or_pr: z.boolean().nullable(),
	canadian_resident: z.boolean().nullable(),
});

/** `POST /api/companies/[id]/transparency`: the new entry with its person. */
export const transparencyEntryCreateResponse = transparencyEntryRow.extend({
	person: transparencyEntryPerson,
});

/** `PATCH /api/companies/[id]/transparency/[entryId]`: the corrected entry, without the embedded person. */
export const transparencyEntryUpdateResponse = transparencyEntryRow;

/** The questionnaire a send or a resend queued: its id and the instant it expires. */
export const transparencyQuestionnaireQueued = z.object({
	id: z.string(),
	expires_at: z.string(),
});

/** `POST /api/companies/[id]/transparency/questionnaire`. */
export const transparencyQuestionnaireSendResponse = transparencyQuestionnaireQueued;

/** `POST /api/companies/[id]/transparency/questionnaire/[questionnaireId]/resend`. */
export const transparencyQuestionnaireResendResponse = transparencyQuestionnaireQueued;

/**
 * The windows of the questionnaire list, newest first: the CLI, the MCP server, the route and the page read this one set.
 * An absent window reads `DEFAULT_QUESTIONNAIRE_WINDOW`; a value outside the set answers 400.
 */
export const QUESTIONNAIRE_WINDOWS = ['1y', '2y', '5y', 'all'] as const;
export type QuestionnaireWindow = (typeof QUESTIONNAIRE_WINDOWS)[number];
export const DEFAULT_QUESTIONNAIRE_WINDOW: QuestionnaireWindow = '2y';

const questionnaireWindowField = z.enum(QUESTIONNAIRE_WINDOWS);

/** The query of `GET /api/companies/[id]/transparency`. Strict: the route reads no other parameter. */
export const transparencyRegisterQuery = z.strictObject({ qwindow: questionnaireWindowField.optional() });

/**
 * The query the transparency page reads. Not strict: the page shares its URL with readers it does not own, such as the
 * setup wizard's `returnTo`, which the window selector carries over.
 */
export const transparencyPageQuery = z.object({ qwindow: questionnaireWindowField.optional() });

/** The bases on which a register profile measures significance (`significance_value_bases`). */
export const SIGNIFICANCE_VALUE_BASES = ['voting_rights', 'fair_market_value'] as const;
const significanceValueBasis = z.enum(SIGNIFICANCE_VALUE_BASES);

/** An entry of the register read, with its person, or `null` for a person the caller cannot read. */
export const transparencyRegisterEntry = transparencyEntryRow.extend({
	person: transparencyEntryPerson.nullable(),
});

/** An `indirect_control_intermediaries` row of the register read. */
export const transparencyIntermediaryRow = z.object({
	id: z.string(),
	company_id: z.string(),
	entity_name: z.string(),
	entity_type: z.string(),
	parent_entity_id: z.string().nullable(),
	controlled_by_person_id: z.string().nullable(),
	ownership_percentage: z.number().nullable(),
	control_mechanism: z.string().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
});

/** A questionnaire of the register read: its status and the person it is about. No link token. */
export const transparencyQuestionnaireListItem = z.object({
	id: z.string(),
	display_status: z.string(),
	sent_at: z.string(),
	sent_to_email: z.string(),
	person: z.object({ id: z.string(), full_name: z.string() }).nullable(),
});

/** A named holder whose votes reach 25% of every voting share, and the voting classes that carry them. */
export const significanceCandidate = z.object({
	person_id: z.string(),
	person_name: z.string(),
	/** The share of the votes, to one decimal, as the page renders it. */
	percentage: z.string(),
	share_classes: z.array(z.string()),
});

/**
 * The significance candidates. `measured`: the read measured the voting shares. `withheld`: the caller lacks `shares.read`, so
 * nobody looked. `not_applicable`: the company's statute keeps no beneficial-ownership register.
 */
export const transparencyRegisterSignificance = z.discriminatedUnion('status', [
	z.object({
		status: z.literal('measured'),
		measured_on: z.array(significanceValueBasis),
		not_measured: z.array(significanceValueBasis),
		total_voting_shares: z.number(),
		candidates: z.array(significanceCandidate),
	}),
	z.object({ status: z.literal('withheld') }),
	z.object({ status: z.literal('not_applicable') }),
]);

/** `GET /api/companies/[id]/transparency`: the register as the transparency page shows it. */
export const transparencyRegisterResponse = z.object({
	entries: z.array(transparencyRegisterEntry),
	intermediaries: z.array(transparencyIntermediaryRow),
	questionnaires: z.array(transparencyQuestionnaireListItem),
	questionnaire_window: questionnaireWindowField,
	significance: transparencyRegisterSignificance,
});
