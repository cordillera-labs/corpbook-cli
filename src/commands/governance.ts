/**
 * The sections of Governance other than meetings: `governance templates`
 * (governance actions, resolution and agenda templates, required agenda
 * items), `governance resolutions` and `governance approvals`.
 */

import { Command } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { CliError, EXIT } from '../errors.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { DOCUMENT_COLUMNS } from './documents.js';
import { RESOLUTION_DOCUMENT_TYPES } from '@corpbook/contracts/documents';
import { buildBody, parseInteger, parseJson } from '../input.js';
import {
  APPROVABLE_RESOURCE_TYPES,
  GOVERNING_BODIES,
  LANGUAGES,
  MEETING_FORMATS,
  TEMPLATE_JURISDICTION_CODES,
  THRESHOLD_KEYS,
  agendaTemplateCreateSchema,
  governanceActionCreateSchema,
  recordApprovalLinkSchema,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

const ACTION_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.governanceActionList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'template_key', header: 'KEY' },
  { key: 'label', header: 'LABEL' },
  { key: 'governing_body', header: 'BODY' },
  { key: 'jurisdiction', header: 'JURISDICTION' },
];

const TEMPLATE_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.resolutionTemplateList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'label', header: 'LABEL' },
  { key: 'jurisdiction', header: 'JURISDICTION' },
];

const AGENDA_TEMPLATE_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.agendaTemplateList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'name', header: 'NAME' },
];

export function registerGovernanceTemplates(governance: Command): void {
  const templates = governance
    .command('templates')
    .description('Governance actions, resolution templates, agenda templates, and required agenda items')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  templates
    .command('actions')
    .description('List governance actions (global + company-scoped)')
    .option('--scope <scope>', 'effective | all (default: effective)')
    .option('--jurisdiction <code>', TEMPLATE_JURISDICTION_CODES.join(' | '))
    .requiredOption('--language <code>', LANGUAGES.join(' | '))
    .option('--governing-body <body>', GOVERNING_BODIES.join(' | '))
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const result = await client.call(READ_CONTRACTS.governanceActionList, { id: company }, {
          query: {
            scope: options.scope,
            jurisdiction: options.jurisdiction,
            language: options.language,
            governing_body: options.governingBody,
          },
        });
        emit(output, { data: result.data, columns: ACTION_COLUMNS, meta: result.meta });
      }),
    );

  templates
    .command('create-action')
    .description('Create a company-scoped governance action')
    .requiredOption('--template-key <key>', 'Lowercase letters, digits and underscores')
    .requiredOption('--jurisdiction <code>', TEMPLATE_JURISDICTION_CODES.join(' | '))
    .requiredOption('--language <code>', LANGUAGES.join(' | '))
    .requiredOption('--governing-body <body>', GOVERNING_BODIES.join(' | '))
    .requiredOption('--label <label>')
    .requiredOption('--default-threshold-key <key>', THRESHOLD_KEYS.join(' | '))
    .requiredOption('--body-template <text>', 'Resolution body template')
    .requiredOption('--agenda-label-template <text>', 'Agenda label template')
    .option('--description <text>', 'At most 240 characters')
    .option('--form-fields <json>', 'Form fields as a JSON array (default: [])')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(governanceActionCreateSchema, {
          template_key: options.templateKey,
          jurisdiction: options.jurisdiction,
          language: options.language,
          governing_body: options.governingBody,
          label: options.label,
          description: options.description,
          default_threshold_key: options.defaultThresholdKey,
          form_fields: parseJson(options.formFields) ?? [],
          body_template: options.bodyTemplate,
          agenda_label_template: options.agendaLabelTemplate,
        });
        const result = await client.call(WRITE_CONTRACTS.governanceActionCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Governance action created.', meta: result.meta });
      }),
    );

  templates
    .command('resolution')
    .description('List resolution templates')
    .requiredOption('--language <code>', LANGUAGES.join(' | '))
    .requiredOption('--governing-body <body>', GOVERNING_BODIES.join(' | '))
    .option('--scope <scope>', 'effective | all (default: effective)')
    .option('--jurisdiction <code>', TEMPLATE_JURISDICTION_CODES.join(' | '))
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const result = await client.call(READ_CONTRACTS.resolutionTemplateList, { id: company }, {
          query: {
            language: options.language,
            governing_body: options.governingBody,
            scope: options.scope,
            jurisdiction: options.jurisdiction,
          },
        });
        emit(output, { data: result.data, columns: TEMPLATE_COLUMNS, meta: result.meta });
      }),
    );

  templates
    .command('agenda')
    .description('List agenda templates')
    .requiredOption('--language <code>', LANGUAGES.join(' | '))
    .requiredOption('--governing-body <body>', GOVERNING_BODIES.join(' | '))
    .requiredOption('--meeting-format <format>', MEETING_FORMATS.join(' | '))
    .option('--hydrated <bool>', 'true | false')
    .option('--scope <scope>', 'effective | all (default: effective)')
    .option('--jurisdiction <code>', TEMPLATE_JURISDICTION_CODES.join(' | '))
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const result = await client.call(READ_CONTRACTS.agendaTemplateList, { id: company }, {
          query: {
            language: options.language,
            governing_body: options.governingBody,
            meeting_format: options.meetingFormat,
            hydrated: options.hydrated,
            scope: options.scope,
            jurisdiction: options.jurisdiction,
          },
        });
        emit(output, { data: result.data, columns: AGENDA_TEMPLATE_COLUMNS, meta: result.meta });
      }),
    );

  templates
    .command('create-agenda')
    .description('Create an agenda template')
    .requiredOption('--template-key <key>', 'Lowercase letters, digits and underscores; blank_custom allows no items')
    .requiredOption('--jurisdiction <code>', TEMPLATE_JURISDICTION_CODES.join(' | '))
    .requiredOption('--language <code>', LANGUAGES.join(' | '))
    .requiredOption('--governing-body <body>', GOVERNING_BODIES.join(' | '))
    .requiredOption('--meeting-format <format>', MEETING_FORMATS.join(' | '))
    .requiredOption('--label <label>')
    .requiredOption(
      '--items <json>',
      'Items as a JSON array: {"kind":"procedural","template_key":...} or {"kind":"action","template_key":...}',
    )
    .option('--description <text>', 'At most 240 characters')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(agendaTemplateCreateSchema, {
          template_key: options.templateKey,
          jurisdiction: options.jurisdiction,
          language: options.language,
          governing_body: options.governingBody,
          meeting_format: options.meetingFormat,
          label: options.label,
          description: options.description,
          items: parseJson(options.items),
        });
        const result = await client.call(WRITE_CONTRACTS.agendaTemplateCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Agenda template created.', meta: result.meta });
      }),
    );

  templates
    .command('required-items')
    .description(
      'List jurisdiction-derived required agenda items for a meeting (--meeting), ' +
        'or for a body and a format (--governing-body with --meeting-format)',
    )
    .option('--meeting <meetingId>', 'The meeting whose required items to list')
    .option('--governing-body <body>', `With --meeting-format, in place of --meeting: ${GOVERNING_BODIES.join(' | ')}`)
    .option('--meeting-format <format>', `With --governing-body: ${MEETING_FORMATS.join(' | ')}`)
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const result = await client.call(READ_CONTRACTS.requiredAgendaItemList, { id: company }, {
          query: {
            meeting_id: options.meeting,
            governing_body: options.governingBody,
            meeting_format: options.meetingFormat,
          },
        });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );
}

