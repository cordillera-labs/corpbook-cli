/**
 * The governance template bodies: a governance action, a procedural item, a
 * resolution template and an agenda template, each a create and a patch.
 *
 * Derived from `app/src/lib/schemas/governance-templates.ts` (2026-10-02). A
 * text field the route trims uses the trim check, so a client sees the
 * route's verdict and the advertised schema keeps its bounds. The app layers
 * what the routes add over these contracts: a blank description or hint reads
 * as none, an absent description reads as `null`, and a procedural item
 * defaults its presentation to `{ version: 1 }`.
 */
import { z } from 'zod';
import { jsonValue } from './response-fields.js';
import { GOVERNING_BODIES, MEETING_FORMATS, TEMPLATE_JURISDICTION_CODES } from './vocabularies/governance.js';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

export const LANGUAGE_CODES = ['en', 'fr'] as const;

export const THRESHOLD_KEYS = ['majority_of_votes_cast', 'two_thirds', 'unanimous'] as const;

export const FORM_FIELD_TYPES = [
	'text',
	'number',
	'date',
	'select',
	'textarea',
	'checkbox',
	'director-list',
	'appointments-list',
	'people-list',
	'share-class-list',
	'officer-list',
] as const;

/** The field types a company-data binding suits. */
export const BINDABLE_FIELD_TYPES = ['people-list', 'share-class-list', 'officer-list', 'director-list'] as const;

export const BINDING_SOURCES = ['people', 'directors', 'officers', 'share_classes'] as const;

export const BINDING_SELECTIONS = ['single', 'multiple'] as const;

export const TEMPLATE_DESCRIPTION_MAX_LENGTH = 240;

/** An agenda template with this key may hold no item. */
export const AGENDA_TEMPLATE_BLANK_KEY = 'blank_custom';

const FORM_FIELD_HINT_MAX_LENGTH = 240;

/**
 * Runs a length check on a string alone. zod 4.4.3 runs a length check after a
 * type fault too, so a `[]` for a text field would draw a length fault beside
 * the type fault. The route reports the type fault alone.
 */
const stringsOnly = { abort: false, when: (payload: { value: unknown }) => typeof payload.value === 'string' };

const trimmedRequired = () => z.string().trim().min(1, stringsOnly);

/** A text hint the route trims: at most `maxLength` characters after the trim. */
const hintField = (maxLength: number) => z.string().trim().max(maxLength, stringsOnly).optional();

/** The key of a template or an action: trimmed, lowercase letters, digits and underscores. */
const templateKeyField = z.string().trim().regex(/^[a-z0-9_]+$/);
/**
 * A code `public.jurisdictions` holds, after the trim the route applies. An unknown code used to
 * pass as trimmed text and fault at the foreign key. The pipe keeps the trim, so a padded code
 * still reads as the route reads it. The schema a tool advertises holds the input side, a string,
 * so a tool description names the codes.
 */
const jurisdictionField = z.string().trim().pipe(z.enum(TEMPLATE_JURISDICTION_CODES));
const languageField = z.enum(LANGUAGE_CODES);
const governingBodyField = z.enum(GOVERNING_BODIES);
const meetingFormatField = z.enum(MEETING_FORMATS);
const thresholdField = z.enum(THRESHOLD_KEYS);
const labelField = trimmedRequired();
const bodyTemplateField = trimmedRequired();
const agendaLabelTemplateField = trimmedRequired();
const descriptionField = z.string().trim().max(TEMPLATE_DESCRIPTION_MAX_LENGTH, stringsOnly).nullable().optional();

// ---------------------------------------------------------------------------
// Form fields and presentation
// ---------------------------------------------------------------------------

export const formFieldBindingFields = z
	.object({
		source: z.enum(BINDING_SOURCES),
		selection: z.enum(BINDING_SELECTIONS),
	})
	.strict();

/** The presentation hints of a template. The app drops a blank hint. */
export const templatePresentationFields = z
	.object({
		version: z.literal(1),
		subtext: hintField(FORM_FIELD_HINT_MAX_LENGTH),
		chair_script: hintField(1000),
		display_hint: hintField(120),
	})
	.strict();

/** The `field_key` pattern of `is_valid_form_fields`. */
const formFieldKeyField = z.string().trim().regex(/^[a-z0-9_]+$/);

/**
 * One field of a governance action's form. The contract states each rule of
 * `is_valid_form_fields`, which `governance_actions_form_fields_check` applies:
 * `field_key` matches `^[a-z0-9_]+$`, `label` is not empty, `help_text` and
 * `placeholder` hold at most 240 characters, no key is unknown, `options`
 * appear on a `select` field alone (`checkFormFieldOptions`), and no two fields
 * share a key (`checkFormFieldKeysUnique`). The app drops a blank help text and
 * placeholder.
 */
