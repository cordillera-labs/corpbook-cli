/**
 * `corpbook compliance` — compliance recipients, AGM history, and reminders
 * (`compliance reminders`: the reminder lifecycle), plus `corpbook overview
 * statutes`, the governing statutes with their computed status.
 */

import { Command } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { buildBody, buildPatchBody, parseArgument, parseBoolean } from '../input.js';
import {
  agmHistoryCreateSchema,
  complianceContactCreateSchema,
  complianceContactUpdateSchema,
  noBodySchema,
  reminderCodeSchema,
  reminderCompleteSchema,
  reminderCompletionUpdateSchema,
  reminderPreferencesSchema,
  reminderSnoozeSchema,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { BODYLESS_WRITES, WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

const STATUTE_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.governingStatutesList>>[] = [
  { key: 'statute_code', header: 'CODE' },
  { key: 'role', header: 'ROLE' },
  { key: 'status', header: 'STATUS' },
  { key: 'effective_date', header: 'EFFECTIVE' },
];

const CONTACT_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.complianceContactList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'full_name', header: 'NAME' },
  { key: 'title', header: 'TITLE' },
  { key: 'email', header: 'EMAIL' },
];

const AGM_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.agmHistoryList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'agm_date', header: 'DATE' },
  { key: 'source', header: 'SOURCE' },
  { key: 'notes', header: 'NOTES' },
];

/** `corpbook overview statutes`: a command of the `overview` domain. */
export function registerStatutes(overview: Command): void {
  overview
    .command('statutes')
    .description('List governing statutes with computed status')
    .option(COMPANY_OPTION_FLAGS, 'Company ID')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.governingStatutesList, { id: company });
        emit(output, { data: result.data, columns: STATUTE_COLUMNS, meta: result.meta });
      }),
    );
}

/** `corpbook compliance`: the domain, which holds `recipients`, `agm-history` and `reminders`. Returns the group. */
export function registerCompliance(program: Command): Command {
  const compliance = program
    .command('compliance')
    .description('Compliance recipients, AGM history, and reminders')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  const recipients = compliance.command('recipients').description('Who receives the compliance reminders');
  const agmHistory = compliance.command('agm-history').description('The record of annual general meetings');

  recipients
    .command('list')
    .description('List compliance recipients')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.complianceContactList, { id: company });
        emit(output, { data: result.data, columns: CONTACT_COLUMNS, meta: result.meta });
      }),
    );

  recipients
    .command('add')
    .description(
      'Add a compliance contact who receives reminders. The route queues a notice to the contact, so an API key adds one only with the `send` grant, which its owner grants at issuance; `write` does not imply it, and the delegation cap of its owner must also set the send opt-in.',
    )
    .requiredOption('--name <name>')
    .requiredOption('--email <email>')
    .option('--title <title>', 'e.g. Accountant')
    .option('--receives-core <bool>', 'Statutory deadline reminders (default true)')
    .option('--receives-proactive <bool>', 'Advance planning reminders (default true)')
    .option('--receives-marketing <bool>', 'Product news (default false)')
    .option('--receives-account <bool>', 'Account and billing notices (default false)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(complianceContactCreateSchema, {
          full_name: options.name,
          email: options.email,
          title: options.title,
          receives_core: parseBoolean(options.receivesCore),
          receives_proactive: parseBoolean(options.receivesProactive),
          receives_marketing: parseBoolean(options.receivesMarketing),
          receives_account: parseBoolean(options.receivesAccount),
        });
        const result = await client.call(WRITE_CONTRACTS.complianceContactCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Compliance contact added.', meta: result.meta });
      }),
    );

  recipients
    .command('update <contactId>')
    .description(
      'Edit a compliance contact. Give at least one option. Deactivating a contact happens in a signed-in session. Reminders go to the address, so an API key changes it only with the `send` grant, which its owner grants at issuance; `write` does not imply it, and the delegation cap of its owner must also set the send opt-in.',
    )
    .option('--name <name>')
    .option('--email <email>')
    .option('--title <title>', 'e.g. Accountant')
    .option('--receives-core <bool>', 'Statutory deadline reminders')
    .option('--receives-proactive <bool>', 'Advance planning reminders')
    .option('--receives-marketing <bool>', 'Product news')
    .option('--receives-account <bool>', 'Account and billing notices')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [contactId] = command.args;
        const options = command.opts();
        const body = buildPatchBody(complianceContactUpdateSchema, {
          full_name: options.name,
          email: options.email,
          title: options.title,
          receives_core: parseBoolean(options.receivesCore),
          receives_proactive: parseBoolean(options.receivesProactive),
          receives_marketing: parseBoolean(options.receivesMarketing),
          receives_account: parseBoolean(options.receivesAccount),
        });
        const result = await client.call(WRITE_CONTRACTS.complianceContactUpdate, { id: company, contactId }, { body });
        emit(output, { data: result.data, successMessage: 'Compliance contact updated.', meta: result.meta });
      }),
    );

  agmHistory
    .command('list')
    .description('List AGM history')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.agmHistoryList, { id: company });
        emit(output, { data: result.data, columns: AGM_COLUMNS, meta: result.meta });
      }),
    );

  agmHistory
    .command('add')
    .description('Record an AGM history entry')
    .requiredOption('--date <date>', 'AGM date YYYY-MM-DD')
    .option('--notes <text>', 'At most 1000 characters')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(agmHistoryCreateSchema, { agm_date: options.date, notes: options.notes });
        const result = await client.call(WRITE_CONTRACTS.agmHistoryCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'AGM history entry recorded.', meta: result.meta });
      }),
    );

  return compliance;
}

