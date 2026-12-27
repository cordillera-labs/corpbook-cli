/** `corpbook governance meetings` — meetings plus attendees, notices, and agenda. */

import { readFileSync } from 'node:fs';
import { Command } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { CliError, EXIT } from '../errors.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { buildBody, buildPatchBody, parseArgument, parseBoolean, parseJson, parseList } from '../input.js';
import {
  ATTENDEE_ROLES,
  GOVERNING_BODIES,
  MEETING_ATTENDANCE_MODES,
  MEETING_FORMATS,
  MEETING_PLACEHOLDERS,
  MEETING_RECORD_FLOWS,
  MEETING_STATUSES,
  attendeeCreateSchema,
  meetingCreateSchema,
  noticeSendSchema,
  meetingUpdateSchema,
  recordIdSchema,
  saveAgendaSchema,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { BODYLESS_WRITES, WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

const MEETING_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.meetingList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'governing_body', header: 'BODY' },
  { key: 'meeting_date', header: 'DATE' },
  { key: 'status', header: 'STATUS' },
  { key: 'attendee_count', header: 'ATTENDEES' },
];

const ATTENDEE_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.meetingAttendeeList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'name', header: 'NAME' },
  { key: 'role', header: 'ROLE' },
  { key: 'present', header: 'PRESENT' },
];

const NOTICE_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.meetingNoticeList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'sent_at', header: 'SENT' },
  { key: 'recipient_count', header: 'RECIPIENTS' },
];