export const formFieldFields = z
	.object({
		field_key: formFieldKeyField,
		type: z.enum(FORM_FIELD_TYPES),
		label: trimmedRequired(),
		required: z.boolean(),
		help_text: hintField(FORM_FIELD_HINT_MAX_LENGTH),
		placeholder: hintField(FORM_FIELD_HINT_MAX_LENGTH),
		options: z.array(trimmedRequired()).optional(),
		binding: formFieldBindingFields.optional(),
	})
	.strict();

/** A binding needs a field type that lists the bound records, and a source that suits the type. */
export function checkFormFieldBinding(
	field: { type: string; binding?: { source: string; selection: string } },
	context: IssueSink,
): void {
	if (!field.binding) return;

	if (!(BINDABLE_FIELD_TYPES as readonly string[]).includes(field.type)) {
		context.addIssue({
			code: 'custom',
			path: ['binding'],
			message: 'Binding is only supported for company-data-backed selector fields.',
		});
		return;
	}

	if (field.binding.source === 'share_classes' && field.type !== 'share-class-list') {
		context.addIssue({
			code: 'custom',
			path: ['binding', 'source'],
			message: 'share_classes binding requires a share-class-list field.',
		});
		return;
	}

	if (field.binding.source === 'directors' && field.type !== 'director-list' && field.type !== 'people-list') {
		context.addIssue({
			code: 'custom',
			path: ['binding', 'source'],
			message: 'directors binding requires a director-list or people-list field.',
		});
		return;
	}

	if (field.binding.source === 'officers' && field.type !== 'officer-list' && field.type !== 'people-list') {
		context.addIssue({
			code: 'custom',
			path: ['binding', 'source'],
			message: 'officers binding requires an officer-list or people-list field.',
		});
		return;
	}

	if (
		field.binding.source === 'people' &&
		field.type !== 'people-list' &&
		field.type !== 'director-list' &&
		field.type !== 'officer-list'
	) {
		context.addIssue({
			code: 'custom',
			path: ['binding', 'source'],
			message: 'people binding requires a people-list, director-list, or officer-list field.',
		});
	}
}

/** `options` belong to a `select` field. Every other type is a different branch of the function's schema, and it denies the key. */
export function checkFormFieldOptions(field: { type: string; options?: readonly string[] }, context: IssueSink): void {
	if (field.options !== undefined && field.type !== 'select') {
		context.addIssue({
			code: 'custom',
			path: ['options'],
			message: 'Options are only supported on select fields.',
		});
	}
}

/** The rules that read one field. A layer that extends `formFieldFields` re-applies this check. */
export function checkFormField(field: Parameters<typeof checkFormFieldBinding>[0] & Parameters<typeof checkFormFieldOptions>[0], context: IssueSink): void {
	checkFormFieldBinding(field, context);
	checkFormFieldOptions(field, context);
}

/** No two fields of a form share a `field_key`. The check reports each repeat, at the repeat. */
export function checkFormFieldKeysUnique(fields: readonly { field_key: string }[], context: IssueSink): void {
	const seen_keys = new Set<string>();
	fields.forEach((field, index) => {
		if (seen_keys.has(field.field_key)) {
			context.addIssue({
				code: 'custom',
				path: [index, 'field_key'],
				message: `Duplicate field_key "${field.field_key}": each field of a form needs its own key.`,
			});
		}
		seen_keys.add(field.field_key);
	});
}

export const formFieldBody = formFieldFields.superRefine(checkFormField);

/** The form of a governance action: its fields, each with its own key. */
export const formFieldListBody = z.array(formFieldBody).superRefine(checkFormFieldKeysUnique);

const formFieldsField = formFieldListBody;

// ---------------------------------------------------------------------------
// Governance actions
// ---------------------------------------------------------------------------

/** `POST /api/companies/[id]/governance-actions`: a company-scoped action. Strict, as the route is. */
export const governanceActionCreateFields = z
	.object({
		template_key: templateKeyField,
		jurisdiction: jurisdictionField,
		language: languageField,
		governing_body: governingBodyField,
		label: labelField,
		description: descriptionField,
		default_threshold_key: thresholdField,
		form_fields: formFieldsField,
		body_template: bodyTemplateField,
		agenda_label_template: agendaLabelTemplateField,
	})
	.strict();

export const governanceActionCreateBody = governanceActionCreateFields;

