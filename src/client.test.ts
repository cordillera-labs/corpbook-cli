import { describe, it, expect, vi, afterEach } from 'vitest';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { BODYLESS_WRITES, WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';
import { READ_RESPONSE_SAMPLES, WRITE_RESPONSE_SAMPLES } from '@corpbook/contracts/testing/samples';
import { CorpbookClient } from './client.js';
import { ApiError, CliError, EXIT, PendingApprovalError, ResponseShapeError } from './errors.js';
import type { ResolvedConfig } from './config.js';
import { CLI_VERSION } from './version.js';
import { VERSION } from './index.js';
import packageJson from '../package.json';

const config: ResolvedConfig = { api_key: 'tsk_secret_key_123456', api_key_source: 'flag', base_url: 'https://corpbook.ca' };

const COMPANY_ID = '77777777-7777-4777-8777-777777777777';
const PENDING_CHANGE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function envelope(data: unknown, meta: Record<string, unknown> = {}): { data: unknown; error: null; meta: Record<string, unknown> } {
  return { data, error: null, meta };
}

function clientFor(fetchImpl: ReturnType<typeof vi.fn>, options: { defaultIdempotencyKey?: string } = {}): CorpbookClient {
  return new CorpbookClient({ config, fetchImpl: fetchImpl as unknown as typeof fetch, ...options });
}

function stubOf(body: unknown, status = 200): ReturnType<typeof vi.fn> {
  return vi.fn(async () => jsonResponse(body, status));
}

/** A deep copy of a sample, so a test edits its own payload. */
function copyOf<T>(sample: T): T {
  return structuredClone(sample);
}

const DIRECTOR_LIST_SAMPLE = READ_RESPONSE_SAMPLES.directorList;
const DIRECTOR_PATH = { id: COMPANY_ID };

describe('CorpbookClient.call', () => {
  afterEach(() => {
    delete process.env.CORPBOOK_SKIP_RESPONSE_VALIDATION;
    vi.restoreAllMocks();
  });

  it('sends the API key as a Bearer token and takes the method and the path from the contract', async () => {
    const fetchImpl = stubOf(envelope(DIRECTOR_LIST_SAMPLE, { total: 1 }));

    const result = await clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH);

    expect(result.meta).toEqual({ total: 1 });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`https://corpbook.ca/api/companies/${COMPANY_ID}/directors`);
    expect((init as RequestInit).method).toBe('GET');
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tsk_secret_key_123456' });
  });

  it('returns the original data object, with meta and status', async () => {
    const parseSpy = vi.spyOn(JSON, 'parse');
    const fetchImpl = stubOf(envelope(copyOf(DIRECTOR_LIST_SAMPLE), { total: 1 }));

    const result = await clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH);

    const parsedEnvelope = parseSpy.mock.results
      .map((entry) => entry.value as unknown)
      .find((value): value is { data: unknown } => typeof value === 'object' && value !== null && 'data' in value);
    expect(parsedEnvelope, 'precondition: the client parsed the response text').toBeDefined();
    expect(result.data, 'the returned data is the same reference as the parsed JSON data').toBe(parsedEnvelope?.data);
    expect(result.meta).toEqual({ total: 1 });
    expect(result.status).toBe(200);
  });

  it('succeeds on a payload with a field the schema does not name, and keeps that field', async () => {
    const payload = copyOf(DIRECTOR_LIST_SAMPLE) as Array<Record<string, unknown>>;
    expect(payload.length, 'precondition: the sample holds a row to extend').toBeGreaterThan(0);
    payload[0]!.added_by_a_later_server = 'kept';

    const result = await clientFor(stubOf(envelope(payload))).call(READ_CONTRACTS.directorList, DIRECTOR_PATH);

    expect((result.data as Array<Record<string, unknown>>)[0]?.added_by_a_later_server).toBe('kept');
  });

  describe('a response the CLI cannot read exits 12', () => {
    it('a payload missing a required field names the route, the field path, the types and the CLI version', async () => {
      const payload = copyOf(DIRECTOR_LIST_SAMPLE) as Array<Record<string, unknown>>;
      expect(payload.length, 'precondition: the sample holds a row to damage').toBeGreaterThan(0);
      delete payload[0]!.appointed_date;

      const error = await clientFor(stubOf(envelope(payload)))
        .call(READ_CONTRACTS.directorList, DIRECTOR_PATH)
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ResponseShapeError);
      const shapeError = error as ResponseShapeError;
      expect(shapeError.exit_code).toBe(EXIT.RESPONSE_SHAPE);
      expect(shapeError.exit_code).toBe(12);
      expect(shapeError.message).toContain('GET /api/companies/[id]/directors');
      expect(shapeError.message).toContain('0.appointed_date');
      expect(shapeError.message).toMatch(/expected string, received undefined/);
      expect(shapeError.message).toContain(`CLI ${CLI_VERSION}`);
      expect(shapeError.message).toMatch(/upgrade/i);
      expect(shapeError.message, 'Zod issues render as lines, never as a serialized ZodError').not.toContain('ZodError');
    });

    it('a payload with a wrong-typed field exits 12', async () => {
      const payload = copyOf(DIRECTOR_LIST_SAMPLE) as Array<Record<string, unknown>>;
      expect(payload.length, 'precondition: the sample holds a row to damage').toBeGreaterThan(0);
      payload[0]!.appointed_date = 20200315;

      await expect(clientFor(stubOf(envelope(payload))).call(READ_CONTRACTS.directorList, DIRECTOR_PATH)).rejects.toMatchObject({
        exit_code: EXIT.RESPONSE_SHAPE,
      });
    });

    it('a list route that answers an object exits 12 and does not read as an empty list', async () => {
      await expect(clientFor(stubOf(envelope({ rows: [] }))).call(READ_CONTRACTS.directorList, DIRECTOR_PATH)).rejects.toMatchObject({
        exit_code: EXIT.RESPONSE_SHAPE,
      });
    });

    it.each([
      ['a body that is not JSON', () => new Response('<html>ok</html>', { status: 200 })],
      ['an empty body', () => new Response('', { status: 200 })],
      ['a JSON body with no envelope keys', () => jsonResponse({ rows: [] })],
      ['an error envelope on a 200', () => jsonResponse({ data: null, error: { code: 'CONFLICT', message: 'dup' }, meta: {} })],
    ])('a 2xx answer with %s exits 12', async (_name, makeResponse) => {
      const fetchImpl = vi.fn(async () => makeResponse());

      await expect(clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH)).rejects.toMatchObject({
        exit_code: EXIT.RESPONSE_SHAPE,
      });
    });

    it('after a 2xx POST the message states the write was applied and names the Idempotency-Key', async () => {
      const fetchImpl = stubOf(envelope({ wrong: true }), 201);

      const error = await clientFor(fetchImpl)
        .call(WRITE_CONTRACTS.directorCreate, DIRECTOR_PATH, { body: {}, idempotencyKey: 'key-abc-123' })
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ResponseShapeError);
      const message = (error as ResponseShapeError).message;
      expect(message).toMatch(/server applied the write/i);
      expect(message).toContain('--idempotency-key key-abc-123');
      expect(message).toContain('24 hours');
    });

    it('after a 2xx PATCH the message states that a retry runs the write again', async () => {
      const fetchImpl = stubOf(envelope({ wrong: true }));

      const error = await clientFor(fetchImpl)
        .call(WRITE_CONTRACTS.officerCorrection, { id: COMPANY_ID, officerId: 'officer-1' }, { body: {} })
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ResponseShapeError);
      const message = (error as ResponseShapeError).message;
      expect(message).toMatch(/server applied the write/i);
      expect(message).toMatch(/retry runs the write again/i);
      expect(message).toMatch(/read the record/i);
      expect(message, 'a PATCH is not replayed by an idempotency key').not.toContain('--idempotency-key');
    });
  });

  describe('a non-2xx answer keeps the exit code of its HTTP status', () => {
    it('an error envelope', async () => {
      const fetchImpl = stubOf({ data: null, error: { code: 'NOT_FOUND', message: 'No such company' }, meta: {} }, 404);

      await expect(clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH)).rejects.toMatchObject({
        name: 'ApiError',
        code: 'NOT_FOUND',
        message: 'No such company',
        status: 404,
        exit_code: EXIT.NOT_FOUND,
      });
    });

    it('attaches the configured API key source to an API error', async () => {
      const fetchImpl = stubOf({ data: null, error: { code: 'API_KEY_EXPIRED', message: 'expired' }, meta: {} }, 401);

      const error = await clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH).catch((caught: unknown) => caught);

      expect(error).toMatchObject({ code: 'API_KEY_EXPIRED', api_key_source: 'flag', exit_code: EXIT.UNAUTHORIZED });
    });

    it('a bare { message, code } 403 exits 5 and reads its code and message', async () => {
      const fetchImpl = stubOf({ message: 'Approval needed', code: 'APPROVAL_REQUIRED' }, 403);

      await expect(clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH)).rejects.toMatchObject({
        code: 'APPROVAL_REQUIRED',
        message: 'Approval needed',
        exit_code: EXIT.FORBIDDEN,
      });
    });

    it('a bare 500 exits 10', async () => {
      const fetchImpl = vi.fn(async () => new Response('Internal Error', { status: 500, statusText: 'Internal Server Error' }));

      await expect(clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH)).rejects.toMatchObject({
        code: 'HTTP_500',
        exit_code: EXIT.SERVER,
      });
    });

    it('an HTML 503 exits 10 and states that the fault is transient', async () => {
      const fetchImpl = vi.fn(
        async () => new Response('<html>Service Unavailable</html>', { status: 503, statusText: 'Service Unavailable', headers: { 'Content-Type': 'text/html' } }),
      );

      const error = await clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).exit_code).toBe(EXIT.SERVER);
      expect((error as ApiError).code).toBe('HTTP_503');
      expect((error as ApiError).message).toContain('Service Unavailable');
      expect((error as ApiError).message).toMatch(/transient/i);
    });

    it('a 503 on a write exits 10 and states that the write may have been applied', async () => {
      const fetchImpl = vi.fn(async () => new Response('', { status: 503, statusText: 'Service Unavailable' }));

      const error = await clientFor(fetchImpl)
        .call(WRITE_CONTRACTS.directorCreate, DIRECTOR_PATH, { body: {} })
        .catch((caught: unknown) => caught);

      expect((error as ApiError).exit_code).toBe(EXIT.SERVER);
      expect((error as ApiError).message).toMatch(/may have applied the write/i);
      expect((error as ApiError).message).toMatch(/read the record before any retry/i);
    });

    it('a 503 on a read does not claim a write may have been applied', async () => {
      const fetchImpl = vi.fn(async () => new Response('', { status: 503, statusText: 'Service Unavailable' }));

      const error = await clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH).catch((caught: unknown) => caught);

      expect((error as ApiError).message).not.toMatch(/applied/i);
    });

    it('an error envelope with details raises an ApiError that carries them', async () => {
      const fetchImpl = stubOf(
        { data: null, error: { code: 'HAS_BLOCKERS', message: 'Cannot delete', details: { blockers: ['a', 'b'] } }, meta: {} },
        409,
      );

      const error = await clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).details).toEqual({ blockers: ['a', 'b'] });
      expect((error as ApiError).exit_code).toBe(EXIT.CONFLICT);
    });

    it('surfaces validation errors as exit code 7', async () => {
      const fetchImpl = stubOf({ data: null, error: { code: 'VALIDATION_ERROR', message: 'bad' }, meta: {} }, 400);

      const error = await clientFor(fetchImpl).call(WRITE_CONTRACTS.directorCreate, DIRECTOR_PATH, { body: {} }).catch((caught: unknown) => caught);

      expect((error as ApiError).exit_code).toBe(EXIT.VALIDATION);
    });
  });

  describe('a captured proposal', () => {
    const CAPTURED_DATA = { pending_change_id: PENDING_CHANGE_ID, status: 'pending' };

    it('a 202 with meta.captured on a capturable contract raises PendingApprovalError (exit 13) naming the id', async () => {
      expect(WRITE_CONTRACTS.directorCreate.capturable, 'precondition: directorCreate is capturable').toBe(true);
      const fetchImpl = stubOf(envelope(CAPTURED_DATA, { captured: true }), 202);

      const error = await clientFor(fetchImpl)
        .call(WRITE_CONTRACTS.directorCreate, DIRECTOR_PATH, { body: {} })
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(PendingApprovalError);
      const pending = error as PendingApprovalError;
      expect(pending.exit_code).toBe(EXIT.PENDING_APPROVAL);
      expect(pending.exit_code).toBe(13);
      expect(pending.message).toContain(PENDING_CHANGE_ID);
      expect(pending.message).toMatch(/captured this write for approval and applied nothing/i);
      expect(pending.data, 'the error carries the answer as the server sent it').toEqual(CAPTURED_DATA);
      expect(pending.meta).toEqual({ captured: true });
    });

    it('the same answer on a contract that is not capturable exits 12', async () => {
      expect(
        (BODYLESS_WRITES.meetingAttendeeRemove as { capturable?: true }).capturable,
        'precondition: meetingAttendeeRemove is not capturable',
      ).toBeUndefined();
      const fetchImpl = stubOf(envelope(CAPTURED_DATA, { captured: true }), 202);

      await expect(
        clientFor(fetchImpl).call(BODYLESS_WRITES.meetingAttendeeRemove, { id: COMPANY_ID, meetingId: 'm1', attendeeId: 'a1' }),
      ).rejects.toMatchObject({ exit_code: EXIT.RESPONSE_SHAPE });
    });

    it('a 202 on a capturable contract whose data is not a captured proposal exits 12', async () => {
      const fetchImpl = stubOf(envelope({ other: true }, { captured: true }), 202);

      await expect(clientFor(fetchImpl).call(WRITE_CONTRACTS.directorCreate, DIRECTOR_PATH, { body: {} })).rejects.toMatchObject({
        exit_code: EXIT.RESPONSE_SHAPE,
      });
    });
  });

  describe('the query', () => {
    it('a query that fails its contract exits 7 before any request', async () => {
      const fetchImpl = stubOf(envelope([]));

      const error = await clientFor(fetchImpl)
        .call(READ_CONTRACTS.governanceActionList, DIRECTOR_PATH, { query: { scope: 'all' } })
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(CliError);
      expect((error as CliError).exit_code).toBe(EXIT.VALIDATION);
      expect(fetchImpl, 'precondition: the invalid query reached no request').not.toHaveBeenCalled();
    });

    it('a query key outside the contract exits 7 before any request', async () => {
      const fetchImpl = stubOf(envelope([]));

      await expect(
        clientFor(fetchImpl).call(READ_CONTRACTS.directorList, DIRECTOR_PATH, { query: { not_a_parameter: 'x' } }),
      ).rejects.toMatchObject({ exit_code: EXIT.VALIDATION });
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('sends a list value as a repeated query parameter, and drops undefined values', async () => {
      const fetchImpl = stubOf(envelope([]));

      await clientFor(fetchImpl).call(READ_CONTRACTS.documentList, DIRECTOR_PATH, {
        query: { doc_type: ['resolution_directors', 'resolution_members'], status: ['final', 'signed'], tag: undefined },
      });

      const [url] = fetchImpl.mock.calls[0]!;
      const search = new URL(String(url)).searchParams;
      expect(search.getAll('doc_type'), 'precondition: the built URL holds two doc_type pairs').toEqual(['resolution_directors', 'resolution_members']);
      expect(search.getAll('status')).toEqual(['final', 'signed']);
      expect(search.has('tag')).toBe(false);
    });

    it('sends include_archived as include_archived=true', async () => {
      const fetchImpl = stubOf(envelope([]));

      await clientFor(fetchImpl).call(READ_CONTRACTS.documentList, DIRECTOR_PATH, { query: { include_archived: true } });

      const [url] = fetchImpl.mock.calls[0]!;
      expect(new URL(String(url)).searchParams.getAll('include_archived')).toEqual(['true']);
    });
  });

  describe('the path', () => {
    it.each([
      ['a segment with no value', {}],
      ['a segment with an empty value', { id: '' }],
      ['a value with a slash', { id: 'a/b' }],
      ['a value with a dot-dot segment and a slash', { id: '../x' }],
      ['a dot-dot value', { id: '..' }],
      ['a value with percent encoding', { id: '%2e%2e' }],
      ['a value with a space', { id: 'a b' }],
      ['a value with a query delimiter', { id: 'a?b=1' }],
    ])('%s is a CliError before any request', async (_name, pathParams) => {
      const fetchImpl = stubOf(envelope([]));

      const error = await clientFor(fetchImpl).call(READ_CONTRACTS.directorList, pathParams as Record<string, string>).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(CliError);
      expect(fetchImpl, 'precondition: the bad path reached no request').not.toHaveBeenCalled();
    });

    it('fills each [name] segment from the values', async () => {
      const fetchImpl = stubOf(envelope(READ_RESPONSE_SAMPLES.meetingGet));

      await clientFor(fetchImpl).call(READ_CONTRACTS.meetingGet, { id: 'c.1', meetingId: 'm_2-x~y' }).catch(() => undefined);

      expect(fetchImpl.mock.calls[0]![0]).toBe('https://corpbook.ca/api/companies/c.1/meetings/m_2-x~y');
    });
  });

  describe('writes', () => {
    it('attaches an Idempotency-Key and a JSON body', async () => {
      const fetchImpl = stubOf(envelope(WRITE_RESPONSE_SAMPLES.companyCreate, { created: true }), 201);

      await clientFor(fetchImpl).call(WRITE_CONTRACTS.companyCreate, {}, { body: { name: 'Acme' }, idempotencyKey: 'fixed-key' });

      const [, init] = fetchImpl.mock.calls[0]!;
      const headers = (init as RequestInit).headers as Record<string, string>;
      expect(headers['Idempotency-Key']).toBe('fixed-key');
      expect(headers['Content-Type']).toBe('application/json');
      expect((init as RequestInit).body).toBe(JSON.stringify({ name: 'Acme' }));
    });

    it('uses the client default idempotency key when the call gives none', async () => {
      const fetchImpl = stubOf(envelope(WRITE_RESPONSE_SAMPLES.companyCreate, { created: true }), 201);

      await clientFor(fetchImpl, { defaultIdempotencyKey: 'default-key' }).call(WRITE_CONTRACTS.companyCreate, {}, { body: {} });

      const headers = (fetchImpl.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
      expect(headers['Idempotency-Key']).toBe('default-key');
    });

    it('does not attach an Idempotency-Key on GET requests', async () => {
      const fetchImpl = stubOf(envelope(READ_RESPONSE_SAMPLES.companyList));

      await clientFor(fetchImpl).call(READ_CONTRACTS.companyList, {});

      const headers = (fetchImpl.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
      expect(headers['Idempotency-Key']).toBeUndefined();
    });

    it('sends a file as octet-stream bytes with its name', async () => {
      const fetchImpl = stubOf(envelope(WRITE_RESPONSE_SAMPLES.documentUpload, { created: true }), 201);

      await clientFor(fetchImpl).call(
        BODYLESS_WRITES.documentUpload,
        DIRECTOR_PATH,
        { file: { name: 'minutes.pdf', bytes: new Uint8Array([1, 2]) }, query: { title: 'T', doc_type: 'other' } },
      ).catch(() => undefined);

      const headers = (fetchImpl.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
      expect(headers['Content-Type']).toBe('application/octet-stream');
      expect(headers['Content-Disposition']).toBe('attachment; filename="minutes.pdf"');
    });
  });

  describe('CORPBOOK_SKIP_RESPONSE_VALIDATION=1', () => {
    it('returns the payload without a parse, and prints one warning line for the invocation', async () => {
      process.env.CORPBOOK_SKIP_RESPONSE_VALIDATION = '1';
      const stderr: string[] = [];
      vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
        stderr.push(String(chunk));
        return true;
      });
      const client = clientFor(stubOf(envelope({ rows: [] })));

      const first = await client.call(READ_CONTRACTS.directorList, DIRECTOR_PATH);
      await client.call(READ_CONTRACTS.directorList, DIRECTOR_PATH);

      expect(first.data, 'the payload comes back unparsed').toEqual({ rows: [] });
      const warnings = stderr.join('').split('\n').filter((line) => line.length > 0);
      expect(warnings, 'one warning line for the invocation, not one per request').toHaveLength(1);
      expect(warnings[0]).toMatch(/CORPBOOK_SKIP_RESPONSE_VALIDATION/);
    });

    it('still denies a 2xx body that is not a success envelope', async () => {
      process.env.CORPBOOK_SKIP_RESPONSE_VALIDATION = '1';
      vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

      await expect(clientFor(vi.fn(async () => new Response('nope', { status: 200 }))).call(READ_CONTRACTS.directorList, DIRECTOR_PATH)).rejects.toMatchObject({
        exit_code: EXIT.RESPONSE_SHAPE,
      });
    });

    it('prints no warning when the variable is unset', async () => {
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

      await clientFor(stubOf(envelope(DIRECTOR_LIST_SAMPLE))).call(READ_CONTRACTS.directorList, DIRECTOR_PATH);

      expect(writeSpy).not.toHaveBeenCalled();
    });
  });

  it('never includes the API key in a network error message', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('connection refused');
    });

    const error = await clientFor(fetchImpl).call(READ_CONTRACTS.companyList, {}).catch((caught: unknown) => caught);

    expect((error as Error).message).not.toContain('tsk_secret_key_123456');
    expect((error as Error).message).toContain('Network error');
  });
});

