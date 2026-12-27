/**
 * End-to-end command wiring test: drives the real commander program with a
 * stubbed global fetch (no network), proving auth headers, routing, idempotency,
 * and output all flow through correctly.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildProgram } from './index.js';
import { maskKey } from './commands/misc.js';
import { envelopeOf, sampleOf } from './response-stubs.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// The CLI validates ids as UUIDs before it sends them, as the routes do.
const MAILING_ADDRESS_ID = '11111111-1111-4111-8111-111111111111';
const DELIVERY_ADDRESS_ID = '22222222-2222-4222-8222-222222222222';
const PERSON_ID = '33333333-3333-4333-8333-333333333333';
const SHARE_CLASS_ID = '44444444-4444-4444-8444-444444444444';
const DOCUMENT_ID = '55555555-5555-4555-8555-555555555555';
const MEETING_ID = '66666666-6666-4666-8666-666666666666';
const COMPANY_ID = '77777777-7777-4777-8777-777777777777';
const ATTENDEE_ID = '88888888-8888-4888-8888-888888888888';
const DIRECTOR_EVENT_ID = '99999999-9999-4999-8999-999999999999';

async function run(argv: string[]): Promise<void> {
  const program = buildProgram();
  program.exitOverride();
  await program.parseAsync(['node', 'corpbook', ...argv]);
}

describe('command integration', () => {
  const originalFetch = globalThis.fetch;
  let logged: string[];
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_integration_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    logged = [];
    logSpy = vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
  });

  afterEach(() => {
    // A stub that its route's contract does not parse exits 12, so a test cannot assert against a payload the server never sends.
    // A test that expects the fault resets the exit code itself.
    expect(process.exitCode, 'a stub did not parse through its contract: use the route response sample').not.toBe(12);
    globalThis.fetch = originalFetch;
    logSpy.mockRestore();
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
    process.exitCode = 0;
  });

  it('companies list issues an authenticated GET and prints JSON', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('companyList'))),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run(['companies', 'list', '--json']);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies');
    expect((init as RequestInit).method).toBe('GET');
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer tsk_integration_key',
    });
    expect(JSON.parse(logged.join('\n'))).toEqual({ data: sampleOf('companyList'), meta: {} });
  });

  describe('companies list rows', () => {
    const FULL_ROW = (sampleOf('companyList') as Array<Record<string, unknown>>)[0] ?? {};
    const PARTIAL = { id: 'c-partial', name: 'Identity Only Co.' };

    function answerWith(data: unknown[]): void {
      globalThis.fetch = vi.fn(async () => jsonResponse({ data, error: null, meta: {} })) as unknown as typeof fetch;
    }

    it('prints a table that holds the name and the type of a full row, with no undefined and no null', async () => {
      expect(Object.keys(FULL_ROW), 'precondition: the sample row is a full company row').toContain('corporation_type');
      answerWith([FULL_ROW]);

      await run(['companies', 'list']);

      const table = logged.join('\n');
      expect(process.exitCode).toBe(0);
      expect(table).toContain(String(FULL_ROW.name));
      expect(table).toContain(String(FULL_ROW.corporation_type));
      expect(table).not.toMatch(/undefined|null/);
    });

    it('exits 12 on a row that carries the id and the name alone: an API key lists a company only with company.read, and receives every field', async () => {
      // The route answers the id and the name alone to a session with no role (`company-list-fields.ts`),
      // and the contract states the answer an API key receives (plan decision D6).
      answerWith([FULL_ROW, PARTIAL]);
      const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

      await run(['companies', 'list']);

      const printed = stderr.mock.calls.map((call) => String(call[0])).join('');
      stderr.mockRestore();
      expect(process.exitCode).toBe(12);
      process.exitCode = 0;
      expect(printed).toContain('1.corporation_type');
      expect(logged, 'an unreadable answer prints no table').toEqual([]);
    });
  });

  it('people directors add posts to the company-scoped route with an idempotency key', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('directorCreate'), { created: true }), 201),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run([
      'people',
      'directors',
      '--company',
      'c1',
      'add',
      '--name',
      'Jane Doe',
      '--mailing-address',
      MAILING_ADDRESS_ID,
      '--delivery-address',
      DELIVERY_ADDRESS_ID,
      '--appointed-date',
      '2026-01-15',
      '--idempotency-key',
      'idem-1',
    ]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/directors');
    expect((init as RequestInit).method).toBe('POST');
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toBe('idem-1');
    expect(JSON.parse((init as RequestInit).body as string)).toMatchObject({
      full_name: 'Jane Doe',
      appointed_date: '2026-01-15',
    });
  });

  describe('overview update', () => {
    /** The requests the fetch stub received, as method, path and parsed body. */
    function requestsOf(fetchMock: ReturnType<typeof vi.fn>): { method: string | undefined; url: string; body: unknown }[] {
      return fetchMock.mock.calls.map(([url, init]) => ({
        method: (init as RequestInit).method,
        url: String(url),
        body: JSON.parse(String((init as RequestInit).body)),
      }));
    }

    it('saves --entity-term through PUT /api/companies/:id/settings, and sends nothing to the company route', async () => {
      const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('companySettingsUpdate'))));
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      await run(['overview', 'update', 'c1', '--entity-term', 'Society', '--json']);

      expect(requestsOf(fetchMock)).toEqual([{ method: 'PUT', url: 'https://api.test/api/companies/c1/settings', body: { entity_term: 'Society' } }]);
      expect(JSON.parse(logged.join('\n'))).toEqual({ data: sampleOf('companySettingsUpdate'), meta: {} });
    });

    it('saves the company fields through PUT /api/companies/:id, and calls the settings route for none of them', async () => {
      const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('companyUpdate'))));
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      await run(['overview', 'update', 'c1', '--name', 'Renamed Corp', '--business-number', '123456789']);

      expect(requestsOf(fetchMock)).toEqual([
        { method: 'PUT', url: 'https://api.test/api/companies/c1', body: { name: 'Renamed Corp', business_number: '123456789' } },
      ]);
    });

    it('sends the company fields first and the setting second, each to its own route, and prints one merged answer', async () => {
      const fetchMock = vi.fn(async (url: string | URL) =>
        String(url).endsWith('/settings')
          ? jsonResponse(envelopeOf(sampleOf('companySettingsUpdate')))
          : jsonResponse(envelopeOf(sampleOf('companyUpdate'))),
      );
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      await run(['overview', 'update', 'c1', '--name', 'Renamed Corp', '--entity-term', 'Society', '--idempotency-key', 'idem-2', '--json']);

      expect(requestsOf(fetchMock)).toEqual([
        { method: 'PUT', url: 'https://api.test/api/companies/c1', body: { name: 'Renamed Corp' } },
        { method: 'PUT', url: 'https://api.test/api/companies/c1/settings', body: { entity_term: 'Society' } },
      ]);
      for (const [, init] of fetchMock.mock.calls) {
        expect(((init as RequestInit).headers as Record<string, string>)['Idempotency-Key'], 'both requests carry the key').toBe('idem-2');
      }
      expect(JSON.parse(logged.join('\n')), 'the saved term replaces the term the company route returned before the save').toEqual({
        data: { ...(sampleOf('companyUpdate') as object), entity_term: 'Society' },
        meta: {},
      });
    });

    it('sends nothing when no field is named, or when the term is not one the server accepts', async () => {
      const fetchMock = vi.fn(async () => jsonResponse({ data: {}, error: null, meta: {} }));
      globalThis.fetch = fetchMock as unknown as typeof fetch;
      const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      try {
        await run(['overview', 'update', 'c1']);
        expect(process.exitCode, 'an empty update is a validation error').toBe(7);
        process.exitCode = 0;
        await run(['overview', 'update', 'c1', '--name', 'Renamed Corp', '--entity-term', 'Partnership']);
        expect(process.exitCode, 'a bad term is a validation error').toBe(7);
      } finally {
        stderr.mockRestore();
      }
      expect(fetchMock, 'the company fields are not sent when the term would be denied: no half-applied update').not.toHaveBeenCalled();
    });

    it('says that the company fields were saved when the second request fails on the network', async () => {
      const fetchMock = vi.fn(async (url: string | URL) => {
        if (String(url).endsWith('/settings')) throw new TypeError('fetch failed');
        return jsonResponse(envelopeOf(sampleOf('companyUpdate')));
      });
      globalThis.fetch = fetchMock as unknown as typeof fetch;
      const written: string[] = [];
      const stderr = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
        written.push(String(chunk));
        return true;
      });
      try {
        await run(['overview', 'update', 'c1', '--name', 'Renamed Corp', '--entity-term', 'Society']);
      } finally {
        stderr.mockRestore();
      }
      expect(fetchMock, 'precondition: both requests were attempted').toHaveBeenCalledTimes(2);
      expect(written.join('')).toMatch(/company fields were saved, but the entity term was not saved/i);
      expect(written.join(''), 'the code of the network fault is kept').toContain('NETWORK_ERROR');
    });

    it('does not claim a save when the setting fails and no company field was sent', async () => {
      globalThis.fetch = vi.fn(async () => {
        throw new TypeError('fetch failed');
      }) as unknown as typeof fetch;
      const written: string[] = [];
      const stderr = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
        written.push(String(chunk));
        return true;
      });
      try {
        await run(['overview', 'update', 'c1', '--entity-term', 'Society']);
      } finally {
        stderr.mockRestore();
      }
      expect(written.join(''), 'precondition: the network fault reached stderr').toMatch(/NETWORK_ERROR/);
      expect(written.join('')).not.toMatch(/were saved/i);
    });

    it('says that the company fields were saved when the setting is denied after them, and keeps the exit code of the denial', async () => {
      const fetchMock = vi.fn(async (url: string | URL) =>
        String(url).endsWith('/settings')
          ? jsonResponse({ data: null, error: { code: 'FORBIDDEN', message: 'Missing permission' }, meta: {} }, 403)
          : jsonResponse(envelopeOf(sampleOf('companyUpdate'))),
      );
      globalThis.fetch = fetchMock as unknown as typeof fetch;
      const written: string[] = [];
      const stderr = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
        written.push(String(chunk));
        return true;
      });
      try {
        await run(['overview', 'update', 'c1', '--name', 'Renamed Corp', '--entity-term', 'Society']);
      } finally {
        stderr.mockRestore();
      }
      expect(fetchMock, 'precondition: the company request went out first').toHaveBeenCalledTimes(2);
      expect(process.exitCode).toBe(5);
      expect(written.join('')).toMatch(/company fields were saved, but the entity term was not saved/i);
      expect(written.join(''), 'the code of the denial is kept').toContain('FORBIDDEN');
    });
  });

  it('governance meetings remove-attendee sends a DELETE with no body to the attendee route', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: null, error: null, meta: {} }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    await run(['governance', 'meetings', '--company', COMPANY_ID, 'remove-attendee', MEETING_ID, ATTENDEE_ID]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`https://api.test/api/companies/${COMPANY_ID}/meetings/${MEETING_ID}/attendees/${ATTENDEE_ID}`);
    expect((init as RequestInit).method).toBe('DELETE');
    expect((init as RequestInit).body).toBeUndefined();
  });

  it.each([
    ['company', ['governance', 'meetings', '--company', 'not-a-uuid', 'remove-attendee', MEETING_ID, ATTENDEE_ID]],
    ['meeting id', ['governance', 'meetings', '--company', COMPANY_ID, 'remove-attendee', 'm1', ATTENDEE_ID]],
    ['attendee id', ['governance', 'meetings', '--company', COMPANY_ID, 'remove-attendee', MEETING_ID, '../people']],
  ])('governance meetings remove-attendee denies a %s that is not a UUID, and sends nothing', async (label, argv) => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: null, error: null, meta: {} }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const errorSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    await run(argv).catch(() => undefined);
    const printed = errorSpy.mock.calls.map((call) => String(call[0])).join('');
    errorSpy.mockRestore();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(process.exitCode, label).not.toBe(0);
    expect(printed).toContain(`Invalid ${label}`);
  });

  it('people directors resign posts the resignation date to the resignation route', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('directorResign'))));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run(['people', 'directors', '--company', 'c1', 'resign', 'd1', '--date', '2026-03-01']);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/directors/d1/resignation');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ resigned_date: '2026-03-01' });
  });

  it('people directors correct posts the entry, the date and the reason to the correction route', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('directorCorrection'))));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run([
      'people', 'directors', '--company', 'c1', 'correct', 'd1',
      '--event', DIRECTOR_EVENT_ID, '--date', '2026-03-02', '--reason', 'The letter is dated 2 March',
    ]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/directors/d1/correction');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      event_id: DIRECTOR_EVENT_ID,
      effective_on: '2026-03-02',
      reason: 'The letter is dated 2 March',
    });
  });

  it('people directors undo posts to the retraction route of the entry, with no reason unless one is given', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('directorRetraction'))));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run(['people', 'directors', '--company', 'c1', 'undo', 'd1', DIRECTOR_EVENT_ID]);
    await run(['people', 'directors', '--company', 'c1', 'undo', 'd1', DIRECTOR_EVENT_ID, '--reason', 'Wrong director']);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`https://api.test/api/companies/c1/directors/d1/events/${DIRECTOR_EVENT_ID}/retraction`);
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({});
    const [, withReason] = fetchMock.mock.calls[1]!;
    expect(JSON.parse((withReason as RequestInit).body as string)).toEqual({ reason: 'Wrong director' });
  });

  it('people directors undo denies an entry id that is not a UUID, and sends nothing', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('directorRetraction'))));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const errorSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    await run(['people', 'directors', '--company', 'c1', 'undo', 'd1', '../restore']).catch(() => undefined);
    const printed = errorSpy.mock.calls.map((call) => String(call[0])).join('');
    errorSpy.mockRestore();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(process.exitCode).not.toBe(0);
    expect(printed).toContain('Invalid entry id');
  });

  it('people directors restore posts the reason, and denies a restore with no reason before the network', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('directorRestore'))));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run(['people', 'directors', '--company', 'c1', 'restore', 'd1', '--reason', 'Removed in error']);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/directors/d1/restore');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ reason: 'Removed in error' });

    const errorSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    await expect(run(['people', 'directors', '--company', 'c1', 'restore', 'd1'])).rejects.toThrow(/--reason/);
    errorSpy.mockRestore();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('people directors history reads the events route of the director', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('directorEventList'))));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run(['people', 'directors', '--company', 'c1', 'history', 'd1', '--json']);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/directors/d1/events');
    expect((init as RequestInit).method).toBe('GET');
    expect(JSON.parse(logged.join('\n'))).toEqual({ data: sampleOf('directorEventList'), meta: {} });
  });

  it('people individuals addresses assign sends one assignment row per purpose', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('personAddressAssignments'))));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run([
      'people', 'individuals', 'addresses', '--company', 'c1', 'assign', 'p1',
      '--mailing-address', MAILING_ADDRESS_ID, '--delivery-address', DELIVERY_ADDRESS_ID,
    ]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/people/p1/address-assignments');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual([
      { purpose: 'mailing', address_id: MAILING_ADDRESS_ID },
      { purpose: 'delivery', address_id: DELIVERY_ADDRESS_ID },
    ]);
  });

  it('shares issue validates and posts the issuance body', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('shareIssue'), { created: true }), 201),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run([
      'shares',
      '--company',
      'c1',
      'issue',
      '--person',
      PERSON_ID,
      '--share-class',
      SHARE_CLASS_ID,
      '--num-shares',
      '100',
      '--acquired-date',
      '2026-02-01',
      '--consideration-amount',
      '500',
      '--consideration-type',
      'cash',
    ]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/shares/issue');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      person_id: PERSON_ID,
      share_class_id: SHARE_CLASS_ID,
      num_shares: 100,
      acquired_date: '2026-02-01',
      consideration_amount: 500,
      consideration_type: 'cash',
    });
  });

  it('data-room packages create posts the package body', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('dataRoomPackageCreate'), { created: true }), 201),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run([
      'data-room',
      'packages',
      'create',
      'c1',
      '--name',
      'Lender Room',
      '--purpose',
      'Term loan diligence',
    ]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/data-room/packages');
    expect((init as RequestInit).method).toBe('POST');
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toBeTruthy();
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      name: 'Lender Room',
      purpose: 'Term loan diligence',
    });
  });

  it('data-room packages create forwards --preset as preset_key', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('dataRoomPackageCreate'), { created: true }), 201),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run([
      'data-room',
      'packages',
      'create',
      'c1',
      '--name',
      'Lender Room',
      '--preset',
      'lender_financing',
    ]);

    const [, init] = fetchMock.mock.calls[0]!;
    // Without this the package is created with no slots, which is precisely the
    // structure the preset exists to provide.
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      name: 'Lender Room',
      preset_key: 'lender_financing',
    });
  });

  it('data-room packages create omits preset_key when --preset is absent', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('dataRoomPackageCreate')), 201),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run(['data-room', 'packages', 'create', 'c1', '--name', 'Plain Room']);

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ name: 'Plain Room' });
  });

  it('data-room packages list issues an authenticated GET', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('dataRoomPackageList'))),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run(['data-room', 'packages', 'list', 'c1', '--json']);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/data-room/packages');
    expect((init as RequestInit).method).toBe('GET');
    expect(JSON.parse(logged.join('\n'))).toEqual({ data: sampleOf('dataRoomPackageList'), meta: {} });
  });

  it('data-room documents add posts the document id to the package', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('dataRoomDocumentAdd'), { created: true }), 201),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run(['data-room', 'documents', 'add', 'c1', 'pkg1', '--document-id', DOCUMENT_ID]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/data-room/packages/pkg1/documents');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ document_id: DOCUMENT_ID });
  });

  it('data-room record-views add grants a record scope', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('dataRoomRecordViewAdd'), { created: true }), 201),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run([
      'data-room',
      'record-views',
      'add',
      'c1',
      'pkg1',
      '--record-scope',
      'cap_table',
    ]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/data-room/packages/pkg1/record-views');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ record_scope: 'cap_table' });
  });

  it('data-room exports add offers an export type', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('dataRoomExportAdd'), { created: true }), 201),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run([
      'data-room',
      'exports',
      'add',
      'c1',
      'pkg1',
      '--export-type',
      'corporate_records_packet',
    ]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/data-room/packages/pkg1/exports');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      export_type: 'corporate_records_packet',
    });
  });

  it('data-room exports add passes --meeting-id for a notice compliance summary', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(envelopeOf(sampleOf('dataRoomExportAdd'), { created: true }), 201),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await run([
      'data-room',
      'exports',
      'add',
      'c1',
      'pkg1',
      '--export-type',
      'notice_compliance_summary',
      '--meeting-id',
      MEETING_ID,
    ]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/api/companies/c1/data-room/packages/pkg1/exports');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      export_type: 'notice_compliance_summary',
      meeting_id: MEETING_ID,
    });
  });

  it('data-room exports add rejects a notice compliance summary without --meeting-id before the network', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: null, error: null, meta: {} }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const errSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run(['data-room', 'exports', 'add', 'c1', 'pkg1', '--export-type', 'notice_compliance_summary']);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(process.exitCode).not.toBe(0);
    // The type itself is valid, so the denial must come from the meeting rule, in the route's words.
    expect(errSpy.mock.calls.map((call) => String(call[0])).join('')).toContain(
      'meeting_id is required for notice_compliance_summary and not allowed otherwise',
    );
    errSpy.mockRestore();
  });

  it('data-room exports add rejects --meeting-id on a standalone export before the network', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: null, error: null, meta: {} }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const errSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run([
      'data-room',
      'exports',
      'add',
      'c1',
      'pkg1',
      '--export-type',
      'cap_table_pdf',
      '--meeting-id',
      MEETING_ID,
    ]);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(process.exitCode).not.toBe(0);
    errSpy.mockRestore();
  });

  it('data-room record-views add rejects an invalid scope before the network', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: null, error: null, meta: {} }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const errSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run(['data-room', 'record-views', 'add', 'c1', 'pkg1', '--record-scope', 'transparency_register']);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(process.exitCode).not.toBe(0);
    errSpy.mockRestore();
  });

  it('compliance reminders complete rejects a code that is not snake_case before the network', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: null, error: null, meta: {} }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const errSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run(['compliance', 'reminders', '--company', 'c1', 'complete', '../annual_return']);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(process.exitCode).not.toBe(0);
    errSpy.mockRestore();
  });

  it('governance meetings issue-notice surfaces the route message that names the send scope and the limit of the company', async () => {
    const message =
      'This API key cannot send to a real recipient. A key sends only when it holds the `send` scope with the write level or higher, and the limit that the company sets for the keys of its owner allows sending to people outside the company.';
    const fetchMock = vi.fn(async () =>
      jsonResponse({ data: null, error: { code: 'SEND_GRANT_REQUIRED', message }, meta: {} }, 403),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const written: string[] = [];
    const errSpy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      written.push(String(chunk));
      return true;
    });

    await run([
      'governance', 'meetings', '--company', 'c1', 'issue-notice', MEETING_ID,
      '--recipients', JSON.stringify([{ name: 'Jane Doe', to_address: 'jane@example.com' }]),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(process.exitCode).toBe(5);
    expect(written.join('')).toContain('`send` scope');
    expect(written.join('')).toContain('limit that the company sets');
    errSpy.mockRestore();
  });

  it('sets a non-zero exit code when the API returns an error', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ data: null, error: { code: 'FORBIDDEN', message: 'denied' }, meta: {} }, 403),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const errSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run(['overview', 'show', 'c1']);

    expect(process.exitCode).toBe(5);
    errSpy.mockRestore();
  });

  it('fails with a config error (exit 3) when no API key is available', async () => {
    delete process.env.CORPBOOK_API_KEY;
    process.env.CORPBOOK_CONFIG = '/nonexistent/path/config.json';
    const errSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run(['companies', 'list']);

    expect(process.exitCode).toBe(3);
    errSpy.mockRestore();
  });

  it('shares list prints the id that `shares transfer --source` and `shares redeem --source` take', async () => {
    const lot = (sampleOf('shareList') as Array<{ id: string; created_by_transaction_id: string }>)[0]!;
    expect(lot.created_by_transaction_id, 'precondition: the two ids differ, or the check below is vacuous').not.toBe(lot.id);
    globalThis.fetch = vi.fn(async () => jsonResponse(envelopeOf(sampleOf('shareList')))) as unknown as typeof fetch;

    await run(['shares', '--company', COMPANY_ID, 'list']);

    const table = logged.join('\n');
    expect(table).toContain(lot.created_by_transaction_id);
    // The lot id is no command's argument, so the table leaves it to --json.
    expect(table).not.toContain(lot.id);
  });
});

describe('maskKey', () => {
  it('masks the key, never revealing the middle', () => {
    expect(maskKey('tsk_abcdefghijkl')).toBe('tsk_…ijkl');
    expect(maskKey(null)).toBe('(not set)');
  });
});
