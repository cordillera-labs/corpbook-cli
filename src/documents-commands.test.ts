/**
 * `documents list` and `governance resolutions list`: the archived opt-in and
 * several statuses. The documents route leaves archived documents out unless
 * the query sets `include_archived=true` or names `archived` in a repeated
 * `status`, so each command offers `--include-archived` and a `--status` that
 * takes several values.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { main } from './index.js';
import { sampleFetch } from './response-stubs.js';

const COMPANY_ID = '77777777-7777-4777-8777-777777777777';

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

describe('documents list and governance resolutions list', () => {
  const originalFetch = globalThis.fetch;
  const originalArgv = process.argv;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_documents_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    fetchMock = vi.fn(async () => jsonResponse({ data: [], error: null, meta: { total: 0, page: 1, per_page: 20 } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.argv = originalArgv;
    vi.restoreAllMocks();
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
    process.exitCode = 0;
  });

  /** The query string of the one request the command sent. */
  async function sentQuery(argv: string[]): Promise<URLSearchParams> {
    process.argv = ['node', 'corpbook', ...argv];
    await main();
    expect(process.exitCode, 'the command must succeed').toBe(0);
    expect(fetchMock, 'precondition: the command sends one request').toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as [unknown];
    return new URL(String(url)).searchParams;
  }

  const COMMANDS = [
    ['documents list', ['documents', 'list', '--company', COMPANY_ID]],
    ['governance resolutions list', ['governance', 'resolutions', 'list', '--company', COMPANY_ID]],
  ] as const;

  it.each(COMMANDS)('%s --include-archived sends include_archived=true', async (_label, argv) => {
    const search = await sentQuery([...argv, '--include-archived']);

    expect(search.getAll('include_archived')).toEqual(['true']);
  });

  it.each(COMMANDS)('%s sends no include_archived without the flag', async (_label, argv) => {
    const search = await sentQuery([...argv]);

    expect(search.has('include_archived')).toBe(false);
  });

  it.each(COMMANDS)('%s sends several --status values as a repeated status', async (_label, argv) => {
    const search = await sentQuery([...argv, '--status', 'archived', 'draft']);

    expect(search.getAll('status')).toEqual(['archived', 'draft']);
  });

  it.each(COMMANDS)('%s sends one --status value as one status', async (_label, argv) => {
    const search = await sentQuery([...argv, '--status', 'signed']);

    expect(search.getAll('status')).toEqual(['signed']);
  });

  it('documents list sends one --doc-type value as one doc_type', async () => {
    const search = await sentQuery(['documents', 'list', '--company', COMPANY_ID, '--doc-type', 'resolution_directors']);

    expect(search.getAll('doc_type')).toEqual(['resolution_directors']);
  });

  it('documents list sends several --doc-type values as a repeated doc_type', async () => {
    const search = await sentQuery([
      'documents', 'list', '--company', COMPANY_ID,
      '--doc-type', 'resolution_directors', 'resolution_members',
    ]);

    expect(search.getAll('doc_type')).toEqual(['resolution_directors', 'resolution_members']);
  });
});

/**
 * The two commands that send file bytes. The documents route reads a body as a file only when its type is
 * `application/octet-stream`, and takes the file name from `Content-Disposition`. The app's own upload sends the same.
 */
describe('documents upload and documents attach send the file as the upload routes read it', () => {
  const DOCUMENT_ID = '88888888-8888-4888-8888-888888888888';
  const originalFetch = globalThis.fetch;
  const originalArgv = process.argv;
  let directory: string;
  let fetchMock: ReturnType<typeof vi.fn>;
  let stderrText: string;

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_documents_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    stderrText = '';
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      stderrText += String(chunk);
      return true;
    });
    directory = mkdtempSync(join(tmpdir(), 'corpbook-file-bytes-'));
    fetchMock = vi.fn(sampleFetch());
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
    globalThis.fetch = originalFetch;
    process.argv = originalArgv;
    vi.restoreAllMocks();
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
    process.exitCode = 0;
  });

  /** The headers of the one request the command sent for a file of this name, built as `fetch` builds them. */
  async function sentHeaders(command: 'upload' | 'attach', fileName: string): Promise<Headers> {
    const filePath = join(directory, fileName);
    writeFileSync(filePath, '%PDF-1.4\n');
    const argv =
      command === 'upload'
        ? ['documents', 'upload', '--company', COMPANY_ID, '--file', filePath, '--title', 'Minutes', '--doc-type', 'minutes_directors']
        : ['documents', 'attach', DOCUMENT_ID, '--company', COMPANY_ID, '--file', filePath];
    process.argv = ['node', 'corpbook', ...argv];
    await main();
    expect(process.exitCode, `the command must succeed: ${stderrText}`).toBe(0);
    expect(fetchMock, 'precondition: the command sends one request').toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    return new Headers(init.headers);
  }

  const FILE_NAMES = ['minutes.pdf', 'scan.PNG', 'photo.jpeg', 'letter.docx', 'notes.txt', 'register.xlsx'];

  it.each(FILE_NAMES)('documents upload sends %s as octet-stream bytes with its name', async (fileName) => {
    const headers = await sentHeaders('upload', fileName);

    expect(headers.get('content-type')).toBe('application/octet-stream');
    expect(headers.get('content-disposition')).toBe(`attachment; filename="${fileName}"`);
  });

  it.each(FILE_NAMES)('documents attach sends %s as octet-stream bytes with its name', async (fileName) => {
    const headers = await sentHeaders('attach', fileName);

    expect(headers.get('content-type')).toBe('application/octet-stream');
    expect(headers.get('content-disposition')).toBe(`attachment; filename="${fileName}"`);
  });

  // A header holds Latin-1 characters only, and `fetch` throws on any other before it sends the request.
  // macOS puts U+202F in the name of each screenshot, and writes an accent as a combining mark.
  it.each([
    ['a decomposed accent, sent composed', 'Re\u0301solution.pdf', 'R\u00e9solution.pdf'],
    ['a character outside Latin-1, sent as _', 'Screenshot 5.08\u202fPM.png', 'Screenshot 5.08_PM.png'],
    ['a double quote, dropped', 'the "final" minutes.pdf', 'the final minutes.pdf'],
    ['a line break, dropped', 'minutes\n2026.pdf', 'minutes2026.pdf'],
  ])('documents upload takes a file name with %s', async (_label, fileName, expected) => {
    const headers = await sentHeaders('upload', fileName);

    expect(headers.get('content-disposition')).toBe(`attachment; filename="${expected}"`);
  });
});
