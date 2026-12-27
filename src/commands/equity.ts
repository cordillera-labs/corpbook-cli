/**
 * Equity commands: `people shareholders`, `shares classes`, and `shares`
 * (issue / transfer / redeem / list holdings).
 */

import { Command } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { CliError, EXIT } from '../errors.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { buildBody, buildPatchBody, parseBoolean, parseNumber } from '../input.js';
import {
  CONSIDERATION_TYPES,
  SHARE_TYPES,
  createShareholderSchema,
  shareClassCreateSchema,
  shareClassUpdateSchema,
  issueShareSchema,
  transferShareSchema,
  redeemShareSchema,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

type ShareholderSource = RowOf<typeof READ_CONTRACTS.shareholderList>;
type HoldingSource = RowOf<typeof READ_CONTRACTS.shareList>;

/** A shareholder as `people shareholders list` prints it. */
interface ShareholderRow {
  id: string;
  full_name: string | null;
  equity_pct: number;
  voting_pct: number;
}

/** A share lot as `shares list` prints it. `source_id` is the id that `--source` takes: the transaction that created the lot. */
interface HoldingRow {
  source_id: string;
  class_name: string | null;
  amount: number;
  certificate_number: string | null;
}

const SHAREHOLDER_COLUMNS: ColumnSpec<ShareholderRow>[] = [
  { key: 'id', header: 'ID' },
  { key: 'full_name', header: 'NAME' },
  { key: 'equity_pct', header: 'EQUITY %' },
  { key: 'voting_pct', header: 'VOTING %' },
];

const SHARE_CLASS_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.shareClassList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'name', header: 'NAME' },
  { key: 'share_type', header: 'TYPE' },
  { key: 'voting_rights', header: 'VOTING' },
  { key: 'authorized_shares', header: 'AUTHORIZED' },
  { key: 'issued_shares', header: 'ISSUED' },
];

const HOLDING_COLUMNS: ColumnSpec<HoldingRow>[] = [
  { key: 'source_id', header: 'SOURCE ID' },
  { key: 'class_name', header: 'CLASS' },
  { key: 'amount', header: 'SHARES' },
  { key: 'certificate_number', header: 'CERT' },
];

/** Parse `--source sourceId:amount` repeated options into the API `sources[]` shape. */
function parseSources(values: string[] | undefined): Array<{ source_transaction_id: string; amount: number }> {
  if (!values || values.length === 0) return [];
  return values.map((entry) => {
    const [id, amountRaw] = entry.split(':');
    const amount = Number(amountRaw);
    if (!id || !Number.isFinite(amount)) {
      throw new CliError(`--source must be "sourceId:amount", got "${entry}".`, EXIT.USAGE, 'BAD_ARG');
    }
    return { source_transaction_id: id, amount };
  });
}

/** The flag and the help of a source lot, which `transfer` and `redeem` share. */
const SOURCE_OPTION_FLAGS = '--source <sourceId:amount>';
const SOURCE_OPTION_HELP =
  'Source lot: its SOURCE ID from `shares list` (`created_by_transaction_id` under --json), a colon, and the number of shares (repeatable)';

function collectSource(value: string, previous: string[] = []): string[] {
  return previous.concat([value]);
}

function flattenShareholder(shareholder: ShareholderSource): ShareholderRow {
  return {
    id: shareholder.id,
    full_name: shareholder.person?.full_name ?? null,
    equity_pct: shareholder.equity_pct,
    voting_pct: shareholder.voting_pct,
  };
}

function flattenHolding(holding: HoldingSource): HoldingRow {
  return {
    source_id: holding.created_by_transaction_id,
    class_name: holding.share_class?.name ?? null,
    amount: holding.amount,
    certificate_number: holding.certificate_number,
  };
}

