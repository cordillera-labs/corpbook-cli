/** `corpbook people officers` — officers of a company. */

import { Command } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { buildBody, buildPatchBody, parseBoolean, parseList } from '../input.js';
import {
  OFFICER_TITLES,
  officerCorrectionSchema,
  officerExistingSchema,
  officerNewSchema,
  updateOfficerSchema,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

type OfficerSource = RowOf<typeof READ_CONTRACTS.officerList>;

/** An officer as `people officers list` prints it. */
interface OfficerRow {
  id: string;
  full_name: string;
  title: string;
  appointed_date: string;
}

const OFFICER_COLUMNS: ColumnSpec<OfficerRow>[] = [
  { key: 'id', header: 'ID' },
  { key: 'full_name', header: 'NAME' },
  { key: 'title', header: 'TITLE' },
  { key: 'appointed_date', header: 'APPOINTED' },
];

function flattenOfficer(officer: OfficerSource): OfficerRow {
  return {
    id: officer.id,
    full_name: officer.person.full_name,
    title: officer.title_other ?? officer.title,
    appointed_date: officer.appointed_date,
  };
}

/** `corpbook people officers`: registered under the `people` domain. */
export function registerOfficers(people: Command): void {
  const officers = people
    .command('officers')
    .description('Manage company officers')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  officers
    .command('list')
    .description('List officers')
    .action(
      action(async ({ client, output, mode }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.officerList, { id: company });
        emit(output, {
          data: mode === 'json' ? result.data : result.data.map(flattenOfficer),
          columns: OFFICER_COLUMNS,
          meta: result.meta,
        });
      }),
    );

  officers
    .command('add-existing')
    .description('Appoint an existing person as an officer')
    .requiredOption('--person <personId>', 'Existing person ID')
    .requiredOption('--title <title>', OFFICER_TITLES.join(' | '))
    .requiredOption('--appointed-date <date>', 'ISO date YYYY-MM-DD')
    .option('--title-other <text>', 'Free-text title when --title other')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(officerExistingSchema, {
          mode: 'existing',
          person_id: options.person,
          title: options.title,
          title_other: options.titleOther,
          appointed_date: options.appointedDate,
        });
        const result = await client.call(WRITE_CONTRACTS.officerCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Officer appointed.', meta: result.meta });
      }),
    );

  officers
    .command('add-new')
    .description('Create a new person and appoint them as an officer')
    .requiredOption('--name <name>', 'Full legal name')
    .requiredOption('--mailing-address <id>', 'Mailing address ID')
    .requiredOption('--delivery-address <id>', 'Delivery address ID')
    .requiredOption('--title <title>', OFFICER_TITLES.join(' | '))
    .requiredOption('--appointed-date <date>', 'ISO date YYYY-MM-DD')
    .option('--title-other <text>')
    .option('--email <email>')
    .option('--canadian-resident <bool>')
    .option('--citizen-or-pr <bool>')
    .option('--citizenships <list>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(officerNewSchema, {
          mode: 'new',
          full_name: options.name,
          mailing_address_id: options.mailingAddress,
          delivery_address_id: options.deliveryAddress,
          title: options.title,
          title_other: options.titleOther,
          appointed_date: options.appointedDate,
          email: options.email,
          canadian_resident: parseBoolean(options.canadianResident),
          is_canadian_citizen_or_pr: parseBoolean(options.citizenOrPr),
          citizenships: parseList(options.citizenships),
        });
        const result = await client.call(WRITE_CONTRACTS.officerCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Officer appointed.', meta: result.meta });
      }),
    );

  officers
    .command('resign <officerId>')
    .description(
      "Record an officer's resignation: the officer becomes inactive from --resigned-date. " +
        '`people officers update` corrects the title or appointment date.',
    )
    .requiredOption('--resigned-date <date>', 'ISO date YYYY-MM-DD')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [officerId] = command.args;
        const options = command.opts();
        const body = buildBody(updateOfficerSchema, {
          resigned_date: options.resignedDate,
          is_active: false,
        });
        const result = await client.call(WRITE_CONTRACTS.officerResign, { id: company, officerId }, { body });
        emit(output, { data: result.data, successMessage: 'Officer resignation recorded.', meta: result.meta });
      }),
    );

  officers
    .command('update <officerId>')
    .description(
      "Correct an officer's own fields: title, free-text title, appointment date. The person's name, email " +
        'and residency change through `people individuals update`.',
    )
    .option('--title <title>', OFFICER_TITLES.join(' | '))
    .option('--title-other <text>', 'Free-text title when --title other')
    .option('--appointed-date <date>', 'ISO date YYYY-MM-DD, on or before any resignation date')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [officerId] = command.args;
        const options = command.opts();
        const body = buildPatchBody(officerCorrectionSchema, {
          title: options.title,
          title_other: options.titleOther,
          appointed_date: options.appointedDate,
        });
        const result = await client.call(WRITE_CONTRACTS.officerCorrection, { id: company, officerId }, { body });
        emit(output, { data: result.data, successMessage: 'Officer corrected.', meta: result.meta });
      }),
    );
}
