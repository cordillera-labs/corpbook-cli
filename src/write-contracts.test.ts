/**
 * The CLI commands that send a body the shared contracts state, held against
 * `@corpbook/contracts`. Each domain group the migration moves
 * adds its commands to the table below.
 *
 *   identity:  each command's schema IS the `WRITE_CONTRACTS` body, or a layer
 *              over it that adds refinements only. A command that takes one
 *              branch of a union body (a director, officer or member create)
 *              uses that branch, or a refinement-only layer over it. A schema
 *              defined locally fails;
 *   route:     each command sends to the contract's method and path, through
 *              the real commander program with a stubbed `fetch`;
 *   samples:   the body each command sends from the full and the required-only
 *              sample parses with the contract body;
 *   omissions: each contract field a command has no option for appears in the
 *              command's omission list with a reason, or in its fixed list
 *              when the command sets the value itself, and the lists name no
 *              field the contract lacks. A command on a conditionally
 *              session-gated method omits every field of the gated branch.
 *              Each branch of a union body is taken by a command or named,
 *              with a reason, as one no command takes. A contract no command
 *              sends is listed with its reason;
 *   grants:    a command whose route needs the `send` grant or an
 *              account-wide key says so in its description;
 *   body-less: each command that sends no JSON body names its
 *              `BODYLESS_WRITES` entry, and sends that entry's method, path
 *              and request kind;
 *   coverage:  every leaf command sends a contract, names a body-less write,
 *              or is listed as a read, so a new write command cannot skip
 *              this file.
 */

import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { z } from 'zod';
import {
  BODYLESS_WRITES,
  WRITE_CONTRACTS,
  type BodylessWriteName,
  type WriteContractName,
  type WriteRoute,
} from '@corpbook/contracts/write-routes';
import { AGENDA_ITEM_SAMPLES, WRITE_CONTRACT_SAMPLES, type WriteContractSample } from '@corpbook/contracts/testing/samples';
import { ADDRESS_COUNTRY_CODES } from '@corpbook/contracts/vocabularies/address-countries';
import { DOC_TYPES } from '@corpbook/contracts/vocabularies/document-types';
import { TEMPLATE_JURISDICTION_CODES } from '@corpbook/contracts/vocabularies/governance';
import { buildProgram } from './index.js';
import { envelopeOf, routeSampleFor, contentTypeOf } from './response-stubs.js';
import { EXIT } from './errors.js';
import {
  addDirectorSchema,
  addressCreateSchema,
  agmHistoryCreateSchema,
  complianceContactCreateSchema,
  complianceContactUpdateSchema,
  questionnaireSendSchema,
  reminderCompleteSchema,
  reminderCompletionUpdateSchema,
  reminderPreferencesSchema,
  reminderSnoozeSchema,
  transparencyCreateSchema,
  transparencyUpdateSchema,
  addressUpdateSchema,
  agendaTemplateCreateSchema,
  assignDocumentTagSchema,
  attendeeCreateSchema,
  companyAddressAssignmentsSchema,
  companyCreateSchema,
  companySettingsUpdateSchema,
  companyUpdateSchema,
  createAuthoredDocumentSchema,
  feedbackCommentCreateSchema,
  feedbackCreateSchema,
  createShareholderSchema,
  dataRoomAddDocumentSchema,
  dataRoomAddExportSchema,
  dataRoomAddRecordViewSchema,
  dataRoomPackageCreateSchema,
  governanceActionCreateSchema,
  meetingCreateSchema,
  meetingUpdateSchema,
  memberCreateSchema,
  memberUpdateSchema,
  membershipClassCreateSchema,
  membershipClassUpdateSchema,
  noticeSendSchema,
  officerCorrectionSchema,
  officerExistingSchema,
  officerNewSchema,
  patchDocumentSchema,
  personAddressAssignmentsSchema,
  personUpdateSchema,
  recordApprovalLinkSchema,
  redeemShareSchema,
  saveAgendaSchema,
  shareClassCreateSchema,
  shareClassUpdateSchema,
  issueShareSchema,
  tagCreateSchema,
  tagUpdateSchema,
  transferShareSchema,
  correctDirectorSchema,
  resignDirectorSchema,
  restoreDirectorSchema,
  undoDirectorEntrySchema,
  updateOfficerSchema,
} from './schemas.js';

// ---------------------------------------------------------------------------
// Identity: the schema is the contract body, or a refinement-only layer over it
// ---------------------------------------------------------------------------

type SchemaInternals = {
  parent?: unknown;
  def: Record<string, unknown> & { checks?: { _zod: { def: { check: string } } }[] };
};

function internalsOf(schema: unknown): SchemaInternals {
  return (schema as { _zod: SchemaInternals })._zod;
}

/**
 * Zod 4.6.6 may clone an object's shape map while adding refinements.
 * Requiring the map object itself to be identical rejects a refinement-only
 * clone. Instead compare the actual fields by identity: a replaced, added or
 * removed field must still fail. Provenance is separately checked by following
 * `_zod.parent` back to the original contract schema.
 */
function sameShapeFields(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || a === null || Array.isArray(a) ||
      typeof b !== 'object' || b === null || Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const fields = Object.keys(left);
  return fields.length === Object.keys(right).length &&
    fields.every((field) => Object.hasOwn(right, field) && left[field] === right[field]);
}

/**
 * The reasons `schema` is neither `body` nor a layer over it. A layer is a
 * clone of `body`, or of a clone, whose definition holds the very same field
 * objects (`element`, `catchall`) or the same `shape` fields and adds
 * checks of the `custom` kind only. Zod 4 records `_zod.parent` on
 * `.max()`, `.min()`, `.strict()` and `.refine()` alike, so the parent link
 * alone proves nothing: the definition and added checks distinguish a
 * refinement from a narrowing.
 */
function layerProblems(schema: unknown, body: unknown): string[] {
  if (schema === body) return [];
  const bodyDefinition = internalsOf(body).def;
  let current: unknown = schema;
  for (let depth = 0; depth < 20; depth++) {
    if (current === body) return [];
    const { parent, def } = internalsOf(current);
    const changedKeys = [...new Set([...Object.keys(def), ...Object.keys(bodyDefinition)])].filter(
      (key) => key !== 'checks' && (key === 'shape'
        ? !sameShapeFields(def[key], bodyDefinition[key])
        : def[key] !== bodyDefinition[key]),
    );
    if (changedKeys.length > 0) return [`its definition changes ${changedKeys.join(', ')}`];
    const bodyChecks = bodyDefinition.checks ?? [];
    const addedChecks = (def.checks ?? []).slice(bodyChecks.length);
    const narrowing = addedChecks.filter((check) => check._zod.def.check !== 'custom');
    if (narrowing.length > 0) return [`it adds the check ${narrowing.map((check) => check._zod.def.check).join(', ')}`];
    if (parent === undefined) return ['it is not a clone of the contract body'];
    current = parent;
  }
  return ['its parent chain is too deep'];
}