/** `corpbook people shareholders`: registered under the `people` domain. */
export function registerShareholders(people: Command): void {
  const shareholders = people
    .command('shareholders')
    .description('Manage shareholders (person records; shares are issued separately)')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  shareholders
    .command('list')
    .description('List shareholders with computed equity / voting stakes')
    .action(
      action(async ({ client, output, mode }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.shareholderList, { id: company });
        emit(output, {
          data: mode === 'json' ? result.data : result.data.map(flattenShareholder),
          columns: SHAREHOLDER_COLUMNS,
          meta: result.meta,
        });
      }),
    );

  shareholders
    .command('get <shareholderId>')
    .description('Show a shareholder with holdings and transaction history')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [shareholderId] = command.args;
        const result = await client.call(READ_CONTRACTS.shareholderGet, { id: company, shareholderId });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  shareholders
    .command('create')
    .description('Create a shareholder person record (no shares issued)')
    .requiredOption('--name <name>', 'Full legal name')
    .requiredOption('--mailing-address <id>', 'Mailing address ID')
    .requiredOption('--delivery-address <id>', 'Delivery address ID')
    .option('--email <email>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(createShareholderSchema, {
          full_name: options.name,
          mailing_address_id: options.mailingAddress,
          delivery_address_id: options.deliveryAddress,
          email: options.email,
        });
        const result = await client.call(WRITE_CONTRACTS.shareholderCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Shareholder created.', meta: result.meta });
      }),
    );
}

/** `corpbook shares classes`: a group of the `shares` domain, which holds the company option. */
export function registerShareClasses(shares: Command): void {
  const shareClasses = shares
    .command('classes')
    .description('Manage share classes');

  shareClasses
    .command('list')
    .description('List share classes with issued counts')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.shareClassList, { id: company });
        emit(output, { data: result.data, columns: SHARE_CLASS_COLUMNS, meta: result.meta });
      }),
    );

  shareClasses
    .command('create')
    .description('Create a share class')
    .requiredOption('--name <name>', 'Class name (e.g. "Common")')
    .option('--share-type <type>', SHARE_TYPES.join(' | '))
    .option('--voting <bool>', 'Voting rights true/false')
    .option('--par-value <amount>', 'Positive amount')
    .option('--authorized-shares <n>', 'Positive whole number (omit for unlimited)')
    .option('--dividend-cumulative <bool>')
    .option('--dividend-participating <bool>')
    .option('--liquidation-priority <n>', 'Whole number, 0 or more')
    .option('--converts-to-class <id>', 'Share class this class converts to (with --conversion-ratio)')
    .option('--conversion-ratio <n>', 'Positive whole number (with --converts-to-class)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(shareClassCreateSchema, {
          name: options.name,
          share_type: options.shareType,
          voting_rights: parseBoolean(options.voting),
          par_value: parseNumber(options.parValue),
          authorized_shares: parseNumber(options.authorizedShares),
          dividend_cumulative: parseBoolean(options.dividendCumulative),
          dividend_participating: parseBoolean(options.dividendParticipating),
          liquidation_priority: parseNumber(options.liquidationPriority),
          converts_to_class_id: options.convertsToClass,
          conversion_ratio: parseNumber(options.conversionRatio),
        });
        const result = await client.call(WRITE_CONTRACTS.shareClassCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Share class created.', meta: result.meta });
      }),
    );

  shareClasses
    .command('update <classId>')
    .description('Update a share class')
    .option('--name <name>')
    .option('--share-type <type>', SHARE_TYPES.join(' | '))
    .option('--voting <bool>')
    .option('--par-value <amount>')
    .option('--authorized-shares <n>')
    .option('--dividend-cumulative <bool>')
    .option('--dividend-participating <bool>')
    .option('--liquidation-priority <n>')
    .option('--converts-to-class <id>')
    .option('--conversion-ratio <n>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [classId] = command.args;
        const options = command.opts();
        const body = buildPatchBody(shareClassUpdateSchema, {
          name: options.name,
          share_type: options.shareType,
          voting_rights: parseBoolean(options.voting),
          par_value: parseNumber(options.parValue),
          authorized_shares: parseNumber(options.authorizedShares),
          dividend_cumulative: parseBoolean(options.dividendCumulative),
          dividend_participating: parseBoolean(options.dividendParticipating),
          liquidation_priority: parseNumber(options.liquidationPriority),
          converts_to_class_id: options.convertsToClass,
          conversion_ratio: parseNumber(options.conversionRatio),
        });
        const result = await client.call(WRITE_CONTRACTS.shareClassUpdate, { id: company, classId }, { body });
        emit(output, { data: result.data, successMessage: 'Share class updated.', meta: result.meta });
      }),
    );
}