/** `corpbook governance meetings`: a section of the `governance` domain. */
export function registerMeetings(governance: Command): void {
  const meetings = governance
    .command('meetings')
    .description('Manage meetings, attendees, notices, and agendas')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  meetings
    .command('list')
    .description('List meetings')
    .option('--view <view>', 'all | upcoming | past (default: all)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.meetingList, { id: company }, {
          query: { view: command.opts().view },
        });
        emit(output, { data: result.data, columns: MEETING_COLUMNS, meta: result.meta });
      }),
    );

  meetings
    .command('get <meetingId>')
    .description('Show a meeting with nested documents, attendees, and agenda')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [meetingId] = command.args;
        const result = await client.call(READ_CONTRACTS.meetingGet, { id: company, meetingId });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  meetings
    .command('create')
    .description(
      'Create a meeting. The server enforces the lifecycle (planned → held → minutes_pending → record_complete).',
    )
    .requiredOption('--governing-body <body>', GOVERNING_BODIES.join(' | '))
    .requiredOption('--format <format>', MEETING_FORMATS.join(' | '))
    .option('--date <date>', 'ISO date YYYY-MM-DD')
    .option('--start-time <HH:MM>', 'Local start time on --date, in --timezone (24-hour clock)')
    .option('--starts-at <datetime>', 'Deprecated: use --start-time. ISO datetime with offset, converted to the local time in --timezone')
    .option('--timezone <tz>', 'IANA timezone, e.g. America/Vancouver (with --start-time)')
    .option('--location <location>', 'The place of an in_person or hybrid meeting, or the connection details of a virtual one')
    .option('--attendance <mode>', MEETING_ATTENDANCE_MODES.join(' | '))
    .option('--meeting-link <url>', 'https link to join a virtual or hybrid meeting')
    .option('--virtual <bool>', 'Deprecated: use --attendance. true makes an in_person meeting virtual; false makes a virtual or hybrid meeting in_person and clears its link')
    .option('--status <status>', MEETING_STATUSES.join(' | '))
    .option('--record-flow <flow>', MEETING_RECORD_FLOWS.join(' | '))
    .option('--has-recording <bool>')
    .option('--create-placeholders <list>', `Stub documents to create: ${MEETING_PLACEHOLDERS.join(', ')}`)
    .option('--agenda-id <id>', 'Existing agenda document')
    .option('--minutes-id <id>', 'Existing minutes document')
    .option('--transcript-id <id>', 'Existing transcript document')
    .option('--completion-resolution-id <id>', 'Existing completion resolution document')
    .option('--agenda-items <json>', 'Agenda items as a JSON array')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const body = buildBody(meetingCreateSchema, meetingBody(command.opts()));
        const result = await client.call(WRITE_CONTRACTS.meetingCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Meeting created.', meta: result.meta });
      }),
    );

  meetings
    .command('update <meetingId>')
    .description('Update a meeting (subject to lifecycle validation)')
    .option('--governing-body <body>', GOVERNING_BODIES.join(' | '))
    .option('--format <format>', MEETING_FORMATS.join(' | '))
    .option('--date <date>', 'ISO date YYYY-MM-DD')
    .option('--start-time <HH:MM>', 'Local start time on the meeting date, in --timezone (24-hour clock)')
    .option('--starts-at <datetime>', 'Deprecated: use --start-time. ISO datetime with offset, converted to the local time in --timezone')
    .option('--timezone <tz>', 'IANA timezone (with --start-time)')
    .option('--location <location>', 'The place of an in_person or hybrid meeting, or the connection details of a virtual one')
    .option('--attendance <mode>', MEETING_ATTENDANCE_MODES.join(' | '))
    .option('--meeting-link <url>', 'https link to join a virtual or hybrid meeting')
    .option('--virtual <bool>', 'Deprecated: use --attendance. true makes an in_person meeting virtual; false makes a virtual or hybrid meeting in_person and clears its link')
    .option('--status <status>', MEETING_STATUSES.join(' | '))
    .option('--record-flow <flow>', MEETING_RECORD_FLOWS.join(' | '))
    .option('--has-recording <bool>')
    .option('--create-placeholders <list>', `Stub documents to create: ${MEETING_PLACEHOLDERS.join(', ')}`)
    .option('--agenda-id <id>')
    .option('--minutes-id <id>')
    .option('--transcript-id <id>')
    .option('--completion-resolution-id <id>')
    .option('--agenda-items <json>', 'Agenda items as a JSON array')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [meetingId] = command.args;
        const body = buildPatchBody(meetingUpdateSchema, meetingBody(command.opts()));
        const result = await client.call(WRITE_CONTRACTS.meetingUpdate, { id: company, meetingId }, { body });
        emit(output, { data: result.data, successMessage: 'Meeting updated.', meta: result.meta });
      }),
    );

  meetings
    .command('set-agenda <meetingId>')
    .description('Save the agenda: its items and the agenda document')
    .requiredOption('--agenda-items <json>', 'Agenda items as a JSON array')
    .requiredOption('--title <title>', 'Agenda document title')
    .option('--markdown <text>', 'Agenda document body (or --markdown-file)')
    .option('--markdown-file <path>', 'Read the agenda document body from a file')
    .requiredOption('--doc-type <type>', 'agenda_directors | agenda_shareholders')
    .requiredOption('--event-date <date>', 'ISO date YYYY-MM-DD of the meeting')
    .option('--metadata <json>', 'Document metadata as a JSON object (default: {})')
    .option('--doc-id <id>', 'agenda_id of the meeting; required when the meeting has an agenda, omitted when it has none')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [meetingId] = command.args;
        const options = command.opts();
        const markdown =
          options.markdownFile !== undefined ? readFileSync(options.markdownFile, 'utf8') : options.markdown;
        const body = buildBody(saveAgendaSchema, {
          agenda_items: parseJson(options.agendaItems),
          title: options.title,
          markdown,
          doc_type: options.docType,
          event_date: options.eventDate,
          metadata: parseJson(options.metadata) ?? {},
          doc_id: options.docId,
        });
        const result = await client.call(WRITE_CONTRACTS.meetingAgendaSave, { id: company, meetingId }, { body });
        emit(output, { data: result.data, successMessage: 'Agenda updated.', meta: result.meta });
      }),
    );

  meetings
    .command('attendees <meetingId>')
    .description('List attendees')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [meetingId] = command.args;
        const result = await client.call(READ_CONTRACTS.meetingAttendeeList, { id: company, meetingId });
        emit(output, { data: result.data, columns: ATTENDEE_COLUMNS, meta: result.meta });
      }),
    );

  meetings
    .command('add-attendee <meetingId>')
    .description('Add an attendee: a name, a role, and the person record when there is one')
    .requiredOption('--name <name>', 'Name as recorded in the minutes')
    .requiredOption('--role <role>', ATTENDEE_ROLES.join(' | '))
    .option('--person <personId>', 'Person record, when the attendee is on the company list')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [meetingId] = command.args;
        const options = command.opts();
        const body = buildBody(attendeeCreateSchema, {
          name: options.name,
          role: options.role,
          person_id: options.person,
        });
        const result = await client.call(WRITE_CONTRACTS.meetingAttendeeAdd, { id: company, meetingId }, { body });
        emit(output, { data: result.data, successMessage: 'Attendee added.', meta: result.meta });
      }),
    );

  meetings
    .command('remove-attendee <meetingId> <attendeeId>')
    .description(
      'Remove an attendee from a meeting (editor). An API key needs the meetings write scope, as adding one does. ' +
        'To record a different person, remove the attendee and add that person.',
    )
    .action(
      action(async ({ client, output }, command) => {
        const company = parseArgument(recordIdSchema, requireCompany(command), 'company');
        const meetingId = parseArgument(recordIdSchema, command.args[0], 'meeting id');
        const attendeeId = parseArgument(recordIdSchema, command.args[1], 'attendee id');
        const result = await client.call(BODYLESS_WRITES.meetingAttendeeRemove, { id: company, meetingId, attendeeId });
        emit(output, { data: result.data, successMessage: 'Attendee removed.', meta: result.meta });
      }),
    );

  meetings
    .command('notices <meetingId>')
    .description('List notices issued for a meeting (governance meetings issue-notice sends one)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [meetingId] = command.args;
        const result = await client.call(READ_CONTRACTS.meetingNoticeList, { id: company, meetingId });
        emit(output, { data: result.data, columns: NOTICE_COLUMNS, meta: result.meta });
      }),
    );

  meetings
    .command('issue-notice <meetingId>')
    .description(
      'Email the notice of meeting to each recipient. An API key sends only with the `send` grant, which its owner grants at issuance; `write` does not imply it, and the delegation cap of its owner must also set the send opt-in. ' +
        'Pass --idempotency-key so a retry never sends twice.',
    )
    .requiredOption(
      '--recipients <json>',
      'JSON array of {name, to_address, person_id?, source? ("register"|"adhoc"), recipient_classes?}; ' +
        '`governance meetings notice-candidates` lists register recipients',
    )
    .option('--include-agenda <bool>', 'Attach the meeting agenda (default true; 422 when there is none)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [meetingId] = command.args;
        const options = command.opts();
        const body = buildBody(noticeSendSchema, {
          recipients: parseJson(options.recipients),
          include_agenda: parseBoolean(options.includeAgenda),
        });
        const result = await client.call(WRITE_CONTRACTS.meetingNoticeSend, { id: company, meetingId }, { body });
        emit(output, { data: result.data, successMessage: 'Notice sent.', meta: result.meta });
      }),
    );

  meetings
    .command('notice-candidates <meetingId>')
    .description('List candidate notice recipients')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [meetingId] = command.args;
        const result = await client.call(READ_CONTRACTS.meetingNoticeCandidateList, { id: company, meetingId },
        );
        emit(output, { data: result.data, meta: result.meta });
      }),
    );
}

