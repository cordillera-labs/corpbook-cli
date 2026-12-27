/**
 * The process exit code of the whole program: usage errors, the response-shape
 * fault, the captured proposal and the error details. Each case drives `main()`
 * or the registered program with a stubbed `fetch`, as the entry point runs.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CommanderError } from 'commander';
import { buildProgram, main } from './index.js';
import { EXIT, exitCodeForCommanderError } from './errors.js';
import { VERSION } from './index.js';

const COMPANY_ID = '77777777-7777-4777-8777-777777777777';
const MAILING_ADDRESS_ID = '11111111-1111-4111-8111-111111111111';
const DELIVERY_ADDRESS_ID = '22222222-2222-4222-8222-222222222222';
const PENDING_CHANGE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('exit codes of the program', () => {
  const originalFetch = globalThis.fetch;
  const originalArgv = process.argv;
  let stderrText: string;
  let stdoutText: string;
  let logged: string[];

  beforeEach(() => {
    process.env.CORPBOOK_API_KEY = 'tsk_exit_key';
    process.env.CORPBOOK_BASE_URL = 'https://api.test';
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
    stderrText = '';
    stdoutText = '';
    logged = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      stderrText += String(chunk);
      return true;
    });
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
      stdoutText += String(chunk);
      return true;
    });
    vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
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

  function stubFetch(response: () => Response): ReturnType<typeof vi.fn> {
    const fetchMock = vi.fn(async () => response());
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    return fetchMock;
  }

  function occurrences(text: string, needle: string): number {
    return text.split(needle).length - 1;
  }

  describe('exitCodeForCommanderError', () => {
    it.each([
      ['commander.helpDisplayed', 0, EXIT.SUCCESS],
      ['commander.version', 0, EXIT.SUCCESS],
      ['commander.help', 0, EXIT.SUCCESS],
      ['commander.help', 1, EXIT.USAGE],
      ['commander.missingMandatoryOptionValue', 1, EXIT.USAGE],
      ['commander.unknownOption', 1, EXIT.USAGE],
      ['commander.unknownCommand', 1, EXIT.USAGE],
      ['commander.excessArguments', 1, EXIT.USAGE],
      ['commander.missingArgument', 1, EXIT.USAGE],
    ])('%s (exit %i) gives %i', (code, exitCode, expected) => {
      expect(exitCodeForCommanderError(new CommanderError(exitCode, code, 'message'))).toBe(expected);
    });
  });

  describe('usage errors exit 2 and print the usage message once', () => {
    it('a missing required option', async () => {
      const fetchMock = stubFetch(() => jsonResponse({}));

      await runMain(['people', 'directors', '--company', COMPANY_ID, 'add', '--name', 'Jane Doe']);

      expect(process.exitCode).toBe(EXIT.USAGE);
      expect(occurrences(stderrText, "required option '--mailing-address <id>' not specified"), stderrText).toBe(1);
      expect(fetchMock, 'precondition: a usage error reaches no request').not.toHaveBeenCalled();
    });

    it('an unknown option', async () => {
      await runMain(['companies', 'list', '--bogus']);

      expect(process.exitCode).toBe(EXIT.USAGE);
      expect(occurrences(stderrText, "unknown option '--bogus'"), stderrText).toBe(1);
    });

    it('a missing --company, which reaches fail() through an action', async () => {
      const fetchMock = stubFetch(() => jsonResponse({}));

      await runMain(['people', 'directors', 'list']);

      expect(process.exitCode).toBe(EXIT.USAGE);
      expect(occurrences(stderrText, "required option '-c, --company <companyId>' not specified"), stderrText).toBe(1);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('an unknown command', async () => {
      await runMain(['no-such-command']);

      expect(process.exitCode).toBe(EXIT.USAGE);
      expect(occurrences(stderrText, 'Unknown command'), stderrText).toBe(1);
    });
  });

  describe('help and version', () => {
    it('--version exits 0, prints the version once and writes nothing after it', async () => {
      await runMain(['--version']);

      expect(process.exitCode).toBe(EXIT.SUCCESS);
      expect(stdoutText.trim()).toBe(VERSION);
      expect(stderrText).toBe('');
    });

    it('--help exits 0 and writes only its own output', async () => {
      await runMain(['--help']);

      expect(process.exitCode).toBe(EXIT.SUCCESS);
      expect(occurrences(stdoutText, 'Usage: corpbook'), 'precondition: the help text printed').toBe(1);
      expect(stderrText).toBe('');
    });
  });

  describe('a response the CLI cannot read', () => {
    it('exits 12 and prints a message that names the route', async () => {
      stubFetch(() => jsonResponse({ data: { rows: [] }, error: null, meta: {} }));

      await runMain(['people', 'directors', 'list', '--company', COMPANY_ID]);

      expect(process.exitCode).toBe(EXIT.RESPONSE_SHAPE);
      expect(stderrText).toContain('/api/companies/[id]/directors');
      expect(stderrText).toContain('RESPONSE_SHAPE');
      expect(logged.join('\n'), 'the command prints no table for an unreadable answer').toBe('');
    });
  });

  describe('a captured proposal', () => {
    const ADD_ARGUMENTS = [
      'people',
      'directors',
      '--company',
      COMPANY_ID,
      'add',
      '--name',
      'Jane Doe',
      '--mailing-address',
      MAILING_ADDRESS_ID,
      '--delivery-address',
      DELIVERY_ADDRESS_ID,
      '--appointed-date',
      '2026-01-15',
    ];
    const CAPTURED = { data: { pending_change_id: PENDING_CHANGE_ID, status: 'pending' }, error: null, meta: { captured: true } };

    it('exits 13 and names the pending change id on stderr', async () => {
      stubFetch(() => jsonResponse(CAPTURED, 202));

      await runMain(ADD_ARGUMENTS);

      expect(process.exitCode).toBe(EXIT.PENDING_APPROVAL);
      expect(stderrText).toContain(PENDING_CHANGE_ID);
      expect(logged, 'human mode prints nothing on stdout').toEqual([]);
    });

    it('under --json, stdout holds { data, meta } as the server sent it', async () => {
      stubFetch(() => jsonResponse(CAPTURED, 202));

      await runMain([...ADD_ARGUMENTS, '--json']);

      expect(process.exitCode).toBe(EXIT.PENDING_APPROVAL);
      expect(JSON.parse(logged.join('\n'))).toEqual({ data: CAPTURED.data, meta: { captured: true } });
    });
  });

  describe('error details', () => {
    it('human mode prints the details beneath the message as key-value lines', async () => {
      stubFetch(() =>
        jsonResponse(
          { data: null, error: { code: 'HAS_BLOCKERS', message: 'Cannot delete this record', details: { blockers: ['shares', 'meetings'] } }, meta: {} },
          409,
        ),
      );

      await runMain(['people', 'directors', 'list', '--company', COMPANY_ID]);

      expect(process.exitCode).toBe(EXIT.CONFLICT);
      const lines = stderrText.split('\n');
      const messageIndex = lines.findIndex((line) => line.includes('Cannot delete this record'));
      expect(messageIndex, 'precondition: the message printed').toBeGreaterThanOrEqual(0);
      expect(lines.slice(messageIndex + 1).join('\n')).toMatch(/blockers\s+\["shares","meetings"\]/);
    });
  });

  it('buildProgram sets the exit override on a subcommand before it is registered', () => {
    const program = buildProgram();
    const subcommand = program.commands.find((command) => command.name() === 'people');
    expect(subcommand, 'precondition: the people domain is registered').toBeDefined();
    // A subcommand inherits the override only when it is created after `exitOverride()`.
    expect(() => subcommand?.error('probe', { exitCode: 2, code: 'probe' })).toThrow(CommanderError);
  });

  describe('a failure under --json', () => {
    it('prints the error as JSON on stdout, and keeps the line on stderr', async () => {
      globalThis.fetch = vi.fn(async () =>
        jsonResponse({ data: null, error: { code: 'FORBIDDEN', message: 'No access.', details: { blockers: ['role'] } }, meta: {} }, 403),
      ) as unknown as typeof fetch;

      await runMain(['companies', 'list', '--json']);

      expect(logged).toHaveLength(1);
      expect(JSON.parse(logged[0] ?? '')).toEqual({
        error: { code: 'FORBIDDEN', message: 'No access.', details: { blockers: ['role'] } },
      });
      expect(stderrText).toContain('error [FORBIDDEN]: No access.');
      expect(process.exitCode).toBe(EXIT.FORBIDDEN);
    });

    it('prints a fault that stops the command before any request, such as a missing key', async () => {
      delete process.env.CORPBOOK_API_KEY;
      process.env.CORPBOOK_CONFIG = '/nonexistent/corpbook/config.json';
      try {
        await runMain(['companies', 'list', '--json']);
      } finally {
        delete process.env.CORPBOOK_CONFIG;
      }

      expect(JSON.parse(logged[0] ?? '')).toMatchObject({ error: { code: 'CONFIG_ERROR' } });
      expect(process.exitCode).toBe(EXIT.CONFIG);
    });

    it('prints nothing on stdout for a failure without --json', async () => {
      globalThis.fetch = vi.fn(async () =>
        jsonResponse({ data: null, error: { code: 'FORBIDDEN', message: 'No access.' }, meta: {} }, 403),
      ) as unknown as typeof fetch;

      await runMain(['companies', 'list']);

      expect(logged).toEqual([]);
      expect(stdoutText).toBe('');
    });
  });

  describe('config set', () => {
    it.each([
      ['a key without the tsk_ prefix', ['config', 'set', 'api-key', 'nope'], EXIT.CONFIG, 'CONFIG_ERROR'],
      ['an unknown field', ['config', 'set', 'colour', 'blue'], EXIT.USAGE, 'CLI_ERROR'],
    ])('exits with the documented code for %s', async (_name, argv, exitCode, errorCode) => {
      process.env.CORPBOOK_CONFIG = '/nonexistent/corpbook/config.json';
      try {
        await runMain(argv);
      } finally {
        delete process.env.CORPBOOK_CONFIG;
      }

      expect(process.exitCode).toBe(exitCode);
      expect(stderrText).toContain(`error [${errorCode}]:`);
    });
  });
});
