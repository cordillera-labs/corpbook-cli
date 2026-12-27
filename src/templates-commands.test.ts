/** The query-requiring `governance templates` commands, and the upload query, against their contracts. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { READ_RESPONSE_SAMPLES, WRITE_RESPONSE_SAMPLES } from '@corpbook/contracts/testing/samples';
import { main } from './index.js';
import { EXIT } from './errors.js';

const COMPANY_ID = '77777777-7777-4777-8777-777777777777';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('governance templates and documents upload queries', () => {
  const originalFetch = globalThis.fetch;
  const originalArgv = process.argv;
  let stderrText: string;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_template_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    stderrText = '';
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      stderrText += String(chunk);
      return true;
    });
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    fetchMock = vi.fn(async (url: unknown) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/agenda-templates')) return jsonResponse({ data: READ_RESPONSE_SAMPLES.agendaTemplateList, error: null, meta: {} });
      if (path.endsWith('/required-agenda-items')) return jsonResponse({ data: READ_RESPONSE_SAMPLES.requiredAgendaItemList, error: null, meta: {} });
      if (path.endsWith('/documents')) return jsonResponse({ data: WRITE_RESPONSE_SAMPLES.documentUpload, error: null, meta: { created: true } }, 201);
      return jsonResponse({ data: [], error: null, meta: {} });
    });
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

  async function runMain(argv: string[]): Promise<void> {
    process.argv = ['node', 'corpbook', ...argv];
    await main();
  }

  it('governance templates agenda without --language exits 2 before any request', async () => {
    await runMain(['governance', 'templates', 'agenda', '--company', COMPANY_ID, '--governing-body', 'directors', '--meeting-format', 'regular']);

    expect(process.exitCode).toBe(EXIT.USAGE);
    expect(stderrText).toContain("required option '--language <code>' not specified");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([['--governing-body'], ['--meeting-format']])('governance templates agenda without %s exits 2', async (omitted) => {
    const options: Record<string, string> = { '--language': 'en', '--governing-body': 'directors', '--meeting-format': 'regular' };
    delete options[omitted];

    await runMain(['governance', 'templates', 'agenda', '--company', COMPANY_ID, ...Object.entries(options).flat()]);

    expect(process.exitCode).toBe(EXIT.USAGE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('governance templates agenda with its three options sends language, governing_body and meeting_format', async () => {
    await runMain([
      'governance', 'templates', 'agenda', '--company', COMPANY_ID,
      '--language', 'en', '--governing-body', 'directors', '--meeting-format', 'regular',
    ]);

    expect(process.exitCode, stderrText).toBe(EXIT.SUCCESS);
    const search = new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams;
    expect(Object.fromEntries(search)).toEqual({ language: 'en', governing_body: 'directors', meeting_format: 'regular' });
  });

  it('governance templates resolution without --governing-body exits 2', async () => {
    await runMain(['governance', 'templates', 'resolution', '--company', COMPANY_ID, '--language', 'en']);

    expect(process.exitCode).toBe(EXIT.USAGE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('governance templates actions without --language exits 2', async () => {
    await runMain(['governance', 'templates', 'actions', '--company', COMPANY_ID]);

    expect(process.exitCode).toBe(EXIT.USAGE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('governance templates required-items with neither --meeting nor the pair exits 7 before any request', async () => {
    await runMain(['governance', 'templates', 'required-items', '--company', COMPANY_ID]);

    expect(process.exitCode).toBe(EXIT.VALIDATION);
    expect(fetchMock, 'precondition: the invalid query reached no request').not.toHaveBeenCalled();
  });

  it('governance templates required-items with --meeting sends meeting_id', async () => {
    await runMain(['governance', 'templates', 'required-items', '--company', COMPANY_ID, '--meeting', 'm1']);

    expect(process.exitCode, stderrText).toBe(EXIT.SUCCESS);
    expect(Object.fromEntries(new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams)).toEqual({ meeting_id: 'm1' });
  });

  it('governance templates required-items with the pair sends governing_body and meeting_format', async () => {
    await runMain(['governance', 'templates', 'required-items', '--company', COMPANY_ID, '--governing-body', 'directors', '--meeting-format', 'regular']);

    expect(process.exitCode, stderrText).toBe(EXIT.SUCCESS);
    expect(Object.fromEntries(new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams)).toEqual({ governing_body: 'directors', meeting_format: 'regular' });
  });

  describe('documents upload', () => {
    let directory: string;
    let filePath: string;

    beforeEach(() => {
      directory = mkdtempSync(join(tmpdir(), 'corpbook-upload-'));
      filePath = join(directory, 'minutes.pdf');
      writeFileSync(filePath, '%PDF-1.4\n');
    });

    afterEach(() => {
      rmSync(directory, { recursive: true, force: true });
    });

    it('sends title, doc_type and event_date in the query that the documentUpload contract states', async () => {
      await runMain([
        'documents', 'upload', '--company', COMPANY_ID,
        '--file', filePath, '--title', 'Annual minutes', '--doc-type', 'minutes_directors', '--event-date', '2026-03-01',
      ]);

      expect(process.exitCode, stderrText).toBe(EXIT.SUCCESS);
      const search = new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams;
      expect(Object.fromEntries(search)).toEqual({ title: 'Annual minutes', doc_type: 'minutes_directors', event_date: '2026-03-01' });
    });

    it('a title the contract denies exits 7 before any request', async () => {
      await runMain(['documents', 'upload', '--company', COMPANY_ID, '--file', filePath, '--title', '', '--doc-type', 'minutes_directors']);

      expect(process.exitCode).toBe(EXIT.VALIDATION);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
