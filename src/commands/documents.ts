/** `corpbook documents` and `corpbook documents tags` — document records, files, versions, tags. */

import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { Command } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { buildBody, buildPatchBody, parseInteger, parseJson } from '../input.js';
import {
  DOCUMENT_STATUSES,
  assignDocumentTagSchema,
  createAuthoredDocumentSchema,
  patchDocumentSchema,
  tagCreateSchema,
  tagUpdateSchema,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { BODYLESS_WRITES, WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

/** The columns of a document list: `documents list`, and the resolution list over the same route. */
export const DOCUMENT_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.documentList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'title', header: 'TITLE' },
  { key: 'doc_type', header: 'TYPE' },
  { key: 'status', header: 'STATUS' },
  { key: 'event_date', header: 'EVENT DATE' },
];

const FILE_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.documentFileList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'file_name', header: 'FILE' },
  { key: 'file_format', header: 'FORMAT' },
  { key: 'sanitize_status', header: 'SANITIZED' },
];

const VERSION_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.documentVersionList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'version_number', header: 'VER' },
  { key: 'change_summary', header: 'SUMMARY' },
  { key: 'created_at', header: 'CREATED' },
];

const TAG_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.tagList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'name', header: 'NAME' },
  { key: 'path', header: 'PATH' },
];

/** The file at a path, as the client sends it to an upload route. */
function readFileOption(path: string): { name: string; bytes: Uint8Array } {
  return { name: basename(path), bytes: readFileSync(path) };
}

/** Ends the help of each command that reads one document. */
const MEETING_DOCUMENT_NOTE = ' (permission to read meetings is enough for a document of a meeting)';

