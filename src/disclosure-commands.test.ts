/**
 * The commands the disclosure plan adds or reshapes, driven through the real
 * commander program with a stubbed `fetch`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RESOLUTION_DOCUMENT_TYPES } from '@corpbook/contracts/documents';
import { buildProgram } from './index.js';
import { envelopeOf, sampleOf } from './response-stubs.js';

const COMPANY_ID = '77777777-7777-4777-8777-777777777777';
const DIRECTOR_ID = '99999999-9999-4999-8999-999999999999';
const DOCUMENT_ID = '55555555-5555-4555-8555-555555555555';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function run(argv: string[]): Promise<void> {
  const program = buildProgram();
  program.exitOverride();
  await program.parseAsync(['node', 'corpbook', ...argv]);
}

describe('disclosure commands', () => {
  const originalFetch = globalThis.fetch;
  let logged: string[];
  let errored: string[];

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_disclosure_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    logged = [];
    errored = [];
    vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      errored.push(String(chunk));
      return true;
    });
  });

  afterEach(() => {
    // A stub that its route's contract does not parse exits 12, so a test cannot assert against a payload the server never sends.
    expect(process.exitCode === 12, 'a stub did not parse through its contract: use the route response sample').toBe(false);
    vi.restoreAllMocks();
    globalThis.fetch = originalFetch;
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
    process.exitCode = 0;
  });

  // -- governance approvals link (item 9d) ------------------------------------

  describe('governance approvals link', () => {
    it('sends resource_type, resource_id and document_id from --record and --approved-by', async () => {
      const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('recordApprovalLink'), { created: true }), 201));
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      await run(['governance', 'approvals', 'link', '--company', COMPANY_ID, '--record', `director:${DIRECTOR_ID}`, '--approved-by', DOCUMENT_ID]);

      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe(`https://api.test/api/companies/${COMPANY_ID}/record-approvals`);
      expect((init as RequestInit).method).toBe('POST');
      expect(JSON.parse((init as RequestInit).body as string)).toEqual({
        resource_type: 'director',
        resource_id: DIRECTOR_ID,
        document_id: DOCUMENT_ID,
      });
    });

    it('links an incorporation instrument through the unchanged body', async () => {
      const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('recordApprovalLink'), { created: true }), 201));
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      await run(['governance', 'approvals', 'link', '--company', COMPANY_ID, '--record', `director:${DIRECTOR_ID}`, '--approved-by', DOCUMENT_ID]);

      const [, init] = fetchMock.mock.calls[0]!;
      expect(Object.keys(JSON.parse((init as RequestInit).body as string)).sort()).toEqual(['document_id', 'resource_id', 'resource_type']);
    });

    it('names the two incorporation instruments, their statutes and the date rule in its help', () => {
      const program = buildProgram();
      const link = program.commands
        .find((command) => command.name() === 'governance')
        ?.commands.find((command) => command.name() === 'approvals')
        ?.commands.find((command) => command.name() === 'link');
      expect(link, 'precondition: the link command exists').toBeDefined();
      const help = link?.description() ?? '';
      expect(help).toContain('filing_notice_of_articles for a BC company (BCBCA)');
      expect(help).toContain('filing_articles for an Ontario company (OBCA)');
      expect(help).toContain("appointed on the company's incorporation date");
    });

    it.each([
      ['a value with no type prefix', DIRECTOR_ID],
      ['an unknown type', `spaceship:${DIRECTOR_ID}`],
      ['an empty id', 'director:'],
    ])('denies %s as a usage error before any request', async (_label, record) => {
      const fetchMock = vi.fn(async () => jsonResponse({ data: null, error: null, meta: {} }));
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      await run(['governance', 'approvals', 'link', '--company', COMPANY_ID, '--record', record, '--approved-by', DOCUMENT_ID]).catch(
        () => undefined,
      );

      expect(fetchMock).not.toHaveBeenCalled();
      expect(process.exitCode, 'precondition: the run failed').not.toBe(0);
      expect(process.exitCode).toBe(2);
      expect(errored.join('')).toContain('--record');
    });
  });

  // -- settings access list (item 9e) ----------------------------------------

  it('settings access list reads the endpoint corpbook_list_company_access reads', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('companyAccessList'))));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run(['settings', 'access', 'list', '--company', COMPANY_ID, '--json']);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`https://api.test/api/companies/${COMPANY_ID}/access`);
    expect((init as RequestInit).method).toBe('GET');
    expect(JSON.parse(logged.join('\n')).data).toEqual(sampleOf('companyAccessList'));
  });

  // -- the resolution list (item 8a) -------------------------------------------

  describe('governance resolutions list', () => {
    /** 25 documents, newest first: resolutions sit at the oldest end, past the 20-row default page. */
    const DOCUMENT_ROW = (sampleOf('documentList') as Array<Record<string, unknown>>)[0] ?? {};
    const DOCUMENTS = [
      ...Array.from({ length: 22 }, (_, index) => ({ ...DOCUMENT_ROW, id: `minutes-${index}`, doc_type: 'minutes_directors' })),
      { ...DOCUMENT_ROW, id: 'resolution-old-1', doc_type: 'resolution_directors' },
      { ...DOCUMENT_ROW, id: 'resolution-old-2', doc_type: 'resolution_members' },
      { ...DOCUMENT_ROW, id: 'resolution-old-3', doc_type: 'resolution_shareholders' },
    ];

    it('sends the three resolution types as a repeated doc_type', async () => {
      const fetchMock = vi.fn(async () => jsonResponse({ data: [], error: null, meta: {} }));
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      await run(['governance', 'resolutions', 'list', '--company', COMPANY_ID]);

      const [url] = fetchMock.mock.calls[0]!;
      const pairs = new URL(String(url)).searchParams.getAll('doc_type');
      expect(RESOLUTION_DOCUMENT_TYPES, 'precondition: three resolution types').toHaveLength(3);
      expect(pairs).toEqual([...RESOLUTION_DOCUMENT_TYPES]);
    });

    it('returns a resolution older than the 20th-newest document, under a fixture of more than 20 documents', async () => {
      expect(DOCUMENTS.length, 'precondition: more than one default page of documents').toBeGreaterThan(20);
      const fetchMock = vi.fn(async (input: string | URL | Request) => {
        const url = new URL(String(input));
        const types = url.searchParams.getAll('doc_type');
        const matching = types.length === 0 ? DOCUMENTS : DOCUMENTS.filter((document) => types.includes(document.doc_type));
        const perPage = Number(url.searchParams.get('per_page') ?? 20);
        return jsonResponse({ data: matching.slice(0, perPage), error: null, meta: { total: matching.length, per_page: perPage } });
      });
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      await run(['governance', 'resolutions', 'list', '--company', COMPANY_ID, '--json']);

      const ids = (JSON.parse(logged.join('\n')).data as { id: string }[]).map((document) => document.id);
      expect(ids).toEqual(['resolution-old-1', 'resolution-old-2', 'resolution-old-3']);
    });
  });

  // -- meta and pagination (item 10c) ------------------------------------------

  describe('meta travels with data under --json', () => {
    /** 120 people, so the fixture list is longer than one page of 50. */
    const PERSON_ROW = (sampleOf('personList') as Array<Record<string, unknown>>)[0] ?? {};
    const PEOPLE = Array.from({ length: 120 }, (_, index) => ({ ...PERSON_ROW, id: `p${index}`, full_name: `Person ${index}` }));

    it('returns meta with the total beside data, for a paginated list longer than one page', async () => {
      expect(PEOPLE.length, 'precondition: the fixture list is longer than one page').toBeGreaterThan(50);
      const fetchMock = vi.fn(async (input: string | URL | Request) => {
        const url = new URL(String(input));
        const perPage = Number(url.searchParams.get('per_page') ?? 50);
        const page = Number(url.searchParams.get('page') ?? 1);
        return jsonResponse({
          data: PEOPLE.slice((page - 1) * perPage, page * perPage),
          error: null,
          meta: { total: PEOPLE.length, page, per_page: perPage },
        });
      });
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      await run(['people', 'individuals', 'list', '--company', COMPANY_ID, '--page', '2', '--per-page', '25', '--json']);

      const [url] = fetchMock.mock.calls[0]!;
      expect(new URL(String(url)).searchParams.get('page')).toBe('2');
      expect(new URL(String(url)).searchParams.get('per_page')).toBe('25');
      const printed = JSON.parse(logged.join('\n'));
      expect(printed.data).toHaveLength(25);
      expect(printed.meta).toEqual({ total: 120, page: 2, per_page: 25 });
    });

    it('emits an empty meta object when the response carries an empty meta', async () => {
      globalThis.fetch = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('profileGet')))) as unknown as typeof fetch;
      await run(['whoami', '--json']);
      expect(JSON.parse(logged.join('\n'))).toEqual({ data: sampleOf('profileGet'), meta: {} });
    });

    it('a page past the end reaches the caller as the PAGE_OUT_OF_RANGE error, not an empty list', async () => {
      globalThis.fetch = vi.fn(async () =>
        jsonResponse({ data: null, error: { code: 'PAGE_OUT_OF_RANGE', message: 'Page 9 is past the last page.' }, meta: {} }, 416),
      ) as unknown as typeof fetch;

      await run(['documents', 'list', '--company', COMPANY_ID, '--page', '9', '--json']);

      expect(process.exitCode, 'precondition: the run failed').not.toBe(0);
      expect(errored.join('')).toContain('PAGE_OUT_OF_RANGE');
      // Under --json stdout holds the error object and no `data`, so nothing reads as an empty list.
      expect(JSON.parse(logged.join('\n'))).toEqual({
        error: { code: 'PAGE_OUT_OF_RANGE', message: 'Page 9 is past the last page.' },
      });
    });
  });
});
