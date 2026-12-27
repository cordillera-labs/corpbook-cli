/**
 * `corpbook feedback`: report a defect, a UX problem or a feature request, and list the reports this key submitted.
 *
 * `submit` posts to `POST /api/account/feedback`, the route a signed-in person's `/feedback` page also uses. Any API key may submit,
 * at any key level. The server records the key, the user agent (`corpbook-cli/<version>`) and the time, so the body carries none of
 * them. `list` reads `GET /api/account/feedback`: a key scoped to named companies lists only the reports it submitted itself.
 * `comment` and `comments` add to and read the thread of one report that `list` shows, at `/api/account/feedback/[reportId]/comments`.
 */

import { readFileSync } from 'node:fs';
import { Command } from 'commander';
import { FEEDBACK_KINDS, FEEDBACK_SEVERITIES } from '@corpbook/contracts/feedback';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';
import { action } from '../context.js';
import { CliError, EXIT } from '../errors.js';
import { buildBody, parseArgument } from '../input.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { feedbackCommentCreateSchema, feedbackCreateSchema, feedbackCursorIdSchema, feedbackCursorSchema, feedbackReportIdSchema } from '../schemas.js';

const FEEDBACK_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.feedbackList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'kind', header: 'KIND' },
  { key: 'severity', header: 'SEVERITY' },
  { key: 'status', header: 'STATUS' },
  { key: 'title', header: 'TITLE' },
  { key: 'comment_count', header: 'COMMENTS' },
  { key: 'answer_requested', header: 'ANSWER REQUESTED' },
  { key: 'created_at', header: 'CREATED' },
];

const COMMENT_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.feedbackCommentList>>[] = [
  { key: 'created_at', header: 'CREATED' },
  { key: 'kind', header: 'KIND' },
  { key: 'body', header: 'COMMENT' },
];

/** The text from `--body` or `--body-file`. Exactly one names it. */
function bodyFrom(options: { body?: string; bodyFile?: string }): string {
  if (options.body !== undefined && options.bodyFile !== undefined) {
    throw new CliError('Give the text with --body or --body-file, not both.', EXIT.USAGE, 'BAD_ARG');
  }
  if (options.bodyFile !== undefined) {
    try {
      return readFileSync(options.bodyFile, 'utf8');
    } catch {
      throw new CliError(`Could not read --body-file ${options.bodyFile}.`, EXIT.USAGE, 'BAD_ARG');
    }
  }
  if (options.body === undefined) {
    throw new CliError('Give the text with --body or --body-file.', EXIT.USAGE, 'BAD_ARG');
  }
  return options.body;
}

export function registerFeedback(program: Command): void {
  const feedback = program
    .command('feedback')
    .description('Report a defect, a UX problem or a feature request, list the reports this key submitted, and follow up on them');

  feedback
    .command('submit')
    .description(
      'Send a report. Use it for a defect or a confusing flow you meet while using Corpbook. Any API key may submit, at any key level. ' +
        'A report that names a company needs a key that reaches it; otherwise the server answers 403.',
    )
    .requiredOption('--kind <kind>', `What the report is about: ${FEEDBACK_KINDS.join(' | ')}`)
    .requiredOption('--title <title>', 'A short summary (1 to 200 characters)')
    .option('--body <text>', 'The details (1 to 10,000 characters). Give this or --body-file')
    .option('--body-file <path>', 'Read the details from a file. Give this or --body')
    .option('--severity <severity>', `How bad it is, for a bug or a ux report: ${FEEDBACK_SEVERITIES.join(' | ')}`)
    .option('--company <id>', 'The company the report concerns (a UUID)')
    .action(
      action(async ({ client, output }, command) => {
        const options = command.opts();
        const body = buildBody(feedbackCreateSchema, {
          kind: options.kind,
          title: options.title,
          body: bodyFrom(options),
          severity: options.severity,
          company_id: options.company,
        });
        const result = await client.call(WRITE_CONTRACTS.feedbackCreate, {}, { body });
        emit(output, { data: result.data, successMessage: 'Report sent.', meta: result.meta });
      }),
    );

  feedback
    .command('list')
    .description(
      'List the reports of this key owner, newest first, 50 at a time. A key scoped to named companies lists only the reports it submitted. ' +
        'For the next page, pass the CREATED and ID values of the last row as --before and --before-id.',
    )
    .option('--before <instant>', 'Only reports older than this instant (ISO 8601 UTC, such as 2026-10-17T12:00:00.123456Z)')
    .option('--before-id <id>', 'With --before: the ID of the last row of the previous page (a UUID), so rows that share one instant are not skipped')
    .action(
      action(async ({ client, output }, command) => {
        const options = command.opts();
        const before = options.before === undefined ? undefined : parseArgument(feedbackCursorSchema, options.before, '--before');
        const before_id = options.beforeId === undefined ? undefined : parseArgument(feedbackCursorIdSchema, options.beforeId, '--before-id');
        if (before_id !== undefined && before === undefined) {
          throw new CliError('--before-id needs --before.', EXIT.USAGE, 'BAD_ARG');
        }
        const result = await client.call(READ_CONTRACTS.feedbackList, {}, { query: { before, before_id } });
        emit(output, { data: result.data, columns: FEEDBACK_COLUMNS, meta: result.meta });
      }),
    );

  feedback
    .command('comment <reportId>')
    .description(
      'Add an update to a report: new evidence, a re-test result, or the answer to a question from staff. Any API key may comment, at any key level, ' +
        'on a report that `feedback list` shows it.',
    )
    .option('--body <text>', 'The update (1 to 10,000 characters). Give this or --body-file')
    .option('--body-file <path>', 'Read the update from a file. Give this or --body')
    .action(
      action(async ({ client, output }, command) => {
        const reportId = parseArgument(feedbackReportIdSchema, command.args[0], '<reportId>');
        const body = buildBody(feedbackCommentCreateSchema, { body: bodyFrom(command.opts()) });
        const result = await client.call(WRITE_CONTRACTS.feedbackCommentCreate, { reportId }, { body });
        emit(output, { data: result.data, successMessage: 'Comment added.', meta: result.meta });
      }),
    );

  feedback
    .command('comments <reportId>')
    .description('List the comments on a report, oldest first: your own, and the replies and questions from staff')
    .action(
      action(async ({ client, output }, command) => {
        const reportId = parseArgument(feedbackReportIdSchema, command.args[0], '<reportId>');
        const result = await client.call(READ_CONTRACTS.feedbackCommentList, { reportId });
        emit(output, { data: result.data, columns: COMMENT_COLUMNS, meta: result.meta });
      }),
    );
}
