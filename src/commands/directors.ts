/** `corpbook people directors` — directors of a company. */

import { Command } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { buildBody, parseArgument, parseBoolean, parseList } from '../input.js';
import {
  addDirectorSchema,
  correctDirectorSchema,
  recordIdSchema,
  resignDirectorSchema,
  restoreDirectorSchema,
  undoDirectorEntrySchema,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

type DirectorSource = RowOf<typeof READ_CONTRACTS.directorList>;
type DeletedDirectorSource = RowOf<typeof READ_CONTRACTS.directorDeletedList>;
type DirectorEventSource = RowOf<typeof READ_CONTRACTS.directorEventList>;

/** A director as `people directors list` prints it. */
interface DirectorRow {
  id: string;
  full_name: string;
  appointed_date: string;
  resigned_date: string | null;
  canadian_resident: boolean | null;
}

/** A removed director as `people directors deleted` prints it. */
interface DeletedDirectorRow {
  id: string;
  full_name: string | null;
  appointed_date: string;
  resigned_date: string | null;
  removed_at: string;
}

/** An entry in the history of a director as `people directors history` prints it. */
interface DirectorEventRow {
  id: string;
  event_type: string;
  effective_on: string | null;
  recorded_at: string;
  /** The entry that a correction states again or that a retraction undoes. */
  target_event_id: string | null;
  live: boolean;
  reason: string | null;
}

const DIRECTOR_COLUMNS: ColumnSpec<DirectorRow>[] = [
  { key: 'id', header: 'ID' },
  { key: 'full_name', header: 'NAME' },
  { key: 'appointed_date', header: 'APPOINTED' },
  { key: 'resigned_date', header: 'RESIGNED' },
  { key: 'canadian_resident', header: 'CDN RESIDENT' },
];

const DELETED_DIRECTOR_COLUMNS: ColumnSpec<DeletedDirectorRow>[] = [
  { key: 'id', header: 'ID' },
  { key: 'full_name', header: 'NAME' },
  { key: 'appointed_date', header: 'APPOINTED' },
  { key: 'resigned_date', header: 'RESIGNED' },
  { key: 'removed_at', header: 'REMOVED' },
];

const DIRECTOR_EVENT_COLUMNS: ColumnSpec<DirectorEventRow>[] = [
  { key: 'id', header: 'ID' },
  { key: 'event_type', header: 'ENTRY' },
  { key: 'effective_on', header: 'DATE' },
  { key: 'recorded_at', header: 'RECORDED' },
  { key: 'target_event_id', header: 'CHANGES ENTRY' },
  { key: 'live', header: 'COUNTS' },
  { key: 'reason', header: 'REASON' },
];

function flattenDirector(director: DirectorSource): DirectorRow {
  return {
    id: director.id,
    full_name: director.person.full_name,
    appointed_date: director.appointed_date,
    resigned_date: director.resigned_date,
    canadian_resident: director.person.canadian_resident,
  };
}

function flattenDeletedDirector(director: DeletedDirectorSource): DeletedDirectorRow {
  return {
    id: director.id,
    full_name: director.person?.full_name ?? null,
    appointed_date: director.appointed_date,
    resigned_date: director.resigned_date,
    removed_at: director.retracted_at,
  };
}

function flattenDirectorEvent(event: DirectorEventSource): DirectorEventRow {
  return {
    id: event.id,
    event_type: event.event_type,
    effective_on: event.effective_on,
    recorded_at: event.recorded_at,
    target_event_id: event.corrects_event_id ?? event.retracts_event_id,
    live: event.live,
    reason: event.reason,
  };
}

/** `corpbook people directors`: registered under the `people` domain. */
export function registerDirectors(people: Command): void {
  const directors = people
    .command('directors')
    .description('Manage company directors')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  directors
    .command('list')
    .description('List directors')
    .option('--status <status>', 'all | active | inactive (default: all)')
    .action(
      action(async ({ client, output, mode }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.directorList, { id: company }, {
          query: { status: command.opts().status },
        });
        emit(output, {
          data: mode === 'json' ? result.data : result.data.map(flattenDirector),
          columns: DIRECTOR_COLUMNS,
          meta: result.meta,
        });
      }),
    );

  directors
    .command('deleted')
    .description('List removed directors: a director whose appointment was undone (people directors restore brings one back)')
    .action(
      action(async ({ client, output, mode }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.directorDeletedList, { id: company });
        emit(output, {
          data: mode === 'json' ? result.data : result.data.map(flattenDeletedDirector),
          columns: DELETED_DIRECTOR_COLUMNS,
          meta: result.meta,
        });
      }),
    );

  directors
    .command('add')
    .description(
      'Appoint a director (captured as a proposal for approval-required keys). ' +
        'When --citizen-or-pr is false, give --citizenships.',
    )
    .requiredOption('--name <name>', 'Full legal name')
    .requiredOption('--mailing-address <id>', 'Mailing address ID')
    .requiredOption('--delivery-address <id>', 'Delivery address ID')
    .requiredOption('--appointed-date <date>', 'ISO date YYYY-MM-DD')
    .option('--email <email>')
    .option('--canadian-resident <bool>', 'true/false')
    .option('--citizen-or-pr <bool>', 'true/false')
    .option('--citizenships <list>', 'Comma-separated country codes')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(addDirectorSchema, {
          mode: 'new',
          full_name: options.name,
          mailing_address_id: options.mailingAddress,
          delivery_address_id: options.deliveryAddress,
          appointed_date: options.appointedDate,
          email: options.email,
          canadian_resident: parseBoolean(options.canadianResident),
          is_canadian_citizen_or_pr: parseBoolean(options.citizenOrPr),
          citizenships: parseList(options.citizenships),
        });
        const result = await client.call(WRITE_CONTRACTS.directorCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Director appointed.', meta: result.meta });
      }),
    );

  directors
    .command('history <directorId>')
    .description(
      'List the history of a director, oldest first: the appointment, resignations, corrections and undone entries. ' +
        'COUNTS is no for an entry that a later undo cancels. Give an entry ID to `people directors correct` or `people directors undo`.',
    )
    .action(
      action(async ({ client, output, mode }, command) => {
        const company = requireCompany(command);
        const [directorId] = command.args;
        const result = await client.call(READ_CONTRACTS.directorEventList, { id: company, directorId });
        emit(output, {
          data: mode === 'json' ? result.data : result.data.map(flattenDirectorEvent),
          columns: DIRECTOR_EVENT_COLUMNS,
          meta: result.meta,
        });
      }),
    );

  directors
    .command('resign <directorId>')
    .description(
      "Record a director's resignation from --date (captured as a proposal for approval-required keys). " +
        '`people directors correct` changes the date later, and `people directors undo` removes a resignation entered in error. ' +
        'Use `people individuals update` for the name, email or residency.',
    )
    .requiredOption('--date <date>', 'The day the resignation took effect, ISO date YYYY-MM-DD')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [directorId] = command.args;
        const options = command.opts();
        const body = buildBody(resignDirectorSchema, { resigned_date: options.date });
        const result = await client.call(WRITE_CONTRACTS.directorResign, { id: company, directorId }, { body });
        emit(output, { data: result.data, successMessage: 'Director resignation recorded.', meta: result.meta });
      }),
    );

  directors
    .command('correct <directorId>')
    .description(
      'Correct the date of an entry in the history of a director: the appointment, a resignation, or an earlier correction ' +
        '(captured as a proposal for approval-required keys). `people directors history` lists the entry IDs.',
    )
    .requiredOption('--event <eventId>', 'ID of the entry whose date the correction states again')
    .requiredOption('--date <date>', 'The correct date, ISO date YYYY-MM-DD')
    .option('--reason <text>', 'Why the date changes (up to 2000 characters)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [directorId] = command.args;
        const options = command.opts();
        const body = buildBody(correctDirectorSchema, {
          event_id: options.event,
          effective_on: options.date,
          reason: options.reason,
        });
        const result = await client.call(WRITE_CONTRACTS.directorCorrection, { id: company, directorId }, { body });
        emit(output, { data: result.data, successMessage: 'Director entry corrected.', meta: result.meta });
      }),
    );

  directors
    .command('undo <directorId> <eventId>')
    .description(
      'Undo one entry in the history of a director, as entered in error. The entry stays in the history and no longer counts. ' +
        'Undoing the appointment removes the director; `people directors restore` brings it back. ' +
        'Give --reason to remove a director or to undo an entry recorded more than 30 days ago; such an undo needs the archive permission. ' +
        'Any other undo is captured as a proposal for approval-required keys. `people directors history` lists the entry IDs.',
    )
    .option('--reason <text>', 'Why the entry is undone (up to 2000 characters)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [directorId] = command.args;
        const eventId = parseArgument(recordIdSchema, command.args[1], 'entry id');
        const options = command.opts();
        const body = buildBody(undoDirectorEntrySchema, { reason: options.reason });
        const result = await client.call(WRITE_CONTRACTS.directorRetraction, { id: company, directorId, eventId }, { body });
        emit(output, { data: result.data, successMessage: 'Director entry undone.', meta: result.meta });
      }),
    );

  directors
    .command('restore <directorId>')
    .description(
      'Restore a removed director, with a written reason. The restore needs the archive permission and is never captured ' +
        'as a proposal. Answers 404 when the director is not removed.',
    )
    .requiredOption('--reason <text>', 'Why the director is restored (up to 2000 characters)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [directorId] = command.args;
        const options = command.opts();
        const body = buildBody(restoreDirectorSchema, { reason: options.reason });
        const result = await client.call(WRITE_CONTRACTS.directorRestore, { id: company, directorId }, { body });
        emit(output, { data: result.data, successMessage: 'Director restored.', meta: result.meta });
      }),
    );
}