/** `corpbook shares`: the domain, which holds the share-class group too. Returns the group. */
export function registerShares(program: Command): Command {
  const shares = program
    .command('shares')
    .description('Issue, transfer, redeem, and list share holdings')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  shares
    .command('list')
    .description('List active share holdings (one row per lot)')
    .action(
      action(async ({ client, output, mode }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.shareList, { id: company });
        emit(output, {
          data: mode === 'json' ? result.data : result.data.map(flattenHolding),
          columns: HOLDING_COLUMNS,
          meta: result.meta,
        });
      }),
    );

  shares
    .command('issue')
    .description('Issue shares to a person')
    .requiredOption('--person <personId>')
    .requiredOption('--share-class <classId>')
    .requiredOption('--num-shares <n>')
    .requiredOption('--acquired-date <date>', 'ISO date YYYY-MM-DD')
    .option('--certificate-number <num>')
    .option('--consideration-amount <amount>')
    .option('--consideration-type <type>', `${CONSIDERATION_TYPES.join(' | ')} (with --consideration-amount)`)
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(issueShareSchema, {
          person_id: options.person,
          share_class_id: options.shareClass,
          num_shares: parseNumber(options.numShares),
          acquired_date: options.acquiredDate,
          certificate_number: options.certificateNumber,
          consideration_amount: parseNumber(options.considerationAmount),
          consideration_type: options.considerationType,
        });
        const result = await client.call(WRITE_CONTRACTS.shareIssue, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Shares issued.', meta: result.meta });
      }),
    );

  shares
    .command('transfer')
    .description('Transfer shares from one or more source lots to a recipient')
    .requiredOption('--to-person <personId>')
    .requiredOption('--transaction-date <date>', 'ISO date YYYY-MM-DD')
    .requiredOption(SOURCE_OPTION_FLAGS, SOURCE_OPTION_HELP, collectSource)
    .option('--certificate-number <num>')
    .option('--consideration-amount <amount>')
    .option('--consideration-type <type>', `${CONSIDERATION_TYPES.join(' | ')} (with --consideration-amount)`)
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(transferShareSchema, {
          to_person_id: options.toPerson,
          sources: parseSources(options.source),
          transaction_date: options.transactionDate,
          certificate_number: options.certificateNumber,
          consideration_amount: parseNumber(options.considerationAmount),
          consideration_type: options.considerationType,
        });
        const result = await client.call(WRITE_CONTRACTS.shareTransfer, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Shares transferred.', meta: result.meta });
      }),
    );

  shares
    .command('redeem')
    .description('Redeem (cancel) shares from a person')
    .requiredOption('--person <personId>')
    .requiredOption('--transaction-date <date>', 'ISO date YYYY-MM-DD')
    .requiredOption(SOURCE_OPTION_FLAGS, SOURCE_OPTION_HELP, collectSource)
    .option('--consideration-amount <amount>')
    .option('--consideration-type <type>', `${CONSIDERATION_TYPES.join(' | ')} (with --consideration-amount)`)
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(redeemShareSchema, {
          person_id: options.person,
          sources: parseSources(options.source),
          transaction_date: options.transactionDate,
          consideration_amount: parseNumber(options.considerationAmount),
          consideration_type: options.considerationType,
        });
        const result = await client.call(WRITE_CONTRACTS.shareRedeem, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Shares redeemed.', meta: result.meta });
      }),
    );

  return shares;
}

export { parseSources };
