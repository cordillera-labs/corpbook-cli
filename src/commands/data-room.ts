/** `corpbook data-room` — assemble a lender-showcase data-room package. */

import { Command } from 'commander';
import { action } from '../context.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { buildBody, parseInteger } from '../input.js';
import {
  dataRoomPackageCreateSchema,
  dataRoomAddDocumentSchema,
  dataRoomAddExportSchema,
  dataRoomAddRecordViewSchema,
  DATA_ROOM_EXPORT_TYPES,
  DATA_ROOM_RECORD_SCOPES,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

const PACKAGE_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.dataRoomPackageList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'name', header: 'NAME' },
  { key: 'status', header: 'STATUS' },
  { key: 'purpose', header: 'PURPOSE' },
  { key: 'created_at', header: 'CREATED' },
];

export function registerDataRoom(program: Command): void {
  const dataRoom = program
    .command('data-room')
    .description('Assemble a data-room disclosure package (standard plan or higher)');

  // -- packages ------------------------------------------------------------
  const packages = dataRoom.command('packages').description('Manage data-room packages');

  packages
    .command('list <companyId>')
    .description('List a company\'s data-room packages')
    .action(
      action(async ({ client, output }, command) => {
        const [companyId] = command.args;
        const result = await client.call(READ_CONTRACTS.dataRoomPackageList, { id: companyId });
        emit(output, { data: result.data, columns: PACKAGE_COLUMNS, meta: result.meta });
      }),
    );

  packages
    .command('show <companyId> <packageId>')
    .description('Show a package with its attached documents, exports, and record views')
    .action(
      action(async ({ client, output }, command) => {
        const [companyId, packageId] = command.args;
        const result = await client.call(READ_CONTRACTS.dataRoomPackageGet, { id: companyId, packageId },
        );
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  packages
    .command('create <companyId>')
    .description('Create a data-room package')
    .requiredOption('--name <name>', 'Package name')
    .option('--purpose <purpose>', 'Short purpose (e.g. "Term loan diligence")')
    .option('--description <text>', 'Longer description')
    .option(
      '--preset <key>',
      'Preset template to seed the package slots (e.g. lender_financing)',
    )
    .action(
      action(async ({ client, output }, command) => {
        const [companyId] = command.args;
        const options = command.opts();
        const body = buildBody(dataRoomPackageCreateSchema, {
          name: options.name,
          purpose: options.purpose,
          description: options.description,
          preset_key: options.preset,
        });
        const result = await client.call(WRITE_CONTRACTS.dataRoomPackageCreate, { id: companyId }, {
          body,
        });
        emit(output, { data: result.data, successMessage: 'Package created.', meta: result.meta });
      }),
    );

  // -- documents -----------------------------------------------------------
  const documents = dataRoom
    .command('documents')
    .description('Attach uploaded documents to a package');

  documents
    .command('add <companyId> <packageId>')
    .description('Attach a company document to a package')
    .requiredOption('--document-id <uuid>', 'Document id to attach')
    .option('--slot-key <key>', 'Preset slot this document fills (e.g. articles)')
    .option('--sort-order <n>', 'Display order (integer, 0 or more)')
    .option('--pinned-file-id <uuid>', "Serve this exact file rather than the document's latest")
    .action(
      action(async ({ client, output }, command) => {
        const [companyId, packageId] = command.args;
        const options = command.opts();
        const body = buildBody(dataRoomAddDocumentSchema, {
          document_id: options.documentId,
          slot_key: options.slotKey,
          sort_order: parseInteger(options.sortOrder),
          pinned_file_id: options.pinnedFileId,
        });
        const result = await client.call(WRITE_CONTRACTS.dataRoomDocumentAdd, { id: companyId, packageId },
          { body },
        );
        emit(output, { data: result.data, successMessage: 'Document attached.', meta: result.meta });
      }),
    );

  // -- exports -------------------------------------------------------------
  const exports = dataRoom
    .command('exports')
    .description('Offer generated PDF exports in a package');

  exports
    .command('add <companyId> <packageId>')
    .description(`Add an export offering (${DATA_ROOM_EXPORT_TYPES.join(' | ')})`)
    .requiredOption('--export-type <type>', DATA_ROOM_EXPORT_TYPES.join(' | '))
    .option(
      '--meeting-id <uuid>',
      'Meeting the export covers (required for notice_compliance_summary, not allowed otherwise)',
    )
    .option('--sort-order <n>', 'Display order (integer)')
    .action(
      action(async ({ client, output }, command) => {
        const [companyId, packageId] = command.args;
        const options = command.opts();
        const body = buildBody(dataRoomAddExportSchema, {
          export_type: options.exportType,
          meeting_id: options.meetingId,
          sort_order: parseInteger(options.sortOrder),
        });
        const result = await client.call(WRITE_CONTRACTS.dataRoomExportAdd, { id: companyId, packageId },
          { body },
        );
        emit(output, { data: result.data, successMessage: 'Export offering added.', meta: result.meta });
      }),
    );

  // -- record views --------------------------------------------------------
  const recordViews = dataRoom
    .command('record-views')
    .description('Grant live read-only record scopes in a package');

  recordViews
    .command('add <companyId> <packageId>')
    .description(`Grant a live record scope (${DATA_ROOM_RECORD_SCOPES.join(' | ')})`)
    .requiredOption('--record-scope <scope>', DATA_ROOM_RECORD_SCOPES.join(' | '))
    .option('--sort-order <n>', 'Display order (integer)')
    .action(
      action(async ({ client, output }, command) => {
        const [companyId, packageId] = command.args;
        const options = command.opts();
        const body = buildBody(dataRoomAddRecordViewSchema, {
          record_scope: options.recordScope,
          sort_order: parseInteger(options.sortOrder),
        });
        const result = await client.call(WRITE_CONTRACTS.dataRoomRecordViewAdd, { id: companyId, packageId },
          { body },
        );
        emit(output, { data: result.data, successMessage: 'Record scope granted.', meta: result.meta });
      }),
    );
}