/** Parse `--create-placeholders agenda,minutes` into the route's placeholder object. */
function parsePlaceholders(value: string | undefined): Record<string, boolean> | undefined {
  const names = parseList(value);
  return names === undefined ? undefined : Object.fromEntries(names.map((name) => [name, true]));
}

/**
 * The start of a meeting from its options. `--start-time` states the local time; `--starts-at` is the deprecated
 * instant, which the server converts, and the two never come together.
 */
function meetingStartOptions(options: Record<string, string | undefined>): { meeting_start_time?: string; meeting_starts_at?: string } {
  if (options.startTime !== undefined && options.startsAt !== undefined) {
    throw new CliError('Give the start with --start-time or --starts-at, not both.', EXIT.USAGE, 'BAD_ARG');
  }
  if (options.startsAt !== undefined) {
    process.stderr.write('warning: --starts-at is deprecated; use --start-time with --timezone.\n');
  }
  return { meeting_start_time: options.startTime, meeting_starts_at: options.startsAt };
}

/** The body fields `governance meetings create` and `governance meetings update` share, from their options. */
function meetingBody(options: Record<string, string | undefined>): Record<string, unknown> {
  return {
    governing_body: options.governingBody,
    meeting_format: options.format,
    meeting_date: options.date,
    ...meetingStartOptions(options),
    meeting_timezone: options.timezone,
    location: options.location,
    attendance_mode: options.attendance,
    meeting_link: options.meetingLink,
    virtual: parseBoolean(options.virtual),
    status: options.status,
    record_flow: options.recordFlow,
    has_recording: parseBoolean(options.hasRecording),
    create_placeholders: parsePlaceholders(options.createPlaceholders),
    agenda_id: options.agendaId,
    minutes_id: options.minutesId,
    transcript_id: options.transcriptId,
    completion_resolution_id: options.completionResolutionId,
    agenda_items: parseJson(options.agendaItems),
  };
}