/** `corpbook documents`: the domain, which holds the `tags` group too. Returns the group. */
export function registerDocuments(program: Command): Command {
  const documents = program
    .command('documents')
    .description('Manage document records, files, versions, and tag assignments')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  documents
    .command('list')
    .description('List documents (paginated)')
    .option('--query <text>', 'Free-text search')
    .option('--tag <path>', 'Filter by tag path')
    .option('--doc-type <type...>', 'One or more document types, e.g. resolution_directors')
    .option('--status <status...>', `One or more of ${DOCUMENT_STATUSES.join(' | ')}`)
    .option('--include-archived', 'Include archived documents, which the list leaves out by default')
    .option('--page <n>')
    .option('--per-page <n>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const result = await client.call(READ_CONTRACTS.documentList, { id: company }, {
          query: {
            q: options.query,
            tag: options.tag,
            doc_type: options.docType,
            status: options.status,
            include_archived: options.includeArchived ? true : undefined,
            page: parseInteger(options.page),
            per_page: parseInteger(options.perPage),
          },
        });
        emit(output, { data: result.data, columns: DOCUMENT_COLUMNS, meta: result.meta });
      }),
    );

  documents
    .command('get <docId>')
    .description(`Show a document with its tags${MEETING_DOCUMENT_NOTE}`)
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [docId] = command.args;
        const result = await client.call(READ_CONTRACTS.documentGet, { id: company, docId });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  documents
    .command('create')
    .description('Create an authored (markdown) document')
    .requiredOption('--title <title>')
    .requiredOption('--doc-type <type>', 'Document type, e.g. resolution_directors')
    .option('--status <status>', DOCUMENT_STATUSES.join(' | '))
    .option('--event-date <date>', 'ISO date YYYY-MM-DD')
    .option('--markdown <text>', 'Inline markdown body')
    .option('--markdown-file <path>', 'Read markdown body from a file')
    .option('--metadata <json>', 'Inline JSON metadata')
    .option('--change-summary <text>', 'At most 1000 characters')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const markdown =
          options.markdownFile !== undefined
            ? readFileSync(options.markdownFile, 'utf8')
            : options.markdown;
        const body = buildBody(createAuthoredDocumentSchema, {
          title: options.title,
          doc_type: options.docType,
          status: options.status,
          event_date: options.eventDate,
          current_markdown: markdown,
          metadata: parseJson(options.metadata),
          change_summary: options.changeSummary,
        });
        const result = await client.call(WRITE_CONTRACTS.documentCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Document created.', meta: result.meta });
      }),
    );

  documents
    .command('upload')
    .description('Upload a file as a new document (PDF/image/Office)')
    .requiredOption('--file <path>', 'Path to the file to upload')
    .requiredOption('--title <title>')
    .requiredOption('--doc-type <type>')
    .option('--event-date <date>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const result = await client.call(BODYLESS_WRITES.documentUpload, { id: company }, {
          query: { title: options.title, doc_type: options.docType, event_date: options.eventDate },
          file: readFileOption(options.file),
        });
        emit(output, { data: result.data, successMessage: 'Document uploaded.', meta: result.meta });
      }),
    );

  documents
    .command('update <docId>')
    .description('Update a document (new content creates a new version)')
    .option('--title <title>')
    .option('--doc-type <type>', 'Document type, e.g. resolution_directors')
    .option('--status <status>', DOCUMENT_STATUSES.join(' | '))
    .option('--event-date <date>', 'ISO date YYYY-MM-DD')
    .option('--markdown <text>', 'Inline markdown body')
    .option('--markdown-file <path>', 'Read markdown body from a file')
    .option('--metadata <json>', 'Inline JSON metadata')
    .option('--change-summary <text>', 'At most 1000 characters')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [docId] = command.args;
        const options = command.opts();
        const markdown =
          options.markdownFile !== undefined
            ? readFileSync(options.markdownFile, 'utf8')
            : options.markdown;
        const body = buildPatchBody(patchDocumentSchema, {
          title: options.title,
          doc_type: options.docType,
          status: options.status,
          event_date: options.eventDate,
          current_markdown: markdown,
          metadata: parseJson(options.metadata),
          change_summary: options.changeSummary,
        });
        const result = await client.call(WRITE_CONTRACTS.documentUpdate, { id: company, docId }, { body });
        emit(output, { data: result.data, successMessage: 'Document updated.', meta: result.meta });
      }),
    );

  documents
    .command('files <docId>')
    .description(`List files attached to a document${MEETING_DOCUMENT_NOTE}`)
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [docId] = command.args;
        const result = await client.call(READ_CONTRACTS.documentFileList, { id: company, docId });
        emit(output, { data: result.data, columns: FILE_COLUMNS, meta: result.meta });
      }),
    );

  documents
    .command('attach <docId>')
    .description('Attach an additional file to an existing document')
    .requiredOption('--file <path>', 'Path to the file')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [docId] = command.args;
        const options = command.opts();
        const result = await client.call(BODYLESS_WRITES.documentFileAttach, { id: company, docId }, {
          file: readFileOption(options.file),
        });
        emit(output, { data: result.data, successMessage: 'File attached.', meta: result.meta });
      }),
    );

  documents
    .command('download <docId> <fileId>')
    .description(`Download a file to disk${MEETING_DOCUMENT_NOTE}`)
    .requiredOption('--out <path>', 'Output file path')
    .action(
      action(async ({ client, output, mode }, command) => {
        const company = requireCompany(command);
        const [docId, fileId] = command.args;
        const options = command.opts();
        const result = await client.download(READ_CONTRACTS.documentFileDownload, { id: company, docId, fileId });
        writeFileSync(options.out, result.data);
        if (mode === 'json') {
          emit(output, { data: { path: options.out, bytes: result.data.length } });
        } else {
          emit(output, { data: null, successMessage: `Saved ${result.data.length} bytes to ${options.out}` });
        }
      }),
    );

  documents
    .command('versions <docId>')
    .description(`List version history for an authored document${MEETING_DOCUMENT_NOTE}`)
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [docId] = command.args;
        const result = await client.call(READ_CONTRACTS.documentVersionList, { id: company, docId });
        emit(output, { data: result.data, columns: VERSION_COLUMNS, meta: result.meta });
      }),
    );

  documents
    .command('version <docId> <versionId>')
    .description(`Show a specific version with decompressed content${MEETING_DOCUMENT_NOTE}`)
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [docId, versionId] = command.args;
        const result = await client.call(READ_CONTRACTS.documentVersionGet, { id: company, docId, versionId });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  documents
    .command('tag <docId>')
    .description('Assign an existing tag to a document')
    .requiredOption('--tag-id <id>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [docId] = command.args;
        const body = buildBody(assignDocumentTagSchema, { tag_id: command.opts().tagId });
        const result = await client.call(WRITE_CONTRACTS.documentTagAssign, { id: company, docId }, { body });
        emit(output, { data: result.data, successMessage: 'Tag assigned.', meta: result.meta });
      }),
    );

  return documents;
}

/** `corpbook documents tags`: a group of the `documents` domain, which holds the company option. */
export function registerTags(documents: Command): void {
  const tags = documents
    .command('tags')
    .description('Manage the document tag tree');

  tags
    .command('list')
    .description('List tags (flat, ordered by path)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.tagList, { id: company });
        emit(output, { data: result.data, columns: TAG_COLUMNS, meta: result.meta });
      }),
    );

  tags
    .command('create')
    .description('Create a tag (optionally under a parent path)')
    .requiredOption('--name <name>')
    .option('--parent-path <path>', 'Parent tag path (ltree)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(tagCreateSchema, {
          name: options.name,
          parent_path: options.parentPath,
        });
        const result = await client.call(WRITE_CONTRACTS.tagCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Tag created.', meta: result.meta });
      }),
    );

  tags
    .command('rename <tagId>')
    .description('Rename a tag, move it under another parent path, or both')
    .option('--name <name>', 'New name')
    .option('--parent-path <path>', 'New parent tag path (ltree)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [tagId] = command.args;
        const options = command.opts();
        const body = buildPatchBody(tagUpdateSchema, { name: options.name, parent_path: options.parentPath });
        const result = await client.call(WRITE_CONTRACTS.tagUpdate, { id: company, tagId }, { body });
        emit(output, { data: result.data, successMessage: 'Tag updated.', meta: result.meta });
      }),
    );
}