/** `corpbook governance resolutions`: the resolution records. */
export function registerResolutions(governance: Command): void {
  const resolutions = governance
    .command('resolutions')
    .description("Resolutions: the directors', shareholders' and members' resolution documents")
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  resolutions
    .command('list')
    .description(
      "List the company's resolutions: the documents of type " +
        `${RESOLUTION_DOCUMENT_TYPES.join(', ')}, newest first (paginated). ` +
        'Use a resolution id as the --approved-by document of `governance approvals link`.',
    )
    .option('--status <status...>', 'One or more statuses, e.g. draft final')
    .option('--include-archived', 'Include archived resolutions, which the list leaves out by default')
    .option('--page <n>', 'Page number, from 1')
    .option('--per-page <n>', 'Rows per page, 1-100')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const result = await client.call(READ_CONTRACTS.documentList, { id: company }, {
          query: {
            doc_type: RESOLUTION_DOCUMENT_TYPES,
            status: options.status,
            include_archived: options.includeArchived ? true : undefined,
            page: parseInteger(options.page),
            per_page: parseInteger(options.perPage),
          },
        });
        emit(output, { data: result.data, columns: DOCUMENT_COLUMNS, meta: result.meta });
      }),
    );
}

/** The `--record` value of `governance approvals link`: `<type>:<id>`. */
function parseRecord(value: string): { resource_type: string; resource_id: string } {
  const separator = value.indexOf(':');
  const resourceType = separator === -1 ? '' : value.slice(0, separator);
  const resourceId = separator === -1 ? '' : value.slice(separator + 1);
  if (!(APPROVABLE_RESOURCE_TYPES as readonly string[]).includes(resourceType) || resourceId === '') {
    throw new CliError(
      `Invalid --record "${value}". Write it as <type>:<id>, where type is one of ${APPROVABLE_RESOURCE_TYPES.join(' | ')}.`,
      EXIT.USAGE,
      'USAGE',
    );
  }
  return { resource_type: resourceType, resource_id: resourceId };
}

/** `corpbook governance approvals`: a document approves a register record. */
export function registerApprovals(governance: Command): void {
  const approvals = governance
    .command('approvals')
    .description('Record that a document approves a register record')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  approvals
    .command('link')
    .description(
      'Record that a document approves a register record, for example the directors\' resolution behind a share issuance. ' +
        'The document approves the record: --record names the record and --approved-by names the approving document. ' +
        'A director appointed on the company\'s incorporation date may also be approved by the incorporating document that names the first directors: ' +
        'filing_notice_of_articles for a BC company (BCBCA), filing_articles for an Ontario company (OBCA). The register then shows Approved at incorporation.',
    )
    .requiredOption('--record <type:id>', `The record approved: ${APPROVABLE_RESOURCE_TYPES.join(' | ')}, then a colon and its id`)
    .requiredOption('--approved-by <documentId>', 'The approving document')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(recordApprovalLinkSchema, {
          ...parseRecord(options.record),
          document_id: options.approvedBy,
        });
        const result = await client.call(WRITE_CONTRACTS.recordApprovalLink, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Approving document linked.', meta: result.meta });
      }),
    );
}