/**
 * `PATCH /api/companies/[id]/governance-actions/[actionId]`. Every field but
 * the key is optional, and the patch applies no default.
 */
export const governanceActionPatchFields = z
	.object({
		label: labelField.optional(),
		description: descriptionField,
		governing_body: governingBodyField.optional(),
		jurisdiction: jurisdictionField.optional(),
		language: languageField.optional(),
		default_threshold_key: thresholdField.optional(),
		form_fields: formFieldsField.optional(),
		body_template: bodyTemplateField.optional(),
		agenda_label_template: agendaLabelTemplateField.optional(),
	})
	.strict();

export const governanceActionPatchBody = governanceActionPatchFields;

// ---------------------------------------------------------------------------
// Procedural items
// ---------------------------------------------------------------------------

const presentationField = templatePresentationFields.optional();

/** `POST /api/companies/[id]/procedural-items`. The app defaults the presentation to `{ version: 1 }`. */
export const proceduralItemCreateFields = z
	.object({
		template_key: templateKeyField,
		jurisdiction: jurisdictionField,
		language: languageField,
		governing_body: governingBodyField,
		label: labelField,
		description: descriptionField,
		presentation: presentationField,
	})
	.strict();

export const proceduralItemCreateBody = proceduralItemCreateFields;

/** `PATCH /api/companies/[id]/procedural-items/[itemId]`. Every field but the key is optional. */
export const proceduralItemPatchFields = z
	.object({
		jurisdiction: jurisdictionField.optional(),
		language: languageField.optional(),
		governing_body: governingBodyField.optional(),
		label: labelField.optional(),
		description: descriptionField,
		presentation: presentationField,
	})
	.strict();

export const proceduralItemPatchBody = proceduralItemPatchFields;

// ---------------------------------------------------------------------------
// Resolution templates
// ---------------------------------------------------------------------------

/** One governance action a resolution template bundles. */
export const resolutionTemplateItemFields = z.object({ governance_action_key: templateKeyField }).strict();

const resolutionTemplateItemsField = z.array(resolutionTemplateItemFields).min(1);

/** `POST /api/companies/[id]/resolution-templates`: at least one governance action. */
export const resolutionTemplateCreateFields = z
	.object({
		template_key: templateKeyField,
		jurisdiction: jurisdictionField,
		language: languageField,
		governing_body: governingBodyField,
		label: labelField,
		description: descriptionField,
		items: resolutionTemplateItemsField,
	})
	.strict();

export const resolutionTemplateCreateBody = resolutionTemplateCreateFields;

/** `PATCH /api/companies/[id]/resolution-templates/[templateId]`. Every field but the key is optional. */
export const resolutionTemplatePatchFields = z
	.object({
		label: labelField.optional(),
		description: descriptionField,
		governing_body: governingBodyField.optional(),
		jurisdiction: jurisdictionField.optional(),
		language: languageField.optional(),
		items: resolutionTemplateItemsField.optional(),
	})
	.strict();

export const resolutionTemplatePatchBody = resolutionTemplatePatchFields;

// ---------------------------------------------------------------------------
// Agenda templates
// ---------------------------------------------------------------------------

export const agendaTemplateProceduralItemRefFields = z
	.object({
		kind: z.literal('procedural'),
		template_key: templateKeyField,
	})
	.strict();

export const agendaTemplateActionItemRefFields = z
	.object({
		kind: z.literal('action'),
		template_key: templateKeyField,
		show_body: z.boolean().optional(),
	})
	.strict();

/** One item of an agenda template: a reference to a procedural item or to a governance action. */
export const agendaTemplateItemBody = z.discriminatedUnion('kind', [
	agendaTemplateProceduralItemRefFields,
	agendaTemplateActionItemRefFields,
]);

const agendaTemplateItemsField = z.array(agendaTemplateItemBody);

/** `POST /api/companies/[id]/agenda-templates`. */
export const agendaTemplateCreateFields = z
	.object({
		template_key: templateKeyField,
		jurisdiction: jurisdictionField,
		language: languageField,
		governing_body: governingBodyField,
		meeting_format: meetingFormatField,
		label: labelField,
		description: descriptionField,
		items: agendaTemplateItemsField,
	})
	.strict();

/** A template holds an item, unless its key is `blank_custom`. */
export function checkAgendaTemplateHasItems(template: { template_key: string; items: readonly unknown[] }, context: IssueSink): void {
	if (template.template_key !== AGENDA_TEMPLATE_BLANK_KEY && template.items.length === 0) {
		context.addIssue({
			code: 'custom',
			path: ['items'],
			message: `Agenda templates must include at least one item unless template_key is ${AGENDA_TEMPLATE_BLANK_KEY}.`,
		});
	}
}