/** `corpbook compliance reminders`: a group of the `compliance` domain, which holds the company option. */
export function registerReminders(compliance: Command): void {
  const reminders = compliance
    .command('reminders')
    .description('Compliance reminders: state, completion, dismissal, snoozes and preferences');

  reminders
    .command('list')
    .description('Show reminder state (completions, snoozes, recent log, preferences)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.reminderList, { id: company });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  reminders
    .command('preferences')
    .description('Show reminder notification preferences')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.reminderPreferencesGet, { id: company });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  reminders
    .command('set-preferences')
    .description('Opt the company out of, or back into, a reminder category. Give at least one option.')
    .option('--opt-out-marketing <bool>', 'Product news')
    .option('--opt-out-proactive <bool>', 'Advance planning reminders')
    .option('--opt-out-core <bool>', 'Statutory deadline reminders')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildPatchBody(reminderPreferencesSchema, {
          opt_out_marketing: parseBoolean(options.optOutMarketing),
          opt_out_proactive: parseBoolean(options.optOutProactive),
          opt_out_core: parseBoolean(options.optOutCore),
        });
        const result = await client.call(WRITE_CONTRACTS.reminderPreferencesUpdate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Reminder preferences updated.', meta: result.meta });
      }),
    );

  reminders
    .command('complete <code>')
    .description(
      'Mark a reminder complete for its current cycle. Date-anchored reminders (AGM, fiscal year end, ' +
        'incorporation anniversary) need --task-date.',
    )
    .option('--task-date <date>', 'Date the task was done, YYYY-MM-DD')
    .option('--cycle-key <key>', 'Cycle key of the yearly reminder the task answers (not an AGM); otherwise --task-date picks the cycle')
    .option('--notes <text>', 'At most 1000 characters')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const code = parseArgument(reminderCodeSchema, command.args[0], 'reminder code');
        const options = command.opts();
        const body = buildBody(reminderCompleteSchema, { cycle_key: options.cycleKey, task_date: options.taskDate, notes: options.notes });
        const result = await client.call(WRITE_CONTRACTS.reminderComplete, { id: company, code }, { body });
        emit(output, { data: result.data, successMessage: 'Reminder completed.', meta: result.meta });
      }),
    );

  reminders
    .command('update-completion <code>')
    .description("Correct the reminder's most recent completion. An option left out keeps its value.")
    .option('--task-date <date>', 'Date the task was done, YYYY-MM-DD')
    .option('--notes <text>', 'At most 1000 characters')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const code = parseArgument(reminderCodeSchema, command.args[0], 'reminder code');
        const options = command.opts();
        const body = buildPatchBody(reminderCompletionUpdateSchema, { task_date: options.taskDate, notes: options.notes });
        const result = await client.call(WRITE_CONTRACTS.reminderCompletionUpdate, { id: company, code }, { body });
        emit(output, { data: result.data, successMessage: 'Reminder completion corrected.', meta: result.meta });
      }),
    );

  reminders
    .command('dismiss <code>')
    .description("Dismiss the reminder's most recent active notice")
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const code = parseArgument(reminderCodeSchema, command.args[0], 'reminder code');
        const body = buildBody(noBodySchema, {});
        const result = await client.call(BODYLESS_WRITES.reminderDismiss, { id: company, code }, { body });
        emit(output, { data: result.data, successMessage: 'Reminder dismissed.', meta: result.meta });
      }),
    );

  reminders
    .command('snooze <code>')
    .description('Snooze one reminder cycle until a future instant (removing a snooze happens in a signed-in session)')
    .requiredOption('--cycle-key <key>', 'The reminder cycle, as `compliance reminders list` reports it')
    .requiredOption('--until <datetime>', 'ISO datetime in UTC, e.g. 2026-12-01T17:00:00Z')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const code = parseArgument(reminderCodeSchema, command.args[0], 'reminder code');
        const options = command.opts();
        const body = buildBody(reminderSnoozeSchema, { cycle_key: options.cycleKey, snoozed_until: options.until });
        const result = await client.call(WRITE_CONTRACTS.reminderSnooze, { id: company, code }, { body });
        emit(output, { data: result.data, successMessage: 'Reminder snoozed.', meta: result.meta });
      }),
    );
}
