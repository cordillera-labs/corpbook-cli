/** `corpbook beneficial-ownership list`: the window it sends, the windows it denies, and the read contract it parses the answer with. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { READ_RESPONSE_SAMPLES } from '@corpbook/contracts/testing/samples';
import { QUESTIONNAIRE_WINDOWS } from '@corpbook/contracts/transparency';
import { buildProgram } from './index.js';

const COMPANY_ID = '77777777-7777-4777-8777-777777777777';
const REGISTER = READ_RESPONSE_SAMPLES.transparencyRegisterGet;

type Sent = { url: string; method: string };

describe('beneficial-ownership list', () => {
  const originalFetch = globalThis.fetch;
  let sent: Sent[];
  let stderrText: string;
  let logged: string[];
  let answer: unknown;

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_register_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    sent = [];
    stderrText = '';
    logged = [];
    answer = REGISTER;
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      stderrText += String(chunk);
      return true;
    });
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
      logged.push(String(chunk));
      return true;
    });
    vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
    globalThis.fetch = vi.fn(async (url: unknown, init?: RequestInit) => {
      sent.push({ url: String(url), method: String(init?.method) });
      return new Response(JSON.stringify({ data: answer, error: null, meta: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
    process.exitCode = 0;
  });

  async function run(argv: string[]): Promise<void> {
    const program = buildProgram();
    program.exitOverride();
    await program.parseAsync(['node', 'corpbook', ...argv]);
  }

  it('sends GET with the window it was given', async () => {
    await run(['beneficial-ownership', 'list', '--company', COMPANY_ID, '--qwindow', '5y', '--json']);
    expect(process.exitCode, stderrText).toBe(0);
    expect(sent).toEqual([{ method: 'GET', url: `https://api.test/api/companies/${COMPANY_ID}/transparency?qwindow=5y` }]);
  });

  it('sends each window of the set, and no query when no window is given', async () => {
    for (const qwindow of QUESTIONNAIRE_WINDOWS) {
      await run(['beneficial-ownership', 'list', '--company', COMPANY_ID, '--qwindow', qwindow, '--json']);
    }
    await run(['beneficial-ownership', 'list', '--company', COMPANY_ID, '--json']);
    expect(process.exitCode, stderrText).toBe(0);
    expect(sent.map((request) => request.url)).toEqual([
      ...QUESTIONNAIRE_WINDOWS.map((qwindow) => `https://api.test/api/companies/${COMPANY_ID}/transparency?qwindow=${qwindow}`),
      `https://api.test/api/companies/${COMPANY_ID}/transparency`,
    ]);
  });

  it('denies a window outside the set before it sends', async () => {
    await expect(run(['beneficial-ownership', 'list', '--company', COMPANY_ID, '--qwindow', 'bogus'])).rejects.toThrow(/qwindow|bogus/);
    expect(sent).toHaveLength(0);
  });

  it('prints the register it parsed through the read contract', async () => {
    const [entry] = REGISTER.entries;
    expect(entry?.person?.full_name, 'precondition: the sample entry names its person').toBeTruthy();
    await run(['beneficial-ownership', 'list', '--company', COMPANY_ID, '--json']);
    expect(process.exitCode, stderrText).toBe(0);
    expect(logged.join('\n')).toContain(entry?.person?.full_name ?? '');
  });

  it('fails an answer that does not parse with the read contract', async () => {
    answer = { ...REGISTER, significance: { status: 'unknown' } };
    await run(['beneficial-ownership', 'list', '--company', COMPANY_ID, '--json']);
    expect(sent, 'precondition: the command sent its request').toHaveLength(1);
    expect(process.exitCode).not.toBe(0);
  });
});