export const agendaTemplateCreateBody = agendaTemplateCreateFields.superRefine(checkAgendaTemplateHasItems);

/**
 * `PATCH /api/companies/[id]/agenda-templates/[templateId]`. Every field is
 * optional. The route checks the required items of the merged template, so the
 * patch states no item rule.
 */
export const agendaTemplatePatchFields = z
	.object({
		template_key: templateKeyField.optional(),
		jurisdiction: jurisdictionField.optional(),
		language: languageField.optional(),
		governing_body: governingBodyField.optional(),
		meeting_format: meetingFormatField.optional(),
		label: labelField.optional(),
		description: descriptionField,
		items: agendaTemplateItemsField.optional(),
	})
	.strict();

export const agendaTemplatePatchBody = agendaTemplatePatchFields;

// ---------------------------------------------------------------------------
// Responses and queries
// ---------------------------------------------------------------------------

/** A `governance_actions` row with every column. The list, the create and the patch answer it. */
export const governanceActionRow = z.object({
	id: z.string(),
	company_id: z.string().nullable(),
	template_key: z.string(),
	jurisdiction: z.string(),
	language: z.string(),
	label: z.string(),
	description: z.string().nullable(),
	default_threshold_key: z.string(),
	form_fields: jsonValue,
	body_template: z.string(),
	created_by: z.string().nullable(),
	created_at: z.string().nullable(),
	updated_at: z.string().nullable(),
	agenda_label_template: z.string(),
	company_scope: z.string(),
	governing_body: z.string(),
	presentation: jsonValue,
	requires_share_capital: z.boolean(),
});

/** `GET /api/companies/[id]/governance-actions`: the actions, one per key unless `scope=all`. */
export const governanceActionListResponse = z.array(governanceActionRow);

/** `POST /api/companies/[id]/governance-actions`: the action it created. */
export const governanceActionCreateResponse = governanceActionRow;

/** `PATCH /api/companies/[id]/governance-actions/[actionId]`: the action after the patch. */
export const governanceActionUpdateResponse = governanceActionRow;

/** A `resolution_templates` row with every column. `items` is a `jsonb` list of template items. */
export const resolutionTemplateRow = z.object({
	id: z.string(),
	company_scope: z.string(),
	company_id: z.string().nullable(),
	jurisdiction: z.string(),
	language: z.string(),
	governing_body: z.string(),
	template_key: z.string(),
	label: z.string(),
	description: z.string().nullable(),
	items: jsonValue,
	created_at: z.string(),
	updated_at: z.string(),
});

/** `GET /api/companies/[id]/resolution-templates`: the templates, one per key unless `scope=all`. */
export const resolutionTemplateListResponse = z.array(resolutionTemplateRow);

/** `POST /api/companies/[id]/resolution-templates`: the template it created. */
export const resolutionTemplateCreateResponse = resolutionTemplateRow;

/** `PATCH /api/companies/[id]/resolution-templates/[templateId]`: the template after the patch. */
export const resolutionTemplateUpdateResponse = resolutionTemplateRow;

/** An `agenda_templates` row with every column. `items` is a `jsonb` list of template items. */
export const agendaTemplateRow = z.object({
	id: z.string(),
	company_scope: z.string(),
	company_id: z.string().nullable(),
	jurisdiction: z.string(),
	language: z.string(),
	governing_body: z.string(),
	template_key: z.string(),
	label: z.string(),
	description: z.string().nullable(),
	items: jsonValue,
	created_at: z.string(),
	updated_at: z.string(),
	meeting_format: z.string(),
});

/**
 * The starter agenda that `GET /api/companies/[id]/agenda-templates` builds when `hydrated=true` and
 * `scope` is `effective`: the resolved items, how each catalog key resolved, and the template chosen
 * (null when none resolved). The items are the agenda items of a meeting, a `jsonb` shape.
 */
export const hydratedAgendaStarter = z.object({
	items: z.array(jsonValue),
	diagnostics: z.array(
		z.object({
			state: z.string(),
			table: z.string(),
			template_key: z.string(),
			message: z.string(),
			matched_record_id: z.string().nullable(),
			matched_company_scope: z.string().nullable(),
			matched_jurisdiction: z.string().nullable(),
		}),
	),
	warnings: z.array(
		z.object({
			code: z.string(),
			table: z.string(),
			template_key: z.string(),
			message: z.string(),
		}),
	),
	template: agendaTemplateRow.nullable(),
});

