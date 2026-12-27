/**
 * `corpbook settings pending-changes` (proposal queue — read-only via API key),
 * `corpbook settings access` (who holds access to the company), and
 * `corpbook overview setup` (onboarding wizard state). Every change to who holds
 * access is session-only. The API admits an approval or a rejection from a key that
 * holds the commit permission, and the CLI exposes neither decision.
 */

import { Command } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { PENDING_CHANGE_STATUS_FILTERS } from '@corpbook/contracts/pending-changes';

const PENDING_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.pendingChangeList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'status', header: 'STATUS' },
  { key: 'summary', header: 'SUMMARY' },
  { key: 'created_at', header: 'CREATED' },
];

/** `corpbook settings pending-changes`: a group of the `settings` domain. */
export function registerPendingChanges(settings: Command): void {
  const pending = settings
    .command('pending-changes')
    .description('View the proposal/approval queue (the CLI neither approves nor rejects; the API admits both from a key that holds the commit permission)')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  pending
    .command('list')
    .description('List pending changes')
    .option('--status <status>', PENDING_CHANGE_STATUS_FILTERS.join('|'))
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.pendingChangeList, { id: company }, {
          query: { status: command.opts().status },
        });
        emit(output, { data: result.data, columns: PENDING_COLUMNS, meta: result.meta });
      }),
    );
}

/** `corpbook settings access`: a group of the `settings` domain. Reads only. */
export function registerAccess(settings: Command): void {
  const access = settings
    .command('access')
    .description('Who holds access to the company (changes to access are made by a person in the web app)')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  access
    .command('list')
    .description(
      'List the people who hold access to the company, their roles and owner flag (owner role needed). ' +
        'This is access control, not the statutory member register (see `people members list`).',
    )
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.companyAccessList, { id: company });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );
}

/** `corpbook overview setup`: reads the onboarding wizard's state. Skipping the wizard is a person's act. */
export function registerSetup(overview: Command): void {
  overview
    .command('setup')
    .description('Show the onboarding setup state: which steps are complete and which remain')
    .option(COMPANY_OPTION_FLAGS, 'Company ID')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.companySetupGet, { id: company });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );
}