describe('CorpbookClient.download', () => {
  it('returns the bytes of a binary route and runs no envelope parse', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const fetchImpl = vi.fn(async () => new Response(bytes, { status: 200 }));

    const result = await clientFor(fetchImpl).download(READ_CONTRACTS.documentFileDownload, { id: 'c1', docId: 'd1', fileId: 'f1' });

    expect(Array.from(result.data)).toEqual([1, 2, 3, 4]);
    expect(fetchImpl.mock.calls[0]![0]).toBe('https://corpbook.ca/api/companies/c1/documents/d1/files/f1/download');
  });

  it('an error answer keeps the exit code of its status', async () => {
    const fetchImpl = stubOf({ data: null, error: { code: 'NOT_FOUND', message: 'No file' }, meta: {} }, 404);

    await expect(clientFor(fetchImpl).download(READ_CONTRACTS.documentFileDownload, { id: 'c1', docId: 'd1', fileId: 'f1' })).rejects.toMatchObject({
      exit_code: EXIT.NOT_FOUND,
    });
  });

  it('checks the path before any request', async () => {
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array([1])));

    await expect(clientFor(fetchImpl).download(READ_CONTRACTS.documentFileDownload, { id: 'c1', docId: '../x', fileId: 'f1' })).rejects.toBeInstanceOf(CliError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('CorpbookClient surface', () => {
  const client = clientFor(vi.fn());

  it('names its version in the User-Agent, so the server can see version skew', async () => {
    const fetchImpl = stubOf(envelope(READ_RESPONSE_SAMPLES.companyList));

    await clientFor(fetchImpl).call(READ_CONTRACTS.companyList, {});

    const headers = (fetchImpl.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    expect(packageJson.version, 'precondition: package.json states a version').toMatch(/^\d+\.\d+\.\d+/);
    expect(headers['User-Agent']).toBe(`corpbook-cli/${packageJson.version}`);
    expect(CLI_VERSION).toBe(packageJson.version);
    expect(VERSION, '`corpbook --version` reports the same version').toBe(packageJson.version);
  });

  it('exposes call and download, and no verb method or public request', () => {
    expect(typeof client.call).toBe('function');
    expect(typeof client.download).toBe('function');
    // @ts-expect-error `request` is private: a call site cannot pair a path with another route's schema.
    void client.request;
    // @ts-expect-error the verb methods are gone.
    void client.get;
    // @ts-expect-error the verb methods are gone.
    void client.post;
    const members = client as unknown as Record<string, unknown>;
    for (const verb of ['get', 'post', 'put', 'patch', 'delete']) {
      expect(members[verb], `${verb} is gone`).toBeUndefined();
    }
  });

  it('every bodyless write contract carries a response, so a call can parse it', () => {
    for (const [name, contract] of Object.entries(BODYLESS_WRITES)) {
      expect(contract.response, name).toBeDefined();
    }
  });
});
