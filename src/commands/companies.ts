/**
 * `corpbook companies` (the operations that find or add a company, level 0), and
 * the company's own record under `corpbook overview` (`show`, `update`).
 */

import { Command } from 'commander';
import { action } from '../context.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { buildBody, buildPatchBody, parseInteger } from '../input.js';
import { CliError } from '../errors.js';
import {
  CORPORATION_TYPES,
  ENTITY_TERMS,
  INCORPORATION_SUBDIVISIONS,
  companyCreateSchema,
  companySettingsUpdateSchema,
  companyUpdateSchema,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

const COMPANY_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.companyList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'name', header: 'NAME' },
  { key: 'incorporation_subdivision', header: 'JURISDICTION' },
  { key: 'corporation_type', header: 'TYPE' },
  { key: 'incorporation_date', header: 'INCORPORATED' },
];

/** The fields of an API answer that is an object; any other answer has none. */
function fieldsOf(answer: unknown): Record<string, unknown> {
  return typeof answer === 'object' && answer !== null && !Array.isArray(answer) ? { ...answer } : {};
}

export function registerCompanies(program: Command): void {
  const companies = program.command('companies').description('Manage company records (the root entity)');

  companies
    .command('list')
    .description(
      'List the companies your key can read. A key lists a company only where it holds company.read. ' +
        'Every row holds every company field; a row that lacks one exits 12.',
    )
    .action(
      action(async ({ client, output }) => {
        const result = await client.call(READ_CONTRACTS.companyList, {});
        emit(output, { data: result.data, columns: COMPANY_COLUMNS, meta: result.meta });
      }),
    );

  companies
    .command('create')
    .description(
      'Create a company. Requires an account-wide API key (company scope "all") holding write; a key scoped to ' +
        "named companies receives 403 API_KEY_NOT_ACCOUNT_WIDE. The company bills to the key owner and uses one of " +
        "the owner's company slots.",
    )
    .requiredOption('--name <name>', 'Legal name')
    .requiredOption('--country <code>', 'Incorporation country: CA')
    .requiredOption('--subdivision <code>', `Incorporation subdivision: ${INCORPORATION_SUBDIVISIONS.join(' | ')} (CA is federal)`)
    .requiredOption('--incorporation-date <date>', 'ISO date YYYY-MM-DD')
    .requiredOption('--fiscal-year-end-month <n>', 'Fiscal year-end month (1-12)')
    .option('--type <type>', `Corporation type (default private): ${CORPORATION_TYPES.join(' | ')}`)
    .option('--corporation-number <num>')
    .option('--business-number <num>')
    .option('--entity-term <term>', ENTITY_TERMS.join(' | '))
    .option('--nuans-reference <ref>')
    .action(
      action(async ({ client, output }, command) => {
        const options = command.opts();
        const body = buildBody(companyCreateSchema, {
          name: options.name,
          incorporation_country: options.country,
          incorporation_subdivision: options.subdivision,
          corporation_type: options.type,
          incorporation_date: options.incorporationDate,
          fiscal_year_end_month: parseInteger(options.fiscalYearEndMonth),
          corporation_number: options.corporationNumber,
          business_number: options.businessNumber,
          entity_term: options.entityTerm,
          nuans_reference: options.nuansReference,
        });
        const result = await client.call(WRITE_CONTRACTS.companyCreate, {}, { body });
        emit(output, { data: result.data, successMessage: 'Company created.', meta: result.meta });
      }),
    );
}

/** `corpbook overview show` and `corpbook overview update`: the company record, taking a company id. */
export function registerOverviewCompany(overview: Command): void {
  overview
    .command('show <companyId>')
    .description('Show a single company with its governing statutes')
    .action(
      action(async ({ client, output }, command) => {
        const [companyId] = command.args;
        const result = await client.call(READ_CONTRACTS.companyGet, { id: companyId });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  overview
    .command('update <companyId>')
    .description(
      'Update a company. The statute-driving fields (corporation type, country, subdivision) change only in a ' +
        'signed-in session, so the CLI does not offer them. --entity-term is a company setting: it is saved ' +
        'through the settings route, after any other field, in its own request.',
    )
    .option('--name <name>', 'Legal name')
    .option('--fiscal-year-end-month <n>', 'Fiscal year-end month (1-12)')
    .option('--incorporation-date <date>', 'ISO date YYYY-MM-DD')
    .option('--corporation-number <num>')
    .option('--business-number <num>')
    .option('--entity-term <term>', ENTITY_TERMS.join(' | '))
    .option('--nuans-reference <ref>')
    .action(
      action(async ({ client, output }, command) => {
        const [companyId] = command.args;
        const options = command.opts();
        const companyFields = {
          name: options.name,
          fiscal_year_end_month: parseInteger(options.fiscalYearEndMonth),
          incorporation_date: options.incorporationDate,
          corporation_number: options.corporationNumber,
          business_number: options.businessNumber,
          nuans_reference: options.nuansReference,
        };
        const settingFields = { entity_term: options.entityTerm };
        const names = (fields: Record<string, unknown>): boolean => Object.values(fields).some((value) => value !== undefined);
        // A call that names nothing fails as every patch command does: the company patch asks for one field.
        // `buildPatchBody` always throws here, because every company field is undefined, so its return value is unused.
        if (!names(companyFields) && !names(settingFields)) buildPatchBody(companyUpdateSchema, companyFields);
        // Both bodies are validated before the first request leaves, so bad input never half-applies an update.
        const companyBody = names(companyFields) ? buildBody(companyUpdateSchema, companyFields) : null;
        const settingsBody = names(settingFields) ? buildBody(companySettingsUpdateSchema, settingFields) : null;

        let data: unknown = {};
        let meta: Record<string, unknown> | null = null;
        if (companyBody) {
          const result = await client.call(WRITE_CONTRACTS.companyUpdate, { id: companyId }, { body: companyBody });
          data = result.data;
          meta = result.meta;
        }
        if (settingsBody) {
          try {
            const result = await client.call(WRITE_CONTRACTS.companySettingsUpdate, { id: companyId }, { body: settingsBody });
            // The company route returned the term as it stood before the save, so the saved term replaces it.
            data = { ...fieldsOf(data), ...fieldsOf(result.data) };
            meta = meta ?? result.meta;
          } catch (error) {
            if (companyBody && error instanceof CliError) {
              throw new CliError(
                `The company fields were saved, but the entity term was not saved: ${error.message}`,
                error.exit_code,
                error.code,
              );
            }
            throw error;
          }
        }
        emit(output, { data, meta, successMessage: 'Company updated.' });
      }),
    );
}