describe('layerProblems', () => {
  const body = z.object({ city: z.string().min(1), line1: z.string() }).strict();
  const list = z.array(z.object({ purpose: z.string() })).min(1);

  it('accepts the body itself', () => {
    expect(layerProblems(body, body)).toEqual([]);
  });

  it('accepts a layer that adds refinements, one or several', () => {
    const layer = body.refine((value) => Object.keys(value).length > 0, 'one').refine(() => true, 'two');
    expect(layer, 'precondition: a refinement is a new schema').not.toBe(body);
    expect(layerProblems(layer, body)).toEqual([]);
    expect(layerProblems(list.superRefine(() => undefined), list)).toEqual([]);
    // Zod may copy the shape map for a refinement, not the field schemas.
    const cloned = body.refine(() => true);
    expect(sameShapeFields(internalsOf(cloned).def.shape, internalsOf(body).def.shape)).toBe(true);
  });

  it('finds a schema defined locally, even over the same fields', () => {
    expect(layerProblems(z.object({ city: z.string().min(1), line1: z.string() }).strict(), body)).not.toEqual([]);
    expect(layerProblems(z.object(body.shape).strict(), body)).not.toEqual([]);
  });

  it('finds a layer that narrows the body', () => {
    expect(layerProblems(list.max(2), list), 'a list bound').toEqual(['it adds the check max_length']);
    expect(layerProblems(body.extend({ city: z.string() }), body), 'a redefined field').not.toEqual([]);
    expect(sameShapeFields({ city: body.shape.city, line1: body.shape.line1 },
      { city: z.string(), line1: body.shape.line1 }), 'changed field schema identity').toBe(false);
    expect(sameShapeFields({ city: body.shape.city }, body.shape), 'removed field').toBe(false);
    expect(sameShapeFields({ ...body.shape, extra: z.string() }, body.shape), 'added field').toBe(false);
    expect(layerProblems(body.pick({ city: true }), body), 'a dropped field').not.toEqual([]);
    expect(layerProblems(z.object(body.shape), body), 'a loosened catchall').not.toEqual([]);
  });

  it('finds a narrowing that a refinement follows', () => {
    expect(layerProblems(list.max(2).refine(() => true), list)).not.toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The commands
// ---------------------------------------------------------------------------

const COMPANY_ID = 'c1';
const PERSON_ID = '33333333-3333-4333-8333-333333333333';
const ADDRESS_ID = '11111111-1111-4111-8111-111111111111';
const DIRECTOR_ID = '55555555-5555-4555-8555-555555555555';
const FEEDBACK_REPORT_ID = '3d4e5f60-7182-4a3b-8c4d-5e6f70819243';
const DIRECTOR_EVENT_ID = '56565656-5656-4656-8656-565656565656';
const OFFICER_ID = '66666666-6666-4666-8666-666666666666';
const ENTRY_ID = '77777777-7777-4777-8777-777777777777';
const CLASS_ID = '88888888-8888-4888-8888-888888888888';
const DOCUMENT_ID = '99999999-9999-4999-8999-999999999999';
const TAG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PACKAGE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MEETING_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CONTACT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const REMINDER_CODE = 'annual_return';

type CommandEntry = {
  /** The command as typed, without options. */
  argv: string[];
  contract: WriteContractName;
  /** The CLI schema export the command validates with, and its name. */
  schema: z.ZodType;
  schemaName: string;
  /** The module under `src/commands/` that registers the command. */
  module: string;
  /** The command path when the table key differs: a command that sends to two routes holds one row per route. */
  commandPath?: string;
  /** The values the route-id placeholders take. */
  pathValues: Record<string, string>;
  /** Contract field -> the command option that sets it. Absent for a list body. */
  options?: Record<string, string>;
  /**
   * Two contract fields one option carries together, written `first:second`: the approval's `--record <type>:<id>`
   * sets `resource_type` and `resource_id`. Both fields name the option in `options`.
   */
  composed?: { option: string; fields: readonly [string, string] };
  /** Contract fields the command has no option for, each with its reason. */
  omitted: Record<string, string>;
  /**
   * A field whose option the command denies beside another field's option, keyed by the field it gives way to. A sample
   * that names both builds its arguments from the other field alone, and the body it expects leaves this field out.
   */
  exclusive?: Record<string, string>;
  /** For a union body: the branch the command sends, and so the object the fields below are held against. */
  branch?: string;
  /** Contract fields the command sets itself, with the value it always sends (the branch `mode`, a resignation's flag). */
  fixed?: Record<string, unknown>;
  /** For a union body: the other branches no command takes, each with its reason. */
  unexposedBranches?: Record<string, string>;
  /** On a conditionally session-gated method: the fields that take the gated branch. */
  gatedBranchFields?: string[];
  /** For a list body: the `purpose` values the command can send, from the options it takes. */
  purposesFrom?: (argv: string[]) => string[];
};

const COMMANDS: Record<string, CommandEntry> = {
  'people individuals addresses create': {
    argv: ['people', 'individuals', 'addresses', '--company', COMPANY_ID, 'create'],
    contract: 'addressCreate',
    schema: addressCreateSchema,
    schemaName: 'addressCreateSchema',
    module: 'registry',
    pathValues: { id: COMPANY_ID },
    options: {
      label: '--label',
      line1: '--line1',
      line2: '--line2',
      city: '--city',
      province: '--province',
      postal_code: '--postal-code',
      country: '--country',
    },
    omitted: {},
  },
  'people individuals addresses update': {
    argv: ['people', 'individuals', 'addresses', '--company', COMPANY_ID, 'update', ADDRESS_ID],
    contract: 'addressUpdate',
    schema: addressUpdateSchema,
    schemaName: 'addressUpdateSchema',
    module: 'registry',
    pathValues: { id: COMPANY_ID, addressId: ADDRESS_ID },
    options: {
      label: '--label',
      line1: '--line1',
      line2: '--line2',
      city: '--city',
      province: '--province',
      postal_code: '--postal-code',
      country: '--country',
    },
    omitted: {},
  },
  'people individuals addresses assign': {
    argv: ['people', 'individuals', 'addresses', '--company', COMPANY_ID, 'assign', PERSON_ID],
    contract: 'personAddressAssignments',
    schema: personAddressAssignmentsSchema,
    schemaName: 'personAddressAssignmentsSchema',
    module: 'registry',
    pathValues: { id: COMPANY_ID, personId: PERSON_ID },
    omitted: {},
  },
  'people individuals addresses assign-office': {
    argv: ['people', 'individuals', 'addresses', '--company', COMPANY_ID, 'assign-office'],
    contract: 'companyAddressAssignments',
    schema: companyAddressAssignmentsSchema,
    schemaName: 'companyAddressAssignmentsSchema',
    module: 'registry',
    pathValues: { id: COMPANY_ID },
    omitted: {},
  },
  'people individuals update': {
    argv: ['people', 'individuals', '--company', COMPANY_ID, 'update', PERSON_ID],
    contract: 'personUpdate',
    schema: personUpdateSchema,
    schemaName: 'personUpdateSchema',
    module: 'registry',
    pathValues: { id: COMPANY_ID, personId: PERSON_ID },
    options: {
      full_name: '--name',
      email: '--email',
      canadian_resident: '--canadian-resident',
      is_canadian_citizen_or_pr: '--citizen-or-pr',
      citizenships: '--citizenships',
    },
    omitted: {},
  },
  'feedback comment': {
    argv: ['feedback', 'comment', FEEDBACK_REPORT_ID],
    contract: 'feedbackCommentCreate',
    schema: feedbackCommentCreateSchema,
    schemaName: 'feedbackCommentCreateSchema',
    module: 'feedback',
    pathValues: { reportId: FEEDBACK_REPORT_ID },
    options: { body: '--body' },
    omitted: {},
  },
  'feedback submit': {
    argv: ['feedback', 'submit'],
    contract: 'feedbackCreate',
    schema: feedbackCreateSchema,
    schemaName: 'feedbackCreateSchema',
    module: 'feedback',
    pathValues: {},
    options: {
      kind: '--kind',
      title: '--title',
      body: '--body',
      severity: '--severity',
      company_id: '--company',
    },
    omitted: {
      page_path: 'A terminal has no page: the web form sends the page the person came from.',
    },
  },
  'companies create': {
    argv: ['companies', 'create'],
    contract: 'companyCreate',
    schema: companyCreateSchema,
    schemaName: 'companyCreateSchema',
    module: 'companies',
    pathValues: {},
    options: {
      name: '--name',
      incorporation_country: '--country',
      incorporation_subdivision: '--subdivision',
      corporation_number: '--corporation-number',
      incorporation_date: '--incorporation-date',
      fiscal_year_end_month: '--fiscal-year-end-month',
      business_number: '--business-number',
      entity_term: '--entity-term',
      corporation_type: '--type',
      nuans_reference: '--nuans-reference',
    },
    omitted: {
      jurisdiction: 'Deprecated; the server derives the jurisdiction from the country and subdivision.',
      time_zone: 'A created company takes the unconfirmed province default, and an owner confirms it in the settings tab.',
    },
  },
  // `--entity-term` is a company setting: the command sends it to the settings route, in a request of its own.
  // The two rows below hold one route each.
  'overview update': {
    argv: ['overview', 'update', COMPANY_ID],
    contract: 'companyUpdate',
    schema: companyUpdateSchema,
    schemaName: 'companyUpdateSchema',
    module: 'companies',
    pathValues: { id: COMPANY_ID },
    options: {
      name: '--name',
      corporation_number: '--corporation-number',
      incorporation_date: '--incorporation-date',
      fiscal_year_end_month: '--fiscal-year-end-month',
      business_number: '--business-number',
      nuans_reference: '--nuans-reference',
    },
    omitted: {
      corporation_type: 'Statute-driving: the route admits a change to it from a signed-in session only, and an API key receives 403.',
      incorporation_country: 'Statute-driving: the route admits a change to it from a signed-in session only, and an API key receives 403.',
      incorporation_subdivision: 'Statute-driving: the route admits a change to it from a signed-in session only, and an API key receives 403.',
      jurisdiction: 'Deprecated; the column was dropped by migration 133, and the route ignores it.',
    },
    gatedBranchFields: ['corporation_type', 'incorporation_country', 'incorporation_subdivision'],
  },
  'overview update (settings)': {
    commandPath: 'overview update',
    argv: ['overview', 'update', COMPANY_ID],
    contract: 'companySettingsUpdate',
    schema: companySettingsUpdateSchema,
    schemaName: 'companySettingsUpdateSchema',
    module: 'companies',
    pathValues: { id: COMPANY_ID },
    options: { entity_term: '--entity-term' },
    omitted: {
      time_zone: 'A zone change is session-only (D10 of the viewer-today and company-zone plan), so the command leaves it out.',
    },
    gatedBranchFields: ['time_zone'],
  },
  'people directors add': {
    argv: ['people', 'directors', '--company', COMPANY_ID, 'add'],
    contract: 'directorCreate',
    branch: 'new',
    schema: addDirectorSchema,
    schemaName: 'addDirectorSchema',
    module: 'directors',
    pathValues: { id: COMPANY_ID },
    options: {
      full_name: '--name',
      email: '--email',
      canadian_resident: '--canadian-resident',
      is_canadian_citizen_or_pr: '--citizen-or-pr',
      citizenships: '--citizenships',
      mailing_address_id: '--mailing-address',
      delivery_address_id: '--delivery-address',
      appointed_date: '--appointed-date',
    },
    fixed: { mode: 'new' },
    omitted: {},
    unexposedBranches: { existing: 'No command appoints an existing person as a director; `directors add` creates the person.' },
  },
  'people directors resign': {
    argv: ['people', 'directors', '--company', COMPANY_ID, 'resign', DIRECTOR_ID],
    contract: 'directorResign',
    schema: resignDirectorSchema,
    schemaName: 'resignDirectorSchema',
    module: 'directors',
    pathValues: { id: COMPANY_ID, directorId: DIRECTOR_ID },
    options: { resigned_date: '--date' },
    omitted: {},
  },
  'people directors correct': {
    argv: ['people', 'directors', '--company', COMPANY_ID, 'correct', DIRECTOR_ID],
    contract: 'directorCorrection',
    schema: correctDirectorSchema,
    schemaName: 'correctDirectorSchema',
    module: 'directors',
    pathValues: { id: COMPANY_ID, directorId: DIRECTOR_ID },
    options: { event_id: '--event', effective_on: '--date', reason: '--reason' },
    omitted: {},
  },
  'people directors undo': {
    argv: ['people', 'directors', '--company', COMPANY_ID, 'undo', DIRECTOR_ID, DIRECTOR_EVENT_ID],
    contract: 'directorRetraction',
    schema: undoDirectorEntrySchema,
    schemaName: 'undoDirectorEntrySchema',
    module: 'directors',
    pathValues: { id: COMPANY_ID, directorId: DIRECTOR_ID, eventId: DIRECTOR_EVENT_ID },
    options: { reason: '--reason' },
    omitted: {},
  },
  'people directors restore': {
    argv: ['people', 'directors', '--company', COMPANY_ID, 'restore', DIRECTOR_ID],
    contract: 'directorRestore',
    schema: restoreDirectorSchema,
    schemaName: 'restoreDirectorSchema',
    module: 'directors',
    pathValues: { id: COMPANY_ID, directorId: DIRECTOR_ID },
    options: { reason: '--reason' },
    omitted: {},
  },
  'people officers add-existing': {
    argv: ['people', 'officers', '--company', COMPANY_ID, 'add-existing'],
    contract: 'officerCreate',
    branch: 'existing',
    schema: officerExistingSchema,
    schemaName: 'officerExistingSchema',
    module: 'officers',
    pathValues: { id: COMPANY_ID },
    options: {
      person_id: '--person',
      title: '--title',
      title_other: '--title-other',
      appointed_date: '--appointed-date',
    },
    fixed: { mode: 'existing' },
    omitted: {},
  },
  'people officers add-new': {
    argv: ['people', 'officers', '--company', COMPANY_ID, 'add-new'],
    contract: 'officerCreate',
    branch: 'new',
    schema: officerNewSchema,
    schemaName: 'officerNewSchema',
    module: 'officers',
    pathValues: { id: COMPANY_ID },
    options: {
      full_name: '--name',
      email: '--email',
      canadian_resident: '--canadian-resident',
      is_canadian_citizen_or_pr: '--citizen-or-pr',
      citizenships: '--citizenships',
      mailing_address_id: '--mailing-address',
      delivery_address_id: '--delivery-address',
      title: '--title',
      title_other: '--title-other',
      appointed_date: '--appointed-date',
    },
    fixed: { mode: 'new' },
    omitted: {},
  },
  'people officers resign': {
    argv: ['people', 'officers', '--company', COMPANY_ID, 'resign', OFFICER_ID],
    contract: 'officerResign',
    schema: updateOfficerSchema,
    schemaName: 'updateOfficerSchema',
    module: 'officers',
    pathValues: { id: COMPANY_ID, officerId: OFFICER_ID },
    options: { resigned_date: '--resigned-date' },
    fixed: { is_active: false },
    omitted: {},
  },
  'people officers update': {
    argv: ['people', 'officers', '--company', COMPANY_ID, 'update', OFFICER_ID],
    contract: 'officerCorrection',
    schema: officerCorrectionSchema,
    schemaName: 'officerCorrectionSchema',
    module: 'officers',
    pathValues: { id: COMPANY_ID, officerId: OFFICER_ID },
    options: { title: '--title', title_other: '--title-other', appointed_date: '--appointed-date' },
    omitted: {},
  },
  'people shareholders create': {
    argv: ['people', 'shareholders', '--company', COMPANY_ID, 'create'],
    contract: 'shareholderCreate',
    schema: createShareholderSchema,
    schemaName: 'createShareholderSchema',
    module: 'equity',
    pathValues: { id: COMPANY_ID },
    options: {
      full_name: '--name',
      email: '--email',
      mailing_address_id: '--mailing-address',
      delivery_address_id: '--delivery-address',
    },
    omitted: {},
  },
  'shares classes create': {
    argv: ['shares', 'classes', '--company', COMPANY_ID, 'create'],
    contract: 'shareClassCreate',
    schema: shareClassCreateSchema,
    schemaName: 'shareClassCreateSchema',
    module: 'equity',
    pathValues: { id: COMPANY_ID },
    options: {
      name: '--name',
      share_type: '--share-type',
      voting_rights: '--voting',
      par_value: '--par-value',
      authorized_shares: '--authorized-shares',
      dividend_cumulative: '--dividend-cumulative',
      dividend_participating: '--dividend-participating',
      liquidation_priority: '--liquidation-priority',
      converts_to_class_id: '--converts-to-class',
      conversion_ratio: '--conversion-ratio',
    },
    omitted: {},
  },
  'shares classes update': {
    argv: ['shares', 'classes', '--company', COMPANY_ID, 'update', CLASS_ID],
    contract: 'shareClassUpdate',
    schema: shareClassUpdateSchema,
    schemaName: 'shareClassUpdateSchema',
    module: 'equity',
    pathValues: { id: COMPANY_ID, classId: CLASS_ID },
    options: {
      name: '--name',
      share_type: '--share-type',
      voting_rights: '--voting',
      par_value: '--par-value',
      authorized_shares: '--authorized-shares',
      dividend_cumulative: '--dividend-cumulative',
      dividend_participating: '--dividend-participating',
      liquidation_priority: '--liquidation-priority',
      converts_to_class_id: '--converts-to-class',
      conversion_ratio: '--conversion-ratio',
    },
    omitted: {},
  },
  'shares issue': {
    argv: ['shares', '--company', COMPANY_ID, 'issue'],
    contract: 'shareIssue',
    schema: issueShareSchema,
    schemaName: 'issueShareSchema',
    module: 'equity',
    pathValues: { id: COMPANY_ID },
    options: {
      person_id: '--person',
      share_class_id: '--share-class',
      num_shares: '--num-shares',
      certificate_number: '--certificate-number',
      acquired_date: '--acquired-date',
      consideration_amount: '--consideration-amount',
      consideration_type: '--consideration-type',
    },
    omitted: {},
  },
  'shares transfer': {
    argv: ['shares', '--company', COMPANY_ID, 'transfer'],
    contract: 'shareTransfer',
    schema: transferShareSchema,
    schemaName: 'transferShareSchema',
    module: 'equity',
    pathValues: { id: COMPANY_ID },
    options: {
      to_person_id: '--to-person',
      sources: '--source',
      certificate_number: '--certificate-number',
      transaction_date: '--transaction-date',
      consideration_amount: '--consideration-amount',
      consideration_type: '--consideration-type',
    },
    omitted: {},
  },
  'shares redeem': {
    argv: ['shares', '--company', COMPANY_ID, 'redeem'],
    contract: 'shareRedeem',
    schema: redeemShareSchema,
    schemaName: 'redeemShareSchema',
    module: 'equity',
    pathValues: { id: COMPANY_ID },
    options: {
      person_id: '--person',
      sources: '--source',
      transaction_date: '--transaction-date',
      consideration_amount: '--consideration-amount',
      consideration_type: '--consideration-type',
    },
    omitted: {},
  },
  'documents create': {
    argv: ['documents', '--company', COMPANY_ID, 'create'],
    contract: 'documentCreate',
    schema: createAuthoredDocumentSchema,
    schemaName: 'createAuthoredDocumentSchema',
    module: 'documents',
    pathValues: { id: COMPANY_ID },
    options: {
      title: '--title',
      doc_type: '--doc-type',
      status: '--status',
      current_markdown: '--markdown',
      event_date: '--event-date',
      metadata: '--metadata',
      change_summary: '--change-summary',
    },
    omitted: { origin: 'The route records an authored document whether or not the body names the origin.' },
  },
  'documents update': {
    argv: ['documents', '--company', COMPANY_ID, 'update', DOCUMENT_ID],
    contract: 'documentUpdate',
    schema: patchDocumentSchema,
    schemaName: 'patchDocumentSchema',
    module: 'documents',
    pathValues: { id: COMPANY_ID, docId: DOCUMENT_ID },
    options: {
      title: '--title',
      doc_type: '--doc-type',
      status: '--status',
      current_markdown: '--markdown',
      event_date: '--event-date',
      metadata: '--metadata',
      change_summary: '--change-summary',
    },
    omitted: {},
  },
  'documents tag': {
    argv: ['documents', '--company', COMPANY_ID, 'tag', DOCUMENT_ID],
    contract: 'documentTagAssign',
    schema: assignDocumentTagSchema,
    schemaName: 'assignDocumentTagSchema',
    module: 'documents',
    pathValues: { id: COMPANY_ID, docId: DOCUMENT_ID },
    options: { tag_id: '--tag-id' },
    omitted: {},
  },
  'documents tags create': {
    argv: ['documents', 'tags', '--company', COMPANY_ID, 'create'],
    contract: 'tagCreate',
    schema: tagCreateSchema,
    schemaName: 'tagCreateSchema',
    module: 'documents',
    pathValues: { id: COMPANY_ID },
    options: { name: '--name', parent_path: '--parent-path' },
    omitted: {},
  },
  'documents tags rename': {
    argv: ['documents', 'tags', '--company', COMPANY_ID, 'rename', TAG_ID],
    contract: 'tagUpdate',
    schema: tagUpdateSchema,
    schemaName: 'tagUpdateSchema',
    module: 'documents',
    pathValues: { id: COMPANY_ID, tagId: TAG_ID },
    options: { name: '--name', parent_path: '--parent-path' },
    omitted: {},
  },
  'governance approvals link': {
    argv: ['governance', 'approvals', 'link', '--company', COMPANY_ID],
    contract: 'recordApprovalLink',
    schema: recordApprovalLinkSchema,
    schemaName: 'recordApprovalLinkSchema',
    module: 'governance',
    pathValues: { id: COMPANY_ID },
    options: { resource_type: '--record', resource_id: '--record', document_id: '--approved-by' },
    composed: { option: '--record', fields: ['resource_type', 'resource_id'] },
    omitted: {},
  },
  'data-room packages create': {
    argv: ['data-room', 'packages', 'create', COMPANY_ID],
    contract: 'dataRoomPackageCreate',
    schema: dataRoomPackageCreateSchema,
    schemaName: 'dataRoomPackageCreateSchema',
    module: 'data-room',
    pathValues: { id: COMPANY_ID },
    options: { name: '--name', purpose: '--purpose', description: '--description', preset_key: '--preset' },
    omitted: {},
  },
  'data-room documents add': {
    argv: ['data-room', 'documents', 'add', COMPANY_ID, PACKAGE_ID],
    contract: 'dataRoomDocumentAdd',
    schema: dataRoomAddDocumentSchema,
    schemaName: 'dataRoomAddDocumentSchema',
    module: 'data-room',
    pathValues: { id: COMPANY_ID, packageId: PACKAGE_ID },
    options: {
      document_id: '--document-id',
      slot_key: '--slot-key',
      sort_order: '--sort-order',
      pinned_file_id: '--pinned-file-id',
    },
    omitted: {},
  },
  'data-room exports add': {
    argv: ['data-room', 'exports', 'add', COMPANY_ID, PACKAGE_ID],
    contract: 'dataRoomExportAdd',
    schema: dataRoomAddExportSchema,
    schemaName: 'dataRoomAddExportSchema',
    module: 'data-room',
    pathValues: { id: COMPANY_ID, packageId: PACKAGE_ID },
    options: { export_type: '--export-type', meeting_id: '--meeting-id', sort_order: '--sort-order' },
    omitted: {},
  },
  'data-room record-views add': {
    argv: ['data-room', 'record-views', 'add', COMPANY_ID, PACKAGE_ID],
    contract: 'dataRoomRecordViewAdd',
    schema: dataRoomAddRecordViewSchema,
    schemaName: 'dataRoomAddRecordViewSchema',
    module: 'data-room',
    pathValues: { id: COMPANY_ID, packageId: PACKAGE_ID },
    options: { record_scope: '--record-scope', sort_order: '--sort-order' },
    omitted: {},
  },
  'people members add': {
    argv: ['people', 'members', '--company', COMPANY_ID, 'add'],
    contract: 'memberCreate',
    branch: 'existing',
    schema: memberCreateSchema,
    schemaName: 'memberCreateSchema',
    module: 'registry',
    pathValues: { id: COMPANY_ID },
    options: {
      person_id: '--person',
      membership_class_id: '--class-id',
      membership_class: '--membership-class',
      admission_date: '--admission-date',
      notes: '--notes',
    },
    omitted: { mode: 'Optional: the route reads an absent mode as an existing person, so the command sends none.' },
    unexposedBranches: { new: 'No command admits a new person; `members add` admits a person already on the list.' },
  },
  'people members cease': {
    argv: ['people', 'members', '--company', COMPANY_ID, 'cease', ENTRY_ID],
    contract: 'memberUpdate',
    schema: memberUpdateSchema,
    schemaName: 'memberUpdateSchema',
    module: 'registry',
    pathValues: { id: COMPANY_ID, entryId: ENTRY_ID },
    options: {
      membership_class_id: '--class-id',
      membership_class: '--membership-class',
      cessation_date: '--cessation-date',
      cessation_reason: '--cessation-reason',
      notes: '--notes',
    },
    omitted: {},
  },
  'people members classes add': {
    argv: ['people', 'members', '--company', COMPANY_ID, 'classes', 'add'],
    contract: 'membershipClassCreate',
    schema: membershipClassCreateSchema,
    schemaName: 'membershipClassCreateSchema',
    module: 'registry',
    pathValues: { id: COMPANY_ID },
    options: { name: '--name', description: '--description', voting_rights: '--voting' },
    omitted: {},
  },
  'people members classes update': {
    argv: ['people', 'members', '--company', COMPANY_ID, 'classes', 'update', CLASS_ID],
    contract: 'membershipClassUpdate',
    schema: membershipClassUpdateSchema,
    schemaName: 'membershipClassUpdateSchema',
    module: 'registry',
    pathValues: { id: COMPANY_ID, classId: CLASS_ID },
    options: { name: '--name', description: '--description', voting_rights: '--voting', is_active: '--active' },
    omitted: {},
  },
  'governance meetings create': {
    argv: ['governance', 'meetings', '--company', COMPANY_ID, 'create'],
    contract: 'meetingCreate',
    schema: meetingCreateSchema,
    schemaName: 'meetingCreateSchema',
    module: 'meetings',
    pathValues: { id: COMPANY_ID },
    options: {
      governing_body: '--governing-body',
      meeting_format: '--format',
      meeting_date: '--date',
      meeting_start_time: '--start-time',
      meeting_starts_at: '--starts-at',
      meeting_timezone: '--timezone',
      location: '--location',
      attendance_mode: '--attendance',
      meeting_link: '--meeting-link',
      status: '--status',
      agenda_id: '--agenda-id',
      minutes_id: '--minutes-id',
      transcript_id: '--transcript-id',
      completion_resolution_id: '--completion-resolution-id',
      create_placeholders: '--create-placeholders',
      agenda_items: '--agenda-items',
      virtual: '--virtual',
      record_flow: '--record-flow',
      has_recording: '--has-recording',
    },
    omitted: {},
    exclusive: { meeting_starts_at: 'meeting_start_time' },
  },
  'governance meetings update': {
    argv: ['governance', 'meetings', '--company', COMPANY_ID, 'update', MEETING_ID],
    contract: 'meetingUpdate',
    schema: meetingUpdateSchema,
    schemaName: 'meetingUpdateSchema',
    module: 'meetings',
    pathValues: { id: COMPANY_ID, meetingId: MEETING_ID },
    options: {
      governing_body: '--governing-body',
      meeting_format: '--format',
      meeting_date: '--date',
      meeting_start_time: '--start-time',
      meeting_starts_at: '--starts-at',
      meeting_timezone: '--timezone',
      location: '--location',
      attendance_mode: '--attendance',
      meeting_link: '--meeting-link',
      status: '--status',
      agenda_id: '--agenda-id',
      minutes_id: '--minutes-id',
      transcript_id: '--transcript-id',
      completion_resolution_id: '--completion-resolution-id',
      create_placeholders: '--create-placeholders',
      agenda_items: '--agenda-items',
      virtual: '--virtual',
      record_flow: '--record-flow',
      has_recording: '--has-recording',
    },
    omitted: {
      expected_links: 'The command replaces a link without a condition; the web pages and the MCP tool state the link that they expect.',
    },
    exclusive: { meeting_starts_at: 'meeting_start_time' },
  },
  'governance meetings set-agenda': {
    argv: ['governance', 'meetings', '--company', COMPANY_ID, 'set-agenda', MEETING_ID],
    contract: 'meetingAgendaSave',
    schema: saveAgendaSchema,
    schemaName: 'saveAgendaSchema',
    module: 'meetings',
    pathValues: { id: COMPANY_ID, meetingId: MEETING_ID },
    options: {
      agenda_items: '--agenda-items',
      doc_id: '--doc-id',
      title: '--title',
      markdown: '--markdown',
      metadata: '--metadata',
      doc_type: '--doc-type',
      event_date: '--event-date',
    },
    omitted: {},
  },
  'governance meetings add-attendee': {
    argv: ['governance', 'meetings', '--company', COMPANY_ID, 'add-attendee', MEETING_ID],
    contract: 'meetingAttendeeAdd',
    branch: 'single',
    schema: attendeeCreateSchema,
    schemaName: 'attendeeCreateSchema',
    module: 'meetings',
    pathValues: { id: COMPANY_ID, meetingId: MEETING_ID },
    options: { name: '--name', role: '--role', person_id: '--person' },
    omitted: {},
    unexposedBranches: { batch: 'No command adds several attendees in one request; `meetings add-attendee` adds one.' },
  },
  'governance meetings issue-notice': {
    argv: ['governance', 'meetings', '--company', COMPANY_ID, 'issue-notice', MEETING_ID],
    contract: 'meetingNoticeSend',
    schema: noticeSendSchema,
    schemaName: 'noticeSendSchema',
    module: 'meetings',
    pathValues: { id: COMPANY_ID, meetingId: MEETING_ID },
    options: { recipients: '--recipients', include_agenda: '--include-agenda' },
    omitted: {},
  },
  'governance templates create-action': {
    argv: ['governance', 'templates', '--company', COMPANY_ID, 'create-action'],
    contract: 'governanceActionCreate',
    schema: governanceActionCreateSchema,
    schemaName: 'governanceActionCreateSchema',
    module: 'governance',
    pathValues: { id: COMPANY_ID },
    options: {
      template_key: '--template-key',
      jurisdiction: '--jurisdiction',
      language: '--language',
      governing_body: '--governing-body',
      label: '--label',
      description: '--description',
      default_threshold_key: '--default-threshold-key',
      form_fields: '--form-fields',
      body_template: '--body-template',
      agenda_label_template: '--agenda-label-template',
    },
    omitted: {},
  },
  'governance templates create-agenda': {
    argv: ['governance', 'templates', '--company', COMPANY_ID, 'create-agenda'],
    contract: 'agendaTemplateCreate',
    schema: agendaTemplateCreateSchema,
    schemaName: 'agendaTemplateCreateSchema',
    module: 'governance',
    pathValues: { id: COMPANY_ID },
    options: {
      template_key: '--template-key',
      jurisdiction: '--jurisdiction',
      language: '--language',
      governing_body: '--governing-body',
      meeting_format: '--meeting-format',
      label: '--label',
      description: '--description',
      items: '--items',
    },
    omitted: {},
  },
  'beneficial-ownership add': {
    argv: ['beneficial-ownership', '--company', COMPANY_ID, 'add'],
    contract: 'transparencyEntryCreate',
    schema: transparencyCreateSchema,
    schemaName: 'transparencyCreateSchema',
    module: 'transparency',
    pathValues: { id: COMPANY_ID },
    options: {
      person_id: '--person',
      date_became_significant: '--date-significant',
      significance_reason: '--reason',
      missing_info_description: '--missing-info',
      capacity_to_manage_affairs: '--capacity-to-manage',
      address_for_service: '--address-for-service',
      update_steps_taken: '--update-steps',
    },
    omitted: {},
  },
  'beneficial-ownership update': {
    argv: ['beneficial-ownership', '--company', COMPANY_ID, 'update', ENTRY_ID],
    contract: 'transparencyEntryUpdate',
    schema: transparencyUpdateSchema,
    schemaName: 'transparencyUpdateSchema',
    module: 'transparency',
    pathValues: { id: COMPANY_ID, entryId: ENTRY_ID },
    options: {
      date_became_significant: '--date-significant',
      date_ceased_significant: '--date-ceased',
      significance_reason: '--reason',
      missing_info_description: '--missing-info',
      capacity_to_manage_affairs: '--capacity-to-manage',
      address_for_service: '--address-for-service',
      update_steps_taken: '--update-steps',
      last_verified_date: '--last-verified',
    },
    omitted: {},
  },
  'beneficial-ownership send-questionnaire': {
    argv: ['beneficial-ownership', '--company', COMPANY_ID, 'send-questionnaire'],
    contract: 'transparencyQuestionnaireSend',
    schema: questionnaireSendSchema,
    schemaName: 'questionnaireSendSchema',
    module: 'transparency',
    pathValues: { id: COMPANY_ID },
    options: { person_id: '--person', sent_to_email: '--email', attach_invitation: '--attach-invitation' },
    omitted: {},
  },
  'compliance recipients add': {
    argv: ['compliance', 'recipients', '--company', COMPANY_ID, 'add'],
    contract: 'complianceContactCreate',
    schema: complianceContactCreateSchema,
    schemaName: 'complianceContactCreateSchema',
    module: 'compliance',
    pathValues: { id: COMPANY_ID },
    options: {
      full_name: '--name',
      email: '--email',
      title: '--title',
      receives_core: '--receives-core',
      receives_proactive: '--receives-proactive',
      receives_marketing: '--receives-marketing',
      receives_account: '--receives-account',
    },
    omitted: {},
  },
  'compliance recipients update': {
    argv: ['compliance', 'recipients', '--company', COMPANY_ID, 'update', CONTACT_ID],
    contract: 'complianceContactUpdate',
    schema: complianceContactUpdateSchema,
    schemaName: 'complianceContactUpdateSchema',
    module: 'compliance',
    pathValues: { id: COMPANY_ID, contactId: CONTACT_ID },
    options: {
      full_name: '--name',
      email: '--email',
      title: '--title',
      receives_core: '--receives-core',
      receives_proactive: '--receives-proactive',
      receives_marketing: '--receives-marketing',
      receives_account: '--receives-account',
    },
    omitted: {
      is_active:
        'is_active false is the soft delete, which stays session-only as DELETE does; the command offers no deactivation.',
    },
    gatedBranchFields: ['is_active'],
  },
  'compliance agm-history add': {
    argv: ['compliance', 'agm-history', '--company', COMPANY_ID, 'add'],
    contract: 'agmHistoryCreate',
    schema: agmHistoryCreateSchema,
    schemaName: 'agmHistoryCreateSchema',
    module: 'compliance',
    pathValues: { id: COMPANY_ID },
    options: { agm_date: '--date', notes: '--notes' },
    omitted: {},
  },
  'compliance reminders complete': {
    argv: ['compliance', 'reminders', '--company', COMPANY_ID, 'complete', REMINDER_CODE],
    contract: 'reminderComplete',
    schema: reminderCompleteSchema,
    schemaName: 'reminderCompleteSchema',
    module: 'compliance',
    pathValues: { id: COMPANY_ID, code: REMINDER_CODE },
    options: { cycle_key: '--cycle-key', task_date: '--task-date', notes: '--notes' },
    omitted: {},
  },
  'compliance reminders update-completion': {
    argv: ['compliance', 'reminders', '--company', COMPANY_ID, 'update-completion', REMINDER_CODE],
    contract: 'reminderCompletionUpdate',
    schema: reminderCompletionUpdateSchema,
    schemaName: 'reminderCompletionUpdateSchema',
    module: 'compliance',
    pathValues: { id: COMPANY_ID, code: REMINDER_CODE },
    options: { task_date: '--task-date', notes: '--notes' },
    omitted: {},
  },
  'compliance reminders snooze': {
    argv: ['compliance', 'reminders', '--company', COMPANY_ID, 'snooze', REMINDER_CODE],
    contract: 'reminderSnooze',
    schema: reminderSnoozeSchema,
    schemaName: 'reminderSnoozeSchema',
    module: 'compliance',
    pathValues: { id: COMPANY_ID, code: REMINDER_CODE },
    options: { cycle_key: '--cycle-key', snoozed_until: '--until' },
    omitted: {},
  },
  'compliance reminders set-preferences': {
    argv: ['compliance', 'reminders', '--company', COMPANY_ID, 'set-preferences'],
    contract: 'reminderPreferencesUpdate',
    schema: reminderPreferencesSchema,
    schemaName: 'reminderPreferencesSchema',
    module: 'compliance',
    pathValues: { id: COMPANY_ID },
    options: {
      opt_out_marketing: '--opt-out-marketing',
      opt_out_proactive: '--opt-out-proactive',
      opt_out_core: '--opt-out-core',
    },
    omitted: {},
  },
};

const COMMAND_ENTRIES = Object.entries(COMMANDS);

/** Contracts no CLI command sends, each with its reason. */
const CONTRACTS_WITHOUT_A_COMMAND: Record<string, string> = {
  companySetupUpdate:
    'Skipping the setup wizard is a user action, so no agent surface sends it. The app route derives its schema from the contract.',
  meetingAttendeeUpdate: 'The CLI has no command that updates an attendee: it lists and adds attendees only.',
  governanceActionUpdate: 'The CLI has no command that updates a governance action.',
  resolutionTemplateCreate: 'The CLI lists resolution templates and has no command that creates one.',
  resolutionTemplateUpdate: 'The CLI has no command that updates a resolution template.',
  agendaTemplateUpdate: 'The CLI has no command that updates an agenda template.',
  proceduralItemCreate: 'The CLI has no procedural item command.',
  proceduralItemUpdate: 'The CLI has no procedural item command.',
  agmHistoryUpdate: 'The CLI has no command that updates an AGM history entry: it lists and adds entries only.',
};

/** The branches of each union body, in the order the contract lists them in its union where the order picks the branch. */
const UNION_BRANCHES: Record<string, readonly string[]> = {
  directorCreate: ['existing', 'new'],
  memberCreate: ['existing', 'new'],
  officerCreate: ['existing', 'new'],
  meetingAttendeeAdd: ['batch', 'single'],
};

/** The options of a union body, in the union's order. */
function unionOptions(body: unknown): { shape: Record<string, z.ZodType> }[] {
  const options = internalsOf(body).def.options;
  if (!Array.isArray(options)) throw new Error('the contract body is not a union');
  return options as { shape: Record<string, z.ZodType> }[];
}

/**
 * The object a command is held against: the contract body, or for a command
 * that takes one branch of a union body, the branch whose `mode` accepts the
 * branch name (the member's existing branch makes `mode` optional).
 */
function targetOf(entry: CommandEntry): z.ZodType & { shape?: Record<string, z.ZodType> } {
  const body = WRITE_CONTRACTS[entry.contract].body;
  if (entry.branch === undefined) return body;
  // A union with no `mode` names its branches by position: the attendee add is a batch, then a single attendee.
  if (entry.contract === 'meetingAttendeeAdd') {
    const position = UNION_BRANCHES.meetingAttendeeAdd?.indexOf(entry.branch) ?? -1;
    const option = unionOptions(body)[position];
    if (!option) throw new Error(`${entry.contract}: no ${entry.branch} branch`);
    return option as unknown as z.ZodType;
  }
  const matching = unionOptions(body).filter((option) => option.shape.mode?.safeParse(entry.branch).success);
  if (matching.length !== 1) throw new Error(`${entry.contract}: expected one branch for ${entry.branch}, found ${matching.length}`);
  return matching[0] as unknown as z.ZodType;
}

/** The samples the command builds its body from: the contract's, or its branch's. */
function samplesFor(entry: CommandEntry): { full: unknown; requiredOnly: unknown } {
  const samples: WriteContractSample = WRITE_CONTRACT_SAMPLES[entry.contract];
  if (entry.branch === undefined) return samples;
  const branchSamples = samples.branches?.[entry.branch];
  if (!branchSamples) throw new Error(`${entry.contract}: no ${entry.branch} samples`);
  return branchSamples;
}

/** The command names, split into the program's path: `addresses create` is `addresses` then `create`, and `data-room packages create` is three levels. */
function findCommand(commandName: string): ReturnType<typeof buildProgram> {
  let command: ReturnType<typeof buildProgram> | undefined = buildProgram();
  for (const name of commandName.split(' ')) {
    command = command?.commands.find((candidate) => candidate.name() === name);
  }
  if (!command) throw new Error(`no command ${commandName}`);
  return command;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

type SentRequest = { url: string; method: string; body: unknown };

/** The contract fields whose option takes a JSON value. */
const JSON_OPTION_FIELDS = new Set(['metadata', 'agenda_items', 'recipients', 'form_fields', 'items']);

/** The contract fields whose option is a flag, which takes no value. */
const FLAG_OPTION_FIELDS = new Set(['attach_invitation']);

describe('the write commands against @corpbook/contracts', () => {
  const originalFetch = globalThis.fetch;
  let stderrText: string;
  let sent: SentRequest[];
  let stderrSpy: ReturnType<typeof vi.spyOn>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_contract_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    stderrText = '';
    sent = [];
    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      stderrText += String(chunk);
      return true;
    });
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    globalThis.fetch = vi.fn(async (url: unknown, init?: RequestInit) => {
      sent.push({
        url: String(url),
        method: String(init?.method),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      return jsonResponse(envelopeOf(routeSampleFor(String(init?.method), String(url), contentTypeOf(init)).data));
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    stderrSpy.mockRestore();
    logSpy.mockRestore();
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
    process.exitCode = 0;
  });

  async function run(argv: string[]): Promise<void> {
    const program = buildProgram();
    program.exitOverride();
    await program.parseAsync(['node', 'corpbook', ...argv]);
  }

  /** True when `field` gives way to another field the sample also names, so the command sends the other alone. */
  function givesWay(entry: CommandEntry, values: Record<string, unknown>, field: string): boolean {
    const other = entry.exclusive?.[field];
    return other !== undefined && values[other] !== undefined && values[other] !== null;
  }

  /** The option arguments that set each sample field the command has an option for. */
  function optionArguments(entry: CommandEntry, sample: unknown): string[] {
    if (!entry.options || typeof sample !== 'object' || sample === null) return [];
    const composed = entry.composed;
    const values = sample as Record<string, unknown>;
    const composedArguments = composed ? [composed.option, composed.fields.map((field) => String(values[field])).join(':')] : [];
    const generic = Object.entries(values).flatMap(([field, value]) => {
      if (composed?.fields.includes(field)) return [];
      if (givesWay(entry, values, field)) return [];
      const option = entry.options?.[field];
      // A `null` clears a field; a command option carries text, so it cannot say null.
      if (option === undefined || value === null) return [];
      // A source lot is `--source id:amount`, repeated once for each lot.
      if (field === 'sources') {
        return (value as { source_transaction_id: string; amount: number }[]).flatMap((source) => [
          option,
          `${source.source_transaction_id}:${source.amount}`,
        ]);
      }
      // A flag takes no value: the questionnaire's invitation is on when the flag is given.
      if (FLAG_OPTION_FIELDS.has(field)) return value === true ? [option] : [];
      // Metadata, agenda items, recipients, form fields and template items are JSON options.
      if (JSON_OPTION_FIELDS.has(field)) return [option, JSON.stringify(value)];
      // The placeholders are the names of the stub documents: `--create-placeholders agenda,minutes`.
      if (field === 'create_placeholders') {
        return [option, Object.entries(value as Record<string, boolean>).filter(([, wanted]) => wanted).map(([name]) => name).join(',')];
      }
      return [option, Array.isArray(value) ? value.join(',') : String(value)];
    });
    return [...generic, ...composedArguments];
  }

  /** The assignment arguments for a list body: one option per purpose or one `--purposes` list. */
  function assignmentArguments(commandName: string, sample: unknown): string[] {
    const rows = sample as { purpose: string; address_id: string }[];
    if (commandName === 'people individuals addresses assign') {
      return rows.flatMap((row) => [`--${row.purpose}-address`, row.address_id]);
    }
    return ['--address', ADDRESS_ID, '--purposes', rows.map((row) => row.purpose).join(',')];
  }

  function argumentsFor(commandName: string, entry: CommandEntry, sample: unknown): string[] {
    return Array.isArray(sample) ? assignmentArguments(commandName, sample) : optionArguments(entry, sample);
  }

  it('precondition: the table covers every contract in the registry, and each contract is a CLI write', () => {
    // Two commands can send one contract: the officer create has a command for each branch.
    const covered = [...new Set(COMMAND_ENTRIES.map(([, entry]) => entry.contract))].sort();
    const unsent = Object.keys(CONTRACTS_WITHOUT_A_COMMAND);
    expect(
      covered.filter((name) => unsent.includes(name)),
      'a contract is either sent by a command or listed as having none',
    ).toEqual([]);
    expect([...covered, ...unsent].sort(), 'a new registry entry needs a command row here, or a reason it has none').toEqual(
      Object.keys(WRITE_CONTRACTS).sort(),
    );
    for (const reason of Object.values(CONTRACTS_WITHOUT_A_COMMAND)) expect(reason).not.toBe('');
    for (const [commandName, entry] of COMMAND_ENTRIES) {
      expect(findCommand(entry.commandPath ?? commandName).name(), commandName).toBe((entry.commandPath ?? commandName).split(' ').at(-1));
    }
  });

  describe.each(COMMAND_ENTRIES)('%s', (commandName, entry) => {
    const contract = WRITE_CONTRACTS[entry.contract];
    const samples = samplesFor(entry);

    it('identity: its schema is the contract body (or the branch it takes), or a refinement-only layer over it', () => {
      expect(layerProblems(entry.schema, targetOf(entry))).toEqual([]);
    });

    it('identity: the command validates with that schema and defines none of its own', () => {
      const source = readFileSync(fileURLToPath(new URL(`./commands/${entry.module}.ts`, import.meta.url)), 'utf-8');
      expect(source, 'a schema built in the command module is a local definition').not.toMatch(/\bz\.(object|array|string)\(/);
      expect(source).toMatch(new RegExp(`build(?:Patch)?Body\\(\\s*${entry.schemaName}\\b`));
    });

    it('route: sends to the contract method and path', async () => {
      await run([...entry.argv, ...argumentsFor(commandName, entry, samples.requiredOnly)]);
      expect(process.exitCode, stderrText).toBe(0);
      const path = contract.path.replace(/\[(\w+)\]/g, (_, key: string) => {
        const value = entry.pathValues[key];
        if (value === undefined) throw new Error(`${commandName}: no value for [${key}]`);
        return value;
      });
      expect(sent, 'precondition: the command sent one request').toHaveLength(1);
      expect(sent[0]?.method).toBe(contract.method);
      expect(sent[0]?.url).toBe(`https://api.test${path}`);
    });

    it.each(['full', 'requiredOnly'] as const)('samples: the %s sample builds a body the contract accepts', async (shape) => {
      const sample = samples[shape];
      await run([...entry.argv, ...argumentsFor(commandName, entry, sample)]);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent, 'precondition: the command sent one request').toHaveLength(1);
      const verdict = contract.body.safeParse(sent[0]?.body);
      expect(verdict.success, JSON.stringify(verdict.error?.issues)).toBe(true);
      if (Array.isArray(sample)) {
        // The office command assigns one address to each purpose; the purposes are what the sample states.
        const purposes = (sent[0]?.body as { purpose: string }[]).map((row) => row.purpose);
        expect(purposes).toEqual((sample as { purpose: string }[]).map((row) => row.purpose));
      } else {
        // A null cannot be typed as an option, and an omitted field has no option.
        const expected = Object.fromEntries(
          Object.entries(sample as Record<string, unknown>).filter(
            ([field, value]) =>
              value !== null && entry.omitted[field] === undefined && !givesWay(entry, sample as Record<string, unknown>, field),
          ),
        );
        expect(sent[0]?.body).toEqual(expected);
        for (const [field, value] of Object.entries(entry.fixed ?? {})) {
          expect((sent[0]?.body as Record<string, unknown>)[field], `${field} is fixed`).toEqual(value);
        }
      }
    });

    it('omissions: each field of the contract has an option, or an omission entry with a reason', () => {
      if (!entry.options) return;
      const fields = Object.keys(targetOf(entry).shape ?? {});
      expect(fields.length, 'precondition: the contract body has fields').toBeGreaterThan(0);
      const commandOptions = findCommand(entry.commandPath ?? commandName).options.map((option) => option.long);
      const fixed = entry.fixed ?? {};
      for (const field of fields) {
        if (field in fixed) {
          expect(entry.options[field], `${field} is fixed, so it has no option`).toBeUndefined();
          expect(entry.omitted[field], `${field} is fixed, so it is not also omitted`).toBeUndefined();
        } else if (entry.omitted[field] !== undefined) {
          expect(entry.omitted[field], `${field} needs a reason`).not.toBe('');
          expect(entry.options[field], `${field} is omitted, so it has no option`).toBeUndefined();
        } else {
          expect(entry.options[field], `${field} has neither an option nor an omission`).toBeDefined();
          expect(commandOptions, `${field}: the command declares ${entry.options[field]}`).toContain(entry.options[field]);
        }
      }
      for (const field of [...Object.keys(entry.omitted), ...Object.keys(entry.options), ...Object.keys(fixed)]) {
        expect(fields, `${field} is named here and the contract lacks it`).toContain(field);
      }
    });

    it('omissions: a command on a conditionally gated method leaves out the gated-branch fields', () => {
      const gated = 'sessionGatedBranchNotTaken' in contract;
      expect(entry.gatedBranchFields !== undefined, 'name the gated-branch fields exactly when the method is gated').toBe(gated);
      for (const field of entry.gatedBranchFields ?? []) {
        expect(entry.omitted[field], `${field} takes the gated branch, so the command omits it`).toBeDefined();
        expect(entry.options?.[field], `${field} takes the gated branch, so it has no option`).toBeUndefined();
      }
    });
  });

  it('precondition: each branch of a union body is taken by a command or named as one no command takes', () => {
    const unions = Object.entries(WRITE_CONTRACTS).filter(([name]) => 'branches' in WRITE_CONTRACT_SAMPLES[name as WriteContractName]);
    expect(unions.map(([name]) => name).sort(), 'the union bodies are the director, officer, member and attendee creates').toEqual([
      'directorCreate',
      'meetingAttendeeAdd',
      'memberCreate',
      'officerCreate',
    ]);
    for (const [name] of unions) {
      const entries = COMMAND_ENTRIES.filter(([, entry]) => entry.contract === name).map(([, entry]) => entry);
      const taken = entries.map((entry) => entry.branch);
      const named = entries.flatMap((entry) => Object.keys(entry.unexposedBranches ?? {}));
      expect(taken.every((branch) => branch !== undefined), `${name}: a command on a union body names its branch`).toBe(true);
      expect([...taken, ...named].sort(), `${name}: every branch is taken once, or named once as unexposed`).toEqual(
        [...(UNION_BRANCHES[name] ?? [])].sort(),
      );
      for (const [, entry] of COMMAND_ENTRIES.filter(([, candidate]) => candidate.contract === name)) {
        for (const reason of Object.values(entry.unexposedBranches ?? {})) expect(reason).not.toBe('');
      }
    }
  });

  it('precondition: the gated-branch check has a gated contract to hold', () => {
    const gated = Object.entries(WRITE_CONTRACTS).filter(([, contract]) => 'sessionGatedBranchNotTaken' in contract);
    expect(
      gated.map(([name]) => name),
      'the company patch is gated on its statute-driving branch, the settings patch on its time-zone branch, and the contact patch on its deactivation branch',
    ).toEqual(['companyUpdate', 'companySettingsUpdate', 'complianceContactUpdate']);
  });

  describe('what the contract tightens for a CLI user', () => {
    it('checks the country against the code list exactly', () => {
      const required = { line1: '1 Main Street', city: 'Vancouver', province: 'BC', postal_code: 'V6B 1A1' };
      expect(ADDRESS_COUNTRY_CODES.length, 'precondition: the vocabulary holds the 248 codes').toBe(248);
      for (const create of [addressCreateSchema, addressUpdateSchema]) {
        expect(create.safeParse({ ...required, country: 'CA' }).success).toBe(true);
        expect(create.safeParse({ ...required, country: 'ZZ' }).success, 'well-formed, not in the list').toBe(false);
        expect(create.safeParse({ ...required, country: 'ca' }).success).toBe(false);
      }
    });

    it('denies a country outside the list before it sends', async () => {
      await run([
        'people', 'individuals', 'addresses', '--company', COMPANY_ID, 'create',
        '--line1', '1 Main Street', '--city', 'Vancouver', '--province', 'BC', '--postal-code', 'V6B 1A1',
        '--country', 'ZZ',
      ]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('country');
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('denies an unknown key where the contract is strict', () => {
      const required = { line1: '1 Main Street', city: 'Vancouver', province: 'BC', postal_code: 'V6B 1A1' };
      expect(addressCreateSchema.safeParse({ ...required, extra: 1 }).success).toBe(false);
      expect(addressUpdateSchema.safeParse({ city: 'Victoria', extra: 1 }).success).toBe(false);
      expect(personUpdateSchema.safeParse({ full_name: 'Jane Doe', extra: 1 }).success).toBe(false);
      expect(personAddressAssignmentsSchema.safeParse([{ purpose: 'mailing', address_id: ADDRESS_ID, extra: 1 }]).success).toBe(false);
    });

    it('states the company messages as the app does', () => {
      const required = {
        name: 'Example Holdings Ltd.',
        incorporation_country: 'CA',
        incorporation_subdivision: 'BC',
        incorporation_date: '2020-01-15',
        fiscal_year_end_month: 12,
      };
      expect(companyCreateSchema.safeParse(required).success, 'precondition: the required fields pass').toBe(true);
      expect(companyCreateSchema.safeParse({ ...required, name: '' }).error?.issues.map((issue) => issue.message)).toEqual([
        'Company name is required',
      ]);
      expect(
        companyUpdateSchema.safeParse({ incorporation_date: '2023-02-29' }).error?.issues.map((issue) => issue.message),
      ).toEqual(['Invalid date format']);
    });

    it('denies a blank company name before it sends', async () => {
      await run(['overview', 'update', COMPANY_ID, '--name', '']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('name: Company name is required');
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('states the director citizenship message as the route does', async () => {
      const message = 'At least one citizenship is required when the director is not a Canadian citizen or permanent resident';
      const body = {
        mode: 'new',
        full_name: 'Jane Doe',
        mailing_address_id: ADDRESS_ID,
        delivery_address_id: ADDRESS_ID,
        appointed_date: '2024-01-15',
        is_canadian_citizen_or_pr: false,
      };
      expect(addDirectorSchema.safeParse({ ...body, is_canadian_citizen_or_pr: true }).success, 'precondition: the body is valid but for the rule').toBe(true);
      expect(addDirectorSchema.safeParse(body).error?.issues.map((issue) => issue.message)).toEqual([message]);

      await run([
        'people', 'directors', '--company', COMPANY_ID, 'add',
        '--name', 'Jane Doe', '--mailing-address', ADDRESS_ID, '--delivery-address', ADDRESS_ID,
        '--appointed-date', '2024-01-15', '--citizen-or-pr', 'false',
      ]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain(`citizenships: ${message}`);
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('states the member admission messages as the route does, and sends nothing for a bad date', async () => {
      const issues = memberCreateSchema.safeParse({ person_id: 'abc', admission_date: '2023-02-29' }).error?.issues.map((issue) => issue.message);
      expect(issues).toEqual(['person_id must be a UUID', 'admission_date must be a valid YYYY-MM-DD calendar date']);
      expect(
        memberUpdateSchema.safeParse({ cessation_date: '2023-02-29' }).error?.issues.map((issue) => issue.message),
      ).toEqual(['cessation_date must be a valid YYYY-MM-DD calendar date']);

      await run(['people', 'members', '--company', COMPANY_ID, 'add', '--person', PERSON_ID, '--admission-date', '2023-02-29']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('admission_date: admission_date must be a valid YYYY-MM-DD calendar date');
      expect(sent).toEqual([]);
    });

    it('denies an unknown key where the contract is strict, and strips it where the route does', () => {
      const shareholder = { full_name: 'Jane Doe', mailing_address_id: ADDRESS_ID, delivery_address_id: ADDRESS_ID };
      expect(createShareholderSchema.safeParse(shareholder).success, 'precondition: the body is valid').toBe(true);
      expect(createShareholderSchema.safeParse({ ...shareholder, extra: 1 }).success).toBe(false);
      expect(resignDirectorSchema.safeParse({ resigned_date: '2025-01-31', is_active: false }).success, 'the retired patch field').toBe(false);
      expect(undoDirectorEntrySchema.safeParse({ reason: 'Entered in error', extra: 1 }).success).toBe(false);
      expect(officerCorrectionSchema.safeParse({ title: 'cfo', full_name: 'Jane Doe' }).success, 'person fields belong to people update').toBe(false);
      const patch = memberUpdateSchema.safeParse({ notes: 'x', extra: 1 });
      expect(patch.success, 'the member patch is not strict').toBe(true);
      expect(patch.data).not.toHaveProperty('extra');
    });

    it('states the consideration pair message as the route does, and sends nothing for a lone amount', async () => {
      const message = 'consideration_amount and consideration_type must both be provided or both be omitted';
      const issue = WRITE_CONTRACT_SAMPLES.shareIssue.requiredOnly;
      expect(issueShareSchema.safeParse({ ...issue, consideration_amount: 10 }).error?.issues.map((entry) => entry.message)).toEqual([
        message,
      ]);
      await run([
        'shares', '--company', COMPANY_ID, 'issue',
        '--person', PERSON_ID, '--share-class', CLASS_ID, '--num-shares', '10',
        '--acquired-date', '2024-01-15', '--consideration-amount', '10',
      ]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain(message);
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('states the conversion pair message as the route does, and sends nothing for a lone ratio', async () => {
      const message = 'converts_to_class_id and conversion_ratio must both be set or both be null';
      expect(shareClassCreateSchema.safeParse({ name: 'A', conversion_ratio: 2 }).error?.issues.map((entry) => entry.message)).toEqual([
        message,
      ]);
      await run(['shares', 'classes', '--company', COMPANY_ID, 'create', '--name', 'A', '--conversion-ratio', '2']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain(message);
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('denies an unknown key on the strict share transaction bodies, and strips it on the share class bodies', () => {
      for (const [schema, sample] of [
        [issueShareSchema, WRITE_CONTRACT_SAMPLES.shareIssue.requiredOnly],
        [transferShareSchema, WRITE_CONTRACT_SAMPLES.shareTransfer.requiredOnly],
        [redeemShareSchema, WRITE_CONTRACT_SAMPLES.shareRedeem.requiredOnly],
      ] as const) {
        expect(schema.safeParse(sample).success, 'precondition: the body is valid').toBe(true);
        expect(schema.safeParse({ ...sample, extra: 1 }).success).toBe(false);
      }
      const patch = shareClassUpdateSchema.safeParse({ name: 'A', extra: 1 });
      expect(patch.success, 'the share class patch is not strict').toBe(true);
      expect(patch.data).not.toHaveProperty('extra');
    });

    it('checks the document type against the vocabulary exactly, and sends nothing for an unlisted type', async () => {
      const required = { title: 'Minutes' };
      expect(DOC_TYPES.length, 'precondition: the vocabulary holds the 31 types').toBe(31);
      for (const docType of DOC_TYPES) {
        expect(createAuthoredDocumentSchema.safeParse({ ...required, doc_type: docType }).success, docType).toBe(true);
        expect(patchDocumentSchema.safeParse({ doc_type: docType }).success, docType).toBe(true);
      }
      for (const schema of [createAuthoredDocumentSchema, patchDocumentSchema]) {
        expect(schema.safeParse({ ...required, doc_type: 'invoice' }).success, 'well-formed, not in the list').toBe(false);
      }
      await run(['documents', '--company', COMPANY_ID, 'create', '--title', 'Minutes', '--doc-type', 'invoice']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('doc_type');
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('denies an unknown key on the strict document, tag and record approval bodies', () => {
      for (const [schema, sample] of [
        [createAuthoredDocumentSchema, WRITE_CONTRACT_SAMPLES.documentCreate.requiredOnly],
        [patchDocumentSchema, WRITE_CONTRACT_SAMPLES.documentUpdate.requiredOnly],
        [assignDocumentTagSchema, WRITE_CONTRACT_SAMPLES.documentTagAssign.requiredOnly],
        [tagCreateSchema, WRITE_CONTRACT_SAMPLES.tagCreate.requiredOnly],
        [tagUpdateSchema, WRITE_CONTRACT_SAMPLES.tagUpdate.requiredOnly],
        [recordApprovalLinkSchema, WRITE_CONTRACT_SAMPLES.recordApprovalLink.requiredOnly],
      ] as const) {
        expect(schema.safeParse(sample).success, 'precondition: the body is valid').toBe(true);
        expect(schema.safeParse({ ...sample, extra: 1 }).success).toBe(false);
      }
    });

    it('strips an unknown key on the data-room bodies, as the routes do', () => {
      for (const [schema, sample] of [
        [dataRoomPackageCreateSchema, WRITE_CONTRACT_SAMPLES.dataRoomPackageCreate.requiredOnly],
        [dataRoomAddDocumentSchema, WRITE_CONTRACT_SAMPLES.dataRoomDocumentAdd.requiredOnly],
        [dataRoomAddRecordViewSchema, WRITE_CONTRACT_SAMPLES.dataRoomRecordViewAdd.requiredOnly],
      ] as const) {
        const parsed = schema.safeParse({ ...sample, extra: 1 });
        expect(parsed.success, 'the data-room bodies are not strict').toBe(true);
        expect(parsed.data).not.toHaveProperty('extra');
      }
    });

    it('states the data-room messages as the routes do', async () => {
      expect(dataRoomPackageCreateSchema.safeParse({ name: '  ' }).error?.issues.map((issue) => issue.message)).toEqual([
        'Name is required',
      ]);
      const message = 'meeting_id is required for notice_compliance_summary and not allowed otherwise';
      expect(dataRoomAddExportSchema.safeParse({ export_type: 'notice_compliance_summary' }).error?.issues.map((issue) => issue.message)).toEqual([
        message,
      ]);
      await run(['data-room', 'exports', 'add', COMPANY_ID, PACKAGE_ID, '--export-type', 'cap_table_pdf', '--meeting-id', DOCUMENT_ID]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain(message);
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('states the tag patch message as the route does', () => {
      expect(tagUpdateSchema.safeParse({}).error?.issues.map((issue) => issue.message)).toEqual([
        'At least one of name or parent_path must be provided',
      ]);
    });

    it('states the person name messages as the app does, with no trailing period', () => {
      const blank = personUpdateSchema.safeParse({ full_name: '   ' });
      expect(blank.error?.issues.map((issue) => issue.message)).toEqual(['Full name is required']);
      const reserved = personUpdateSchema.safeParse({ full_name: 'person:abc' });
      expect(reserved.error?.issues.map((issue) => issue.message)).toEqual(["Full name cannot start with 'person:'"]);
    });
  });

  describe('what the contract tightens for a CLI user, meetings and governance templates', () => {
    it('states the meeting rules as the route does, and sends nothing for a start time without a timezone', async () => {
      const required = { governing_body: 'directors', meeting_format: 'regular' } as const;
      expect(meetingCreateSchema.safeParse(required).success, 'precondition: the required fields pass').toBe(true);
      expect(
        meetingCreateSchema.safeParse({ ...required, meeting_start_time: '10:00' }).error?.issues.map((issue) => issue.message),
      ).toEqual(['meeting_timezone is required when meeting_start_time is provided.']);
      await run(['governance', 'meetings', '--company', COMPANY_ID, 'create', '--governing-body', 'directors', '--format', 'regular', '--start-time', '10:00']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('meeting_timezone: meeting_timezone is required when meeting_start_time is provided.');
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('sends --start-time as meeting_start_time with the zone and the date', async () => {
      await run([
        'governance', 'meetings', '--company', COMPANY_ID, 'create', '--governing-body', 'directors', '--format', 'regular',
        '--date', '2026-03-15', '--start-time', '10:00', '--timezone', 'America/Vancouver',
      ]);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]?.body).toMatchObject({ meeting_date: '2026-03-15', meeting_start_time: '10:00', meeting_timezone: 'America/Vancouver' });
      expect(sent[0]?.body).not.toHaveProperty('meeting_starts_at');
      expect(stderrText, 'the current flag prints no deprecation warning').not.toContain('deprecated');
    });

    it('still sends the deprecated --starts-at, and warns that it is deprecated', async () => {
      await run([
        'governance', 'meetings', '--company', COMPANY_ID, 'update', MEETING_ID, '--starts-at', '2026-03-15T10:00:00-07:00', '--timezone', 'America/Vancouver',
      ]);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]?.body).toEqual({ meeting_starts_at: '2026-03-15T10:00:00-07:00', meeting_timezone: 'America/Vancouver' });
      expect(stderrText).toMatch(/--starts-at is deprecated.*--start-time/);
    });

    it('denies --start-time and --starts-at together, and sends nothing', async () => {
      for (const command of [['create', '--governing-body', 'directors', '--format', 'regular'], ['update', MEETING_ID]]) {
        process.exitCode = 0;
        stderrText = '';
        sent.length = 0;
        await run([
          'governance', 'meetings', '--company', COMPANY_ID, ...command,
          '--start-time', '10:00', '--starts-at', '2026-03-15T10:00:00-07:00', '--timezone', 'America/Vancouver',
        ]);
        expect(process.exitCode, command[0]).toBe(EXIT.USAGE);
        expect(stderrText).toContain('--start-time or --starts-at, not both');
        expect(sent, 'nothing is sent').toEqual([]);
      }
    });

    it('denies a standard record-complete meeting with no minutes, and a reconstructed planned one, before it sends', async () => {
      await run(['governance', 'meetings', '--company', COMPANY_ID, 'create', '--governing-body', 'directors', '--format', 'regular', '--status', 'record_complete']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('minutes_id: Standard record-complete meetings require minutes_id.');
      expect(sent).toEqual([]);

      process.exitCode = 0;
      stderrText = '';
      await run([
        'governance', 'meetings', '--company', COMPANY_ID, 'update', MEETING_ID, '--record-flow', 'reconstructed', '--status', 'planned',
      ]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('status: Reconstructed meetings cannot use planned status.');
      expect(sent).toEqual([]);
    });

    it('sends each kind of agenda item as given, with no agendaLabel added: the app defaults it', async () => {
      for (const [kind, pair] of Object.entries(AGENDA_ITEM_SAMPLES)) {
        for (const shape of ['full', 'requiredOnly'] as const) {
          sent.length = 0;
          const items = JSON.stringify([pair[shape]]);
          await run(['governance', 'meetings', '--company', COMPANY_ID, 'create', '--governing-body', 'directors', '--format', 'regular', '--agenda-items', items]);
          expect(process.exitCode, `${kind} ${shape}: ${stderrText}`).toBe(0);
          expect((sent[0]?.body as { agenda_items: unknown[] }).agenda_items, `${kind} ${shape}`).toEqual([pair[shape]]);
          sent.length = 0;
          await run([
            'governance', 'meetings', '--company', COMPANY_ID, 'set-agenda', MEETING_ID,
            '--agenda-items', items, '--title', 'Agenda', '--markdown', '# Agenda', '--doc-type', 'agenda_directors', '--event-date', '2026-03-15',
          ]);
          expect(process.exitCode, `${kind} ${shape}: ${stderrText}`).toBe(0);
          expect((sent[0]?.body as { agenda_items: unknown[] }).agenda_items, `${kind} ${shape}`).toEqual([pair[shape]]);
        }
      }
    });

    it('denies an agenda item of an unknown kind, and a clause with a resolution type outside the list, before it sends', async () => {
      await run(['governance', 'meetings', '--company', COMPANY_ID, 'create', '--governing-body', 'directors', '--format', 'regular', '--agenda-items', '[{"kind":"note","label":"x"}]']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(sent).toEqual([]);
      process.exitCode = 0;
      const clause = { ...AGENDA_ITEM_SAMPLES.action.full.clause, docType: 'minutes_directors' };
      await run(['governance', 'meetings', '--company', COMPANY_ID, 'create', '--governing-body', 'directors', '--format', 'regular', '--agenda-items', JSON.stringify([{ kind: 'action', clause }])]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('docType');
      expect(sent).toEqual([]);
    });

    it('sends a notice with the recipients as given: no source, class or repeat is filled in', async () => {
      const recipients = [{ name: 'Jane Doe', to_address: ' jane@example.com ', recipient_classes: ['directors'] }];
      await run(['governance', 'meetings', '--company', COMPANY_ID, 'issue-notice', MEETING_ID, '--recipients', JSON.stringify(recipients)]);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]?.body).toEqual({
        recipients: [{ name: 'Jane Doe', to_address: 'jane@example.com', recipient_classes: ['directors'] }],
      });
    });

    it('denies a notice with a malformed address, a repeated or empty recipient list, and an unknown class, before it sends', async () => {
      for (const recipients of [
        [{ name: 'Jane Doe', to_address: 'not-an-email' }],
        [{ name: 'Jane Doe', to_address: 'jane@example.com\r\nBcc: x@example.com' }],
        [{ name: '', to_address: 'jane@example.com' }],
        [{ name: 'Jane Doe', to_address: 'jane@example.com', recipient_classes: ['officers'] }],
        [],
      ]) {
        process.exitCode = 0;
        await run(['governance', 'meetings', '--company', COMPANY_ID, 'issue-notice', MEETING_ID, '--recipients', JSON.stringify(recipients)]);
        expect(process.exitCode, JSON.stringify(recipients)).toBe(EXIT.VALIDATION);
      }
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('checks a form field binding against its field type, as the route does, and sends nothing for a mismatch', async () => {
      const required = WRITE_CONTRACT_SAMPLES.governanceActionCreate.requiredOnly;
      const field = { field_key: 'k', type: 'text', label: 'L', required: true, binding: { source: 'people', selection: 'single' } };
      expect(governanceActionCreateSchema.safeParse({ ...required, form_fields: [field] }).error?.issues.map((issue) => issue.message)).toEqual([
        'Binding is only supported for company-data-backed selector fields.',
      ]);
      await run([
        'governance', 'templates', '--company', COMPANY_ID, 'create-action',
        '--template-key', 'approve_budget', '--jurisdiction', 'BCBCA', '--language', 'en', '--governing-body', 'directors',
        '--label', 'Approve', '--default-threshold-key', 'unanimous', '--body-template', 'Body', '--agenda-label-template', 'Label',
        '--form-fields', JSON.stringify([field]),
      ]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('Binding is only supported for company-data-backed selector fields.');
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('states the template key and the agenda template item messages as the route does', async () => {
      const key = governanceActionCreateSchema.safeParse({ ...WRITE_CONTRACT_SAMPLES.governanceActionCreate.requiredOnly, template_key: 'Bad Key' });
      expect(key.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['template_key']);
      const message = 'Agenda templates must include at least one item unless template_key is blank_custom.';
      await run([
        'governance', 'templates', '--company', COMPANY_ID, 'create-agenda',
        '--template-key', 'annual', '--jurisdiction', 'BCBCA', '--language', 'en', '--governing-body', 'directors',
        '--meeting-format', 'annual', '--label', 'Annual', '--items', '[]',
      ]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain(`items: ${message}`);
      expect(sent).toEqual([]);

      process.exitCode = 0;
      await run([
        'governance', 'templates', '--company', COMPANY_ID, 'create-agenda',
        '--template-key', 'blank_custom', '--jurisdiction', 'BCBCA', '--language', 'en', '--governing-body', 'directors',
        '--meeting-format', 'annual', '--label', 'Blank', '--items', '[]',
      ]);
      expect(process.exitCode, stderrText).toBe(0);
      expect((sent[0]?.body as { items: unknown[] }).items).toEqual([]);
    });

    it('names the jurisdiction codes the table holds in the help of each template create, and denies the codes it held no row for', async () => {
      for (const commandName of ['governance templates create-action', 'governance templates create-agenda']) {
        const option = findCommand(commandName).options.find((candidate) => candidate.long === '--jurisdiction');
        expect(option, `precondition: ${commandName} has a --jurisdiction option`).toBeDefined();
        for (const code of TEMPLATE_JURISDICTION_CODES) expect(option?.description, `${commandName} names ${code}`).toContain(code);
        expect(option?.description, `${commandName} gives no example the table lacks`).not.toMatch(/\b(BC|ON|FED)\b/);
      }
      await run([
        'governance', 'templates', '--company', COMPANY_ID, 'create-action',
        '--template-key', 'approve_budget', '--jurisdiction', 'BC', '--language', 'en', '--governing-body', 'directors',
        '--label', 'Approve', '--default-threshold-key', 'unanimous', '--body-template', 'Body', '--agenda-label-template', 'Label',
      ]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('jurisdiction');
      expect(sent, 'nothing is sent').toEqual([]);
    });

    it('gives the address-requirements command a jurisdiction example the table holds', () => {
      const description = findCommand('reference address-requirements').description();
      expect(description).toContain('BCBCA');
      expect(description).not.toMatch(/\b(BC|ON|FED)\b/);
    });

    it('trims the template text and bounds the description at 240 characters before it sends', async () => {
      const base = WRITE_CONTRACT_SAMPLES.governanceActionCreate.requiredOnly;
      expect(governanceActionCreateSchema.parse({ ...base, label: '  Approve  ' }).label).toBe('Approve');
      expect(governanceActionCreateSchema.safeParse({ ...base, description: 'd'.repeat(240) }).success).toBe(true);
      expect(governanceActionCreateSchema.safeParse({ ...base, description: 'd'.repeat(241) }).success).toBe(false);
      expect(governanceActionCreateSchema.safeParse({ ...base, label: '   ' }).success).toBe(false);
    });

  });

  describe('what the contract tightens for a CLI user, transparency and compliance', () => {
    it('denies an unknown key on the strict transparency bodies, and strips one on the compliance bodies, as the routes do', () => {
      for (const [schema, sample] of [
        [transparencyCreateSchema, WRITE_CONTRACT_SAMPLES.transparencyEntryCreate.requiredOnly],
        [transparencyUpdateSchema, WRITE_CONTRACT_SAMPLES.transparencyEntryUpdate.requiredOnly],
        [questionnaireSendSchema, WRITE_CONTRACT_SAMPLES.transparencyQuestionnaireSend.requiredOnly],
      ] as const) {
        expect(schema.safeParse(sample).success, 'precondition: the body is valid').toBe(true);
        expect(schema.safeParse({ ...sample, extra: 1 }).success).toBe(false);
      }
      for (const [schema, sample] of [
        [complianceContactCreateSchema, WRITE_CONTRACT_SAMPLES.complianceContactCreate.requiredOnly],
        [complianceContactUpdateSchema, WRITE_CONTRACT_SAMPLES.complianceContactUpdate.requiredOnly],
        [agmHistoryCreateSchema, WRITE_CONTRACT_SAMPLES.agmHistoryCreate.requiredOnly],
        [reminderCompleteSchema, WRITE_CONTRACT_SAMPLES.reminderComplete.full],
        [reminderCompletionUpdateSchema, WRITE_CONTRACT_SAMPLES.reminderCompletionUpdate.requiredOnly],
        [reminderSnoozeSchema, WRITE_CONTRACT_SAMPLES.reminderSnooze.requiredOnly],
        [reminderPreferencesSchema, WRITE_CONTRACT_SAMPLES.reminderPreferencesUpdate.requiredOnly],
      ] as const) {
        const parsed = schema.safeParse({ ...sample, extra: 1 });
        expect(parsed.success, 'the compliance bodies are not strict').toBe(true);
        expect(parsed.data).not.toHaveProperty('extra');
      }
    });

    it('sends the questionnaire with no attach_invitation unless the flag is given: the app defaults it', async () => {
      const base = ['beneficial-ownership', '--company', COMPANY_ID, 'send-questionnaire', '--person', PERSON_ID, '--email', ' jane@example.com '];
      await run(base);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]?.body).toEqual({ person_id: PERSON_ID, sent_to_email: 'jane@example.com' });
      sent.length = 0;
      await run([...base, '--attach-invitation']);
      expect(sent[0]?.body).toEqual({ person_id: PERSON_ID, sent_to_email: 'jane@example.com', attach_invitation: true });
    });

    it('sends a contact with only the options given: the app defaults the title and the preferences', async () => {
      await run(['compliance', 'recipients', '--company', COMPANY_ID, 'add', '--name', 'Jane', '--email', 'jane@example.com']);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]?.body).toEqual({ full_name: 'Jane', email: 'jane@example.com' });
    });

    it('states the AGM date, snooze and completion messages as the routes do, and sends nothing for a bad value', async () => {
      expect(agmHistoryCreateSchema.safeParse({ agm_date: '30 June' }).error?.issues.map((issue) => issue.message)).toEqual([
        'agm_date must be YYYY-MM-DD',
      ]);
      await run(['compliance', 'agm-history', '--company', COMPANY_ID, 'add', '--date', '30 June']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('agm_date: agm_date must be YYYY-MM-DD');
      expect(sent, 'nothing is sent').toEqual([]);

      process.exitCode = 0;
      stderrText = '';
      await run(['compliance', 'reminders', '--company', COMPANY_ID, 'snooze', REMINDER_CODE, '--cycle-key', 'k', '--until', '2026-12-01']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('snoozed_until: snoozed_until must be an ISO 8601 datetime');
      expect(sent).toEqual([]);

      process.exitCode = 0;
      stderrText = '';
      await run(['compliance', 'reminders', '--company', COMPANY_ID, 'snooze', REMINDER_CODE, '--cycle-key', '', '--until', '2026-12-01T17:00:00Z']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('cycle_key: cycle_key is required');
      expect(sent).toEqual([]);
    });

    it('keeps the AGM and reminder task date to the shape YYYY-MM-DD and sends nothing for another shape', async () => {
      expect(agmHistoryCreateSchema.safeParse({ agm_date: '2023-02-29' }).success, 'the route checks the shape only').toBe(true);
      await run(['compliance', 'reminders', '--company', COMPANY_ID, 'complete', REMINDER_CODE, '--task-date', '2025/06/30']);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('task_date');
      expect(sent).toEqual([]);
    });
  });

  describe('the CLI-only checks that stay', () => {
    it.each([
      ['people individuals update', ['people', 'individuals', '--company', COMPANY_ID, 'update', PERSON_ID]],
      ['people individuals addresses update', ['people', 'individuals', 'addresses', '--company', COMPANY_ID, 'update', ADDRESS_ID]],
      ['overview update', ['overview', 'update', COMPANY_ID]],
      ['people officers update', ['people', 'officers', '--company', COMPANY_ID, 'update', OFFICER_ID]],
      ['people members cease', ['people', 'members', '--company', COMPANY_ID, 'cease', ENTRY_ID]],
      ['shares classes update', ['shares', 'classes', '--company', COMPANY_ID, 'update', CLASS_ID]],
      ['documents update', ['documents', '--company', COMPANY_ID, 'update', DOCUMENT_ID]],
      ['documents tags rename', ['documents', 'tags', '--company', COMPANY_ID, 'rename', TAG_ID]],
      ['governance meetings update', ['governance', 'meetings', '--company', COMPANY_ID, 'update', MEETING_ID]],
      ['beneficial-ownership update', ['beneficial-ownership', '--company', COMPANY_ID, 'update', ENTRY_ID]],
      ['compliance recipients update', ['compliance', 'recipients', '--company', COMPANY_ID, 'update', CONTACT_ID]],
      ['compliance reminders update-completion', ['compliance', 'reminders', '--company', COMPANY_ID, 'update-completion', REMINDER_CODE]],
      ['compliance reminders set-preferences', ['compliance', 'reminders', '--company', COMPANY_ID, 'set-preferences']],
    ])('%s with no option asks for one field and sends nothing', async (_name, argv) => {
      await run(argv);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText.match(/Provide at least one field to update\./g), 'the message appears once').toHaveLength(1);
      expect(sent).toEqual([]);
    });

    it('addresses assign with neither address option says which options to give', async () => {
      await run(['people', 'individuals', 'addresses', '--company', COMPANY_ID, 'assign', PERSON_ID]);
      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(stderrText).toContain('Give --mailing-address, --delivery-address, or both.');
      expect(sent).toEqual([]);
    });
  });
});

// ---------------------------------------------------------------------------
// Grants, body-less writes and command coverage
// ---------------------------------------------------------------------------

/** A company id that every command accepts, including the ones that check for a UUID. */
const UUID_COMPANY_ID = '12121212-1212-4212-8212-121212121212';
const QUESTIONNAIRE_ID = '13131313-1313-4313-8313-131313131313';
const ATTENDEE_ID = '14141414-1414-4414-8414-141414141414';

/** A small file the upload commands read. The suite writes it before the first test. */
const SAMPLE_UPLOAD_PATH = join(tmpdir(), `corpbook-cli-bodyless-${process.pid}.pdf`);

type BodylessCommandEntry = {
  /** The command as typed, with every option it needs. */
  argv: string[];
  write: BodylessWriteName;
  /** The values the route-id placeholders take. */
  pathValues: Record<string, string>;
};

/** Every command that writes and sends no JSON body. */
const BODYLESS_COMMANDS: Record<string, BodylessCommandEntry> = {
  'beneficial-ownership resend-questionnaire': {
    argv: ['beneficial-ownership', '--company', UUID_COMPANY_ID, 'resend-questionnaire', QUESTIONNAIRE_ID],
    write: 'transparencyQuestionnaireResend',
    pathValues: { id: UUID_COMPANY_ID, questionnaireId: QUESTIONNAIRE_ID },
  },
  'compliance reminders dismiss': {
    argv: ['compliance', 'reminders', '--company', UUID_COMPANY_ID, 'dismiss', REMINDER_CODE],
    write: 'reminderDismiss',
    pathValues: { id: UUID_COMPANY_ID, code: REMINDER_CODE },
  },
  'governance meetings remove-attendee': {
    argv: ['governance', 'meetings', '--company', UUID_COMPANY_ID, 'remove-attendee', MEETING_ID, ATTENDEE_ID],
    write: 'meetingAttendeeRemove',
    pathValues: { id: UUID_COMPANY_ID, meetingId: MEETING_ID, attendeeId: ATTENDEE_ID },
  },
  'documents upload': {
    argv: [
      'documents', '--company', UUID_COMPANY_ID, 'upload',
      '--file', SAMPLE_UPLOAD_PATH, '--title', 'Signed resolution', '--doc-type', 'resolution_directors',
    ],
    write: 'documentUpload',
    pathValues: { id: UUID_COMPANY_ID },
  },
  'documents attach': {
    argv: ['documents', '--company', UUID_COMPANY_ID, 'attach', DOCUMENT_ID, '--file', SAMPLE_UPLOAD_PATH],
    write: 'documentFileAttach',
    pathValues: { id: UUID_COMPANY_ID, docId: DOCUMENT_ID },
  },
};

/** Leaf commands that only read. Each one issues GET, or makes no request. */
const READ_COMMANDS: readonly string[] = [
  'config path',
  'config show',
  'config set',
  'whoami',
  'feedback list',
  'feedback comments',
  'reference statute-defaults',
  'reference address-requirements',
  'companies list',
  'overview show',
  'people directors list',
  'people directors deleted',
  'people directors history',
  'people officers list',
  'people shareholders list',
  'people shareholders get',
  'shares classes list',
  'shares list',
  'people individuals addresses list',
  'people individuals list',
  'people individuals show',
  'people members list',
  'people members classes list',
  'documents list',
  'documents get',
  'documents files',
  'documents download',
  'documents versions',
  'documents version',
  'documents tags list',
  'governance meetings list',
  'governance meetings get',
  'governance meetings attendees',
  'governance meetings notices',
  'governance meetings notice-candidates',
  'governance templates actions',
  'governance templates resolution',
  'governance templates agenda',
  'governance templates required-items',
  'overview statutes',
  'beneficial-ownership list',
  'compliance recipients list',
  'compliance agm-history list',
  'compliance reminders list',
  'compliance reminders preferences',
  'settings pending-changes list',
  'overview setup',
  'data-room packages list',
  'data-room packages show',
  'status',
  'governance resolutions list',
  'settings access list',
];

/** The path of every leaf command, its words joined by spaces: `data-room packages create`. */
function leafCommandPaths(): string[] {
  const paths: string[] = [];
  const walk = (command: ReturnType<typeof buildProgram>, trail: string[]) => {
    const subcommands = command.commands.filter((sub) => sub.name() !== 'help');
    if (subcommands.length === 0) {
      paths.push(trail.join(' '));
      return;
    }
    for (const sub of subcommands) walk(sub, [...trail, sub.name()]);
  };
  for (const group of buildProgram().commands) {
    if (group.name() !== 'help') walk(group, [group.name()]);
  }
  return paths;
}

/** The problems with a description that leaves out a grant or a key requirement the route needs. */
function descriptionProblems(description: string, route: WriteRoute): string[] {
  const problems: string[] = [];
  if (route.grant === 'send' && !/`send` grant/.test(description)) {
    problems.push('the description does not name the `send` grant the route requires of a key');
  }
  if (route.keyRequirement === 'account_wide' && !/account-wide/i.test(description)) {
    problems.push('the description does not say the route requires an account-wide key');
  }
  return problems;
}

describe('every write command, against the route facts it names', () => {
  it('every leaf command sends a contract, names a body-less write, or is listed as a read', () => {
    const paths = leafCommandPaths();
    expect(paths.length, 'precondition: the CLI must expose commands, or this check is vacuous').toBeGreaterThan(40);
    // A command that sends to two routes holds one `COMMANDS` row per route, so its path counts once here.
    const contractCommands = [...new Set(Object.entries(COMMANDS).map(([name, entry]) => entry.commandPath ?? name))];
    const classified = [...contractCommands, ...Object.keys(BODYLESS_COMMANDS), ...READ_COMMANDS];
    expect(paths.filter((path) => !classified.includes(path)), 'leaf commands in no table').toEqual([]);
    expect(classified.filter((path) => !paths.includes(path)), 'table entries with no command').toEqual([]);
    expect(new Set(classified).size, 'a command sits in one table only').toBe(classified.length);
  });

  it('every body-less write is sent by a command', () => {
    const named = new Set(Object.values(BODYLESS_COMMANDS).map((entry) => entry.write));
    expect(Object.keys(BODYLESS_WRITES).filter((name) => !named.has(name as BodylessWriteName))).toEqual([]);
  });

  it('precondition: the description check has a grant and a key requirement to hold', () => {
    const routes: WriteRoute[] = [
      ...Object.values(COMMANDS).map((entry) => WRITE_CONTRACTS[entry.contract]),
      ...Object.values(BODYLESS_COMMANDS).map((entry) => BODYLESS_WRITES[entry.write]),
    ];
    expect(routes.filter((route) => route.grant === 'send').length).toBeGreaterThan(0);
    expect(routes.filter((route) => route.keyRequirement === 'account_wide').length).toBeGreaterThan(0);
  });

  it.each(Object.entries(COMMANDS))('%s: the description names each grant and key requirement the route needs', (commandName, entry) => {
    expect(descriptionProblems(findCommand(entry.commandPath ?? commandName).description(), WRITE_CONTRACTS[entry.contract])).toEqual([]);
  });

  describe.each(Object.entries(BODYLESS_COMMANDS))('%s', (commandName, entry) => {
    const write = BODYLESS_WRITES[entry.write];
    const originalFetch = globalThis.fetch;
    let sent: { url: string; method: string; body: unknown }[];
    let stderrText: string;
    let stderrSpy: ReturnType<typeof vi.spyOn>;
    let logSpy: ReturnType<typeof vi.spyOn>;

    beforeAll(() => {
      writeFileSync(SAMPLE_UPLOAD_PATH, '%PDF-1.4\n');
    });

    afterAll(() => {
      rmSync(SAMPLE_UPLOAD_PATH, { force: true });
    });

    beforeEach(() => {
      process.env.CORPBOOK_API_KEY = 'tsk_contract_key';
      process.env.CORPBOOK_BASE_URL = 'https://api.test';
      delete process.env.CORPBOOK_CONFIG;
      process.exitCode = 0;
      sent = [];
      stderrText = '';
      stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
        stderrText += String(chunk);
        return true;
      });
      logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      globalThis.fetch = vi.fn(async (url: unknown, init?: RequestInit) => {
        sent.push({ url: String(url), method: String(init?.method), body: init?.body });
        return jsonResponse(envelopeOf(routeSampleFor(String(init?.method), String(url), contentTypeOf(init)).data));
      }) as unknown as typeof fetch;
    });

    afterEach(() => {
      globalThis.fetch = originalFetch;
      stderrSpy.mockRestore();
      logSpy.mockRestore();
      delete process.env.CORPBOOK_API_KEY;
      delete process.env.CORPBOOK_BASE_URL;
      process.exitCode = 0;
    });

    it(`sends ${write.method} ${write.path} with ${write.sends}`, async () => {
      const program = buildProgram();
      program.exitOverride();
      await program.parseAsync(['node', 'corpbook', ...entry.argv]);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent, 'precondition: the command sent one request').toHaveLength(1);
      const path = write.path.replace(/\[(\w+)\]/g, (_, key: string) => {
        const value = entry.pathValues[key];
        if (value === undefined) throw new Error(`${commandName}: no value for [${key}]`);
        return value;
      });
      expect(sent[0]?.method).toBe(write.method);
      expect(sent[0]?.url.replace(/\?.*$/, '')).toBe(`https://api.test${path}`);
      const body = sent[0]?.body;
      if (write.sends === 'empty-object') expect(JSON.parse(String(body))).toEqual({});
      if (write.sends === 'no-body') expect(body ?? undefined).toBeUndefined();
      if (write.sends === 'file-bytes') expect(body).toBeInstanceOf(Uint8Array);
    });

    it('the description names each grant and key requirement the route needs', () => {
      expect(descriptionProblems(findCommand(commandName).description(), write)).toEqual([]);
    });
  });
});