/** `GET /api/companies/[id]/agenda-templates`: the hydrated starter, or the templates one per key unless `scope=all`. */
export const agendaTemplateListResponse = z.union([hydratedAgendaStarter, z.array(agendaTemplateRow)]);

/** `POST /api/companies/[id]/agenda-templates`: the template it created. */
export const agendaTemplateCreateResponse = agendaTemplateRow;

/** `PATCH /api/companies/[id]/agenda-templates/[templateId]`: the template after the patch. */
export const agendaTemplateUpdateResponse = agendaTemplateRow;

/** A `procedural_items` row with every column. */
export const proceduralItemRow = z.object({
	id: z.string(),
	company_scope: z.string(),
	company_id: z.string().nullable(),
	jurisdiction: z.string(),
	language: z.string(),
	governing_body: z.string(),
	template_key: z.string(),
	label: z.string(),
	description: z.string().nullable(),
	presentation: jsonValue,
	created_at: z.string(),
	updated_at: z.string(),
});

/** `GET /api/companies/[id]/procedural-items`: one item per key unless `scope=all`. */
export const proceduralItemListResponse = z.array(proceduralItemRow);

/** `POST /api/companies/[id]/procedural-items`: the item it created. */
export const proceduralItemCreateResponse = proceduralItemRow;

/** `PATCH /api/companies/[id]/procedural-items/[itemId]`: the item after the patch. */
export const proceduralItemUpdateResponse = proceduralItemRow;

/** Which templates a catalog read returns: the effective set, one per key, or every row. */
const CATALOG_SCOPES = ['effective', 'all'] as const;

/** `GET /api/companies/[id]/governance-actions`: `language` is required (400 MISSING_LANGUAGE without it). */
export const governanceActionListQuery = z.strictObject({
	language: z.enum(LANGUAGE_CODES),
	scope: z.enum(CATALOG_SCOPES).optional(),
	jurisdiction: z.string().optional(),
	governing_body: z.enum(GOVERNING_BODIES).optional(),
});

/** `GET /api/companies/[id]/procedural-items`: `language` is required (400 MISSING_LANGUAGE without it). */
export const proceduralItemListQuery = governanceActionListQuery;

/** `GET /api/companies/[id]/resolution-templates`: `language` and `governing_body` are required. */
export const resolutionTemplateListQuery = z.strictObject({
	language: z.enum(LANGUAGE_CODES),
	governing_body: z.enum(GOVERNING_BODIES),
	scope: z.enum(CATALOG_SCOPES).optional(),
	jurisdiction: z.string().optional(),
});

/** `GET /api/companies/[id]/agenda-templates`: `language`, `governing_body` and `meeting_format` are required. */
export const agendaTemplateListQuery = z.strictObject({
	language: z.enum(LANGUAGE_CODES),
	governing_body: z.enum(GOVERNING_BODIES),
	meeting_format: z.enum(MEETING_FORMATS),
	hydrated: z.enum(['true', 'false']).optional(),
	scope: z.enum(CATALOG_SCOPES).optional(),
	jurisdiction: z.string().optional(),
});

/** One required agenda item, resolved through `procedural_items` for its label. */
export const requiredAgendaItemRow = z.object({
	procedural_item_key: z.string(),
	label: z.string(),
	position: z.number(),
	position_constraint: z.string(),
});

/** `GET /api/companies/[id]/required-agenda-items`: the items in start, free, end order. */
export const requiredAgendaItemListResponse = z.array(requiredAgendaItemRow);

/**
 * `GET /api/companies/[id]/required-agenda-items`: either `meeting_id`, or `governing_body` together with
 * `meeting_format`; the route answers 400 INVALID_PARAMS to any other combination.
 */
export const requiredAgendaItemListQuery = z
	.strictObject({
		meeting_id: z.string().optional(),
		governing_body: z.enum(GOVERNING_BODIES).optional(),
		meeting_format: z.enum(MEETING_FORMATS).optional(),
	})
	.superRefine((query, context) => {
		const hasMeeting = query.meeting_id !== undefined;
		const hasShape = query.governing_body !== undefined || query.meeting_format !== undefined;
		const hasFullShape = query.governing_body !== undefined && query.meeting_format !== undefined;
		if (hasMeeting && hasShape) {
			context.addIssue({
				code: 'custom',
				message: 'meeting_id cannot be combined with governing_body or meeting_format',
			});
		}
		if (!hasMeeting && !hasFullShape) {
			context.addIssue({
				code: 'custom',
				message: 'Provide either meeting_id or both governing_body and meeting_format',
			});
		}
	});
