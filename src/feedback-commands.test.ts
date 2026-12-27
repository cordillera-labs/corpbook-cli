/** `corpbook feedback submit`, `list`, `comment` and `comments`: argument parsing, `--body-file`, and the request each sends. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { READ_RESPONSE_SAMPLES, WRITE_RESPONSE_SAMPLES } from '@corpbook/contracts/testing/samples';
import { buildProgram } from './index.js';

const COMPANY_ID = '77777777-7777-4777-8777-777777777777';
const REPORT_ID = '55555555-5555-4555-8555-555555555555';

type Sent = { url: string; method: string; body: unknown; userAgent: string | null };

describe('the feedback commands', () => {
  const originalFetch = globalThis.fetch;
  let sent: Sent[];
  let stderrText: string;
  let logged: string[];
  let scratch: string;

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_feedback_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    sent = [];
    stderrText = '';
    logged = [];
    scratch = mkdtempSync(join(tmpdir(), 'corpbook-feedback-'));
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      stderrText += String(chunk);
      return true;
    });
    vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
    globalThis.fetch = vi.fn(async (url: unknown, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      sent.push({
        url: String(url),
        method: String(init?.method),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        userAgent: headers.get('user-agent'),
      });
      const isList = init?.method === 'GET';
      const isComment = String(url).endsWith('/comments');
      const read = isComment ? READ_RESPONSE_SAMPLES.feedbackCommentList : READ_RESPONSE_SAMPLES.feedbackList;
      const written = isComment ? WRITE_RESPONSE_SAMPLES.feedbackCommentCreate : WRITE_RESPONSE_SAMPLES.feedbackCreate;
      return new Response(JSON.stringify({ data: isList ? read : written, error: null, meta: {} }), {
        status: isList ? 200 : 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    rmSync(scratch, { recursive: true, force: true });
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
    process.exitCode = 0;
  });

  async function run(argv: string[]): Promise<void> {
    const program = buildProgram();
    program.exitOverride();
    await program.parseAsync(['node', 'corpbook', ...argv]);
  }

  describe('feedback submit', () => {
    it('sends the report to POST /api/account/feedback, and identifies the CLI', async () => {
      await run(['feedback', 'submit', '--kind', 'bug', '--title', 'Save fails', '--body', 'Details here', '--severity', 'major', '--company', COMPANY_ID]);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ method: 'POST', url: 'https://api.test/api/account/feedback' });
      expect(sent[0]?.body).toEqual({ kind: 'bug', title: 'Save fails', body: 'Details here', severity: 'major', company_id: COMPANY_ID });
      expect(sent[0]?.userAgent).toMatch(/^corpbook-cli\//);
    });

    it('sends only the required fields when the rest are absent', async () => {
      await run(['feedback', 'submit', '--kind', 'feature_request', '--title', 'T', '--body', 'B']);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]?.body).toEqual({ kind: 'feature_request', title: 'T', body: 'B' });
    });

    it('reads the body from --body-file', async () => {
      const path = join(scratch, 'report.md');
      writeFileSync(path, 'A long report\nover two lines.\n');
      await run(['feedback', 'submit', '--kind', 'ux', '--title', 'T', '--body-file', path]);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]?.body).toEqual({ kind: 'ux', title: 'T', body: 'A long report\nover two lines.' });
    });

    it('denies --body together with --body-file, and neither, before it sends a request', async () => {
      const path = join(scratch, 'report.md');
      writeFileSync(path, 'text');
      await run(['feedback', 'submit', '--kind', 'bug', '--title', 'T', '--body', 'B', '--body-file', path]);
      expect(process.exitCode).not.toBe(0);
      expect(stderrText).toMatch(/--body/);
      process.exitCode = 0;
      stderrText = '';
      await run(['feedback', 'submit', '--kind', 'bug', '--title', 'T']);
      expect(process.exitCode).not.toBe(0);
      expect(stderrText).toMatch(/--body/);
      expect(sent).toHaveLength(0);
    });

    it('denies an unreadable --body-file with a usage fault and sends nothing', async () => {
      await run(['feedback', 'submit', '--kind', 'bug', '--title', 'T', '--body-file', join(scratch, 'missing.md')]);
      expect(process.exitCode).not.toBe(0);
      expect(stderrText).toMatch(/missing\.md/);
      expect(sent).toHaveLength(0);
    });

    it('validates the contract body before it sends: a bad kind, a severity on a feature request, a blank title', async () => {
      for (const argv of [
        ['--kind', 'praise', '--title', 'T', '--body', 'B'],
        ['--kind', 'feature_request', '--title', 'T', '--body', 'B', '--severity', 'minor'],
        ['--kind', 'bug', '--title', '   ', '--body', 'B'],
        ['--kind', 'bug', '--title', 'T', '--body', 'B', '--company', 'acme'],
      ]) {
        process.exitCode = 0;
        await run(['feedback', 'submit', ...argv]);
        expect(process.exitCode, argv.join(' ')).not.toBe(0);
      }
      expect(sent).toHaveLength(0);
    });

    it('requires --kind and --title', async () => {
      await expect(run(['feedback', 'submit', '--title', 'T', '--body', 'B'])).rejects.toThrow();
      await expect(run(['feedback', 'submit', '--kind', 'bug', '--body', 'B'])).rejects.toThrow();
      expect(sent).toHaveLength(0);
    });
  });

  describe('feedback list', () => {
    it('reads GET /api/account/feedback and renders the rows', async () => {
      await run(['feedback', 'list']);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]).toMatchObject({ method: 'GET', url: 'https://api.test/api/account/feedback' });
      expect(logged.join('\n')).toContain('Save fails');
    });

    it('renders the status of each report in a STATUS column', async () => {
      await run(['feedback', 'list']);
      expect(process.exitCode, stderrText).toBe(0);
      const table = logged.join('\n');
      expect(table).toContain('STATUS');
      expect(table).toContain('in_progress');
    });

    it('passes --before as the cursor', async () => {
      await run(['feedback', 'list', '--before', '2026-10-17T12:00:00.123456Z']);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]?.url).toBe('https://api.test/api/account/feedback?before=2026-10-17T12%3A00%3A00.123456Z');
    });

    it('passes --before-id with --before as the keyset cursor', async () => {
      await run(['feedback', 'list', '--before', '2026-10-17T12:00:00.123456Z', '--before-id', '0198a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b']);
      expect(process.exitCode, stderrText).toBe(0);
      expect(sent[0]?.url).toBe(
        'https://api.test/api/account/feedback?before=2026-10-17T12%3A00%3A00.123456Z&before_id=0198a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
      );
    });

    it('denies --before-id alone, and a malformed one, before it sends a request', async () => {
      await run(['feedback', 'list', '--before-id', '0198a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b']);
      expect(process.exitCode).not.toBe(0);
      await run(['feedback', 'list', '--before', '2026-10-17T12:00:00Z', '--before-id', 'nope']);
      expect(sent).toHaveLength(0);
    });

    it('denies a malformed --before before it sends a request', async () => {
      await run(['feedback', 'list', '--before', 'yesterday']);
      expect(process.exitCode).not.toBe(0);
      expect(sent).toHaveLength(0);
    });

    it('--json prints the payload as the server sent it', async () => {
      await run(['feedback', 'list', '--json']);
      expect(JSON.parse(logged.join('\n'))).toEqual({ data: READ_RESPONSE_SAMPLES.feedbackList, meta: {} });
    });
  });

  describe('feedback comment', () => {
    it('sends the text to POST /api/account/feedback/[reportId]/comments', async () => {
      await run(['feedback', 'comment', REPORT_ID, '--body', 'Verified fixed in the latest build.']);
      expect(sent, 'the command sends one request').toHaveLength(1);
      expect(sent[0]).toMatchObject({ method: 'POST', url: `https://api.test/api/account/feedback/${REPORT_ID}/comments` });
      expect(sent[0]?.body).toEqual({ body: 'Verified fixed in the latest build.' });
      expect(logged.join('\n'), 'the stored comment is printed back').toContain('reporter_comment');
    });

    it('reads the text from --body-file', async () => {
      const path = join(scratch, 'update.md');
      writeFileSync(path, 'New evidence.\n');
      await run(['feedback', 'comment', REPORT_ID, '--body-file', path]);
      expect(sent[0]?.body).toEqual({ body: 'New evidence.' });
    });

    it('denies a report id that is not a UUID and a missing text, and sends nothing', async () => {
      await run(['feedback', 'comment', '../me', '--body', 'x']);
      expect(process.exitCode).not.toBe(0);
      expect(stderrText).toMatch(/reportId/);
      process.exitCode = 0;
      await run(['feedback', 'comment', REPORT_ID]);
      expect(process.exitCode).not.toBe(0);
      expect(stderrText).toMatch(/--body/);
      expect(sent).toHaveLength(0);
    });
  });

  describe('feedback comments', () => {
    it('reads GET /api/account/feedback/[reportId]/comments and renders who wrote each', async () => {
      await run(['feedback', 'comments', REPORT_ID]);
      expect(sent[0]).toMatchObject({ method: 'GET', url: `https://api.test/api/account/feedback/${REPORT_ID}/comments` });
      const table = logged.join('\n');
      expect(table).toContain('KIND');
      expect(table).toContain('staff_question');
    });
  });
});
