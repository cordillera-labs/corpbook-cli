/** `people directors list`, `people directors deleted` and `people directors history` each render the column set of their own row. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { READ_RESPONSE_SAMPLES } from '@corpbook/contracts/testing/samples';
import { main } from './index.js';

const COMPANY_ID = '77777777-7777-4777-8777-777777777777';

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

const DIRECTOR_ID = '44444444-4444-4444-8444-444444444444';

/** The read sample of the route a URL reaches. */
function sampleFor(url: string): unknown {
  if (url.endsWith('/deleted')) return READ_RESPONSE_SAMPLES.directorDeletedList;
  if (url.endsWith('/events')) return READ_RESPONSE_SAMPLES.directorEventList;
  return READ_RESPONSE_SAMPLES.directorList;
}

describe('people directors list, deleted and history', () => {
  const originalFetch = globalThis.fetch;
  const originalArgv = process.argv;
  let logged: string[];

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_directors_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    logged = [];
    vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    globalThis.fetch = vi.fn(async (url: unknown) =>
      jsonResponse({ data: sampleFor(String(url)), error: null, meta: {} }),
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.argv = originalArgv;
    vi.restoreAllMocks();
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
    process.exitCode = 0;
  });

  async function run(argv: string[]): Promise<string[]> {
    process.argv = ['node', 'corpbook', ...argv];
    await main();
    return logged.join('\n').split('\n');
  }

  it('list renders the list column set, with the person name and residency of each row', async () => {
    const lines = await run(['people', 'directors', 'list', '--company', COMPANY_ID]);

    expect(process.exitCode).toBe(0);
    expect(lines[0]?.trim().split(/ {2,}/)).toEqual(['ID', 'NAME', 'APPOINTED', 'RESIGNED', 'CDN RESIDENT']);
    expect(lines[2], 'the name comes from the person').toContain('Jane Doe');
    expect(lines[2]).toContain('yes');
  });

  it('deleted renders the removed-directors column set, with the name and the time of the removal', async () => {
    const lines = await run(['people', 'directors', 'deleted', '--company', COMPANY_ID]);

    expect(process.exitCode).toBe(0);
    expect(lines[0]?.trim().split(/ {2,}/)).toEqual(['ID', 'NAME', 'APPOINTED', 'RESIGNED', 'REMOVED']);
    expect(lines[2], 'the name comes from the person').toContain('Jane Doe');
    expect(lines[2], 'the removal time comes from retracted_at').toContain(READ_RESPONSE_SAMPLES.directorDeletedList[0].retracted_at);
  });

  it('history renders one row per entry, oldest first, with the entry each correction or undo changes', async () => {
    const lines = await run(['people', 'directors', 'history', DIRECTOR_ID, '--company', COMPANY_ID]);
    const events = READ_RESPONSE_SAMPLES.directorEventList;

    expect(process.exitCode).toBe(0);
    expect(lines[0]?.trim().split(/ {2,}/)).toEqual(['ID', 'ENTRY', 'DATE', 'RECORDED', 'CHANGES ENTRY', 'COUNTS', 'REASON']);
    const rows = lines.slice(2).filter((line) => line.trim() !== '');
    expect(rows, 'one row per entry').toHaveLength(events.length);
    expect(rows.map((row) => row.trim().split(/ {2,}/)[0])).toEqual(events.map((event) => event.id));
    const correction = rows[2] ?? '';
    expect(correction, 'a correction names the entry it states again').toContain(events[2].corrects_event_id);
    expect(correction, 'an undone entry no longer counts').toContain('no');
    expect(rows[3], 'an undo names the entry it undoes').toContain(events[3].retracts_event_id);
  });

  it('list --json prints the payload as the server sent it', async () => {
    const lines = await run(['people', 'directors', 'list', '--company', COMPANY_ID, '--json']);

    expect(JSON.parse(lines.join('\n'))).toEqual({ data: READ_RESPONSE_SAMPLES.directorList, meta: {} });
  });
});
