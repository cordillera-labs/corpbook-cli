/**
 * CLI enumeration and the `status` stub.
 *
 * A group invoked with no subcommand enumerates what it holds from the shared
 * tree. It issues no request and needs no credential.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Command } from 'commander';
import { DISCLOSURE_TREE, conditionOfPath, isCallable, type Condition, type TreeEntry } from '@corpbook/contracts/disclosure-tree';
import { buildProgram } from './index.js';
import { enumerateNode, type EnumerationNode } from './enumeration.js';

interface Captured {
  stdout: string;
  stderr: string;
  fetchCalls: number;
}

describe('enumeration', () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls: number;
  let logged: string[];
  let errored: string[];

  beforeEach(() => {
    // No credential and no config file: enumeration must still answer.
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
    process.env.CORPBOOK_CONFIG = '/nonexistent/corpbook-enumeration-test.json';
    process.exitCode = 0;
    fetchCalls = 0;
    logged = [];
    errored = [];
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error('enumeration must send no request');
    }) as unknown as typeof fetch;
    vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
      logged.push(String(chunk));
      return true;
    });
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      errored.push(String(chunk));
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    globalThis.fetch = originalFetch;
    delete process.env.CORPBOOK_CONFIG;
    process.exitCode = 0;
  });

  async function run(argv: string[], program: Command = buildProgram()): Promise<Captured> {
    program.exitOverride();
    await program.parseAsync(['node', 'corpbook', ...argv]);
    return { stdout: logged.join('\n'), stderr: errored.join(''), fetchCalls };
  }

  async function nodeOf(argv: string[], program?: Command): Promise<EnumerationNode> {
    const result = await run([...argv, '--json'], program);
    expect(result.stdout.length, 'precondition: the command produced output').toBeGreaterThan(0);
    return JSON.parse(result.stdout) as EnumerationNode;
  }

  // -- the root --------------------------------------------------------------

  it('names the level-0 commands and the domains as two labelled groups, and omits login', async () => {
    const root = await nodeOf([]);
    const [commands, domains] = root.groups ?? [];
    expect(commands?.label).toBe('Commands you can run now');
    expect(domains?.label).toBe('Domains');
    expect(commands?.entries.length, 'precondition: the level-0 group is non-empty').toBeGreaterThan(0);
    const commandNames = commands?.entries.map((entry) => entry.name) ?? [];
    expect(commandNames).toEqual(expect.arrayContaining(['companies', 'whoami', 'reference', 'status', 'config']));
    const domainNames = domains?.entries.map((entry) => entry.name) ?? [];
    expect(domainNames).toEqual([
      'overview',
      'people',
      'shares',
      'governance',
      'documents',
      'data-room',
      'beneficial-ownership',
      'compliance',
      'settings',
    ]);
    expect(domainNames, 'Filings has no callable CLI binding').not.toContain('filings');
    expect(domainNames, 'Finances is web-only until accounting API/CLI bindings exist').not.toContain('finances');
    expect([...commandNames, ...domainNames]).not.toContain('login');
  });

  it('marks status as a stub and does not name login: two answers to unimplemented', async () => {
    const root = await nodeOf([]);
    const status = root.groups?.[0]?.entries.find((entry) => entry.name === 'status');
    expect(status?.state).toBe('stub');
    expect(JSON.stringify(root)).not.toContain('login');
    const human = await run([]);
    expect(human.stdout).toMatch(/status\s.*stub/i);
    expect(human.stdout).not.toContain('login');
  });

  it('prints the human root with its two labels', async () => {
    const result = await run([]);
    expect(result.stdout.length, 'precondition: the command produced output').toBeGreaterThan(0);
    expect(result.stdout).toContain('Commands you can run now');
    expect(result.stdout).toContain('Domains');
  });

  // -- offline ----------------------------------------------------------------

  it('issues no request and succeeds with no credential configured, at every level', async () => {
    for (const argv of [[], ['people'], ['people', 'directors'], ['governance', 'templates'], ['settings']]) {
      const result = await run(argv);
      expect(result.stdout.length, `precondition: ${argv.join(' ')} produced output`).toBeGreaterThan(0);
      expect(process.exitCode).toBe(0);
    }
    expect(fetchCalls).toBe(0);
  });

  // -- a domain ----------------------------------------------------------------

  it('names a domain command and marks each read or write, against the tree', async () => {
    const directors = await nodeOf(['people', 'directors']);
    const operations = directors.operations ?? [];
    expect(operations.length, 'precondition: the node lists operations').toBeGreaterThan(0);
    const byName = new Map(operations.map((operation) => [operation.name, operation]));
    expect(byName.get('people directors list')?.effect).toBe('read');
    expect(byName.get('people directors add')?.effect).toBe('write');
    expect(byName.get('people directors list')?.id).toBe('list_directors');
    for (const operation of operations) {
      const entry = DISCLOSURE_TREE.find((candidate) => candidate.id === operation.id);
      expect(entry && isCallable(entry) ? entry.effect : null, operation.id).toBe(operation.effect);
    }
    expect(directors.path).toBe('people.directors');
  });

  it('enumerates a sectioned domain by section, and a section by operation', async () => {
    const governance = await nodeOf(['governance']);
    expect(governance.sections?.map((section) => section.command)).toEqual([
      'governance meetings',
      'governance resolutions',
      'governance templates',
      'governance approvals',
    ]);
    expect(governance.sections?.find((section) => section.command === 'governance meetings')?.operations).toBeGreaterThan(5);
    expect(governance.operations ?? [], 'a sectioned domain opens nothing itself').toEqual([]);
  });

  it('enumerates governance resolutions with list alone, and omits the reserved compositions', async () => {
    const reserved = DISCLOSURE_TREE.filter((entry) => entry.state === 'reserved' && entry.path === 'governance.resolutions').map((entry) => entry.id);
    expect(reserved, 'precondition: the tree reserves the composition entries').toHaveLength(5);
    const resolutions = await nodeOf(['governance', 'resolutions']);
    const names = (resolutions.operations ?? []).map((operation) => operation.name);
    expect(names).toEqual(['governance resolutions list']);
    for (const word of ['create', 'show', 'add-clause', 'remove-clause', 'move-clause']) {
      expect(names.join(' ')).not.toContain(word);
    }
  });

  it('omits the unlink command from the approvals node', async () => {
    const approvals = await nodeOf(['governance', 'approvals']);
    expect((approvals.operations ?? []).map((operation) => operation.name)).toEqual(['governance approvals link']);
  });

  it('marks shareholders and members with their conditions under people', async () => {
    const people = await nodeOf(['people']);
    const sections = new Map((people.sections ?? []).map((section) => [section.command, section]));
    expect(sections.get('people shareholders')?.condition).toEqual({ has_share_capital: true });
    expect(sections.get('people members')?.condition).toEqual({ has_share_capital: false });
    expect(sections.get('people directors')?.condition).toBeUndefined();
    expect([...sections.keys()]).toEqual(
      expect.arrayContaining(['people directors', 'people officers', 'people shareholders', 'people members', 'people individuals']),
    );
  });

  // -- the human-only list ----------------------------------------------------

  it('lists a human_only entry in in_web_app, prints it under its label, and registers no command for it', async () => {
    const settings = await nodeOf(['settings']);
    const item = (settings.in_web_app ?? []).find((candidate) => candidate.id === 'invite_member');
    expect(item, 'precondition: the real tree holds invite_member as human_only in settings').toBeDefined();
    expect(item?.web).toBe('/company/[id]/settings/access');
    expect(Object.keys(item ?? {}).sort(), 'the item carries nothing that reads as callable').toEqual(['description', 'id', 'web']);
    expect((settings.operations ?? []).map((operation) => operation.id)).not.toContain('invite_member');
    const human = await run(['settings']);
    expect(human.stdout).toContain('Done by a person in the web app');
    expect(human.stdout).toContain('/company/[id]/settings/access');
  });

  it('lists a fixture copy of invite_member in operations once it is live and a command is bound', () => {
    const program = buildProgram();
    const settings = program.commands.find((command) => command.name() === 'settings') as Command;
    settings.command('invite').description('Fixture command bound to the fixture entry');
    const fixtureTree: TreeEntry[] = DISCLOSURE_TREE.map((entry) =>
      entry.id === 'invite_member'
        ? { id: entry.id, state: 'live', path: entry.path, effect: entry.effect, route: entry.route, mcp: null, cli: ['settings invite'] }
        : entry,
    );
    const node = enumerateNode(settings, fixtureTree);
    expect(node.operations?.map((operation) => operation.id)).toContain('invite_member');
    expect((node.in_web_app ?? []).map((item) => item.id)).not.toContain('invite_member');
  });

  // -- the shared schema ------------------------------------------------------

  const FIXTURE_COMPANIES: { name: string; has_share_capital: boolean; register: boolean }[] = [
    { name: 'BC company with share capital', has_share_capital: true, register: true },
    { name: 'company with no share capital', has_share_capital: false, register: false },
    { name: 'federal company, ISC register', has_share_capital: true, register: true },
  ];

  function holds(condition: Condition | undefined, company: { has_share_capital: boolean; register: boolean }): boolean {
    if (condition === undefined) return true;
    if (condition === 'beneficial_ownership_register') return company.register;
    return condition.has_share_capital === company.has_share_capital;
  }

  /** Every node of the program, by walking enumeration from the root. */
  function walk(program: Command): EnumerationNode[] {
    const nodes: EnumerationNode[] = [];
    const visit = (command: Command, path: string[]) => {
      const node = enumerateNode(command);
      nodes.push(node);
      for (const child of command.commands) if (child.commands.length > 0) visit(child, [...path, child.name()]);
    };
    visit(program, []);
    return nodes;
  }

  it('gives the same ids and paths as the tree for each fixture company, once its policy filters the output', () => {
    const nodes = walk(buildProgram());
    expect(nodes.length, 'precondition: the walk reached many nodes').toBeGreaterThan(20);
    expect(new Set(FIXTURE_COMPANIES.map((company) => company.has_share_capital)).size, 'precondition: both kinds of company').toBe(2);
    for (const company of FIXTURE_COMPANIES) {
      // A level-0 command that is itself an operation sits in the root's first group, with its id.
      const levelZero = nodes.flatMap((node) => (node.groups?.[0]?.entries ?? []).flatMap((entry) => (entry.id === undefined ? [] : [`|${entry.id}`])));
      const actual = [
        ...levelZero,
        ...nodes.flatMap((node) =>
          (node.operations ?? [])
            .filter((operation) => holds(operation.condition, company) && holds(conditionOfPath(node.path as never), company))
            .map((operation) => `${node.path}|${operation.id}`),
        ),
      ].sort();
      const expected = DISCLOSURE_TREE.filter(
        (entry): entry is Extract<TreeEntry, { state: 'live' | 'stub' }> =>
          isCallable(entry) && entry.cli.length > 0 && holds(entry.condition, company) && holds(conditionOfPath(entry.path), company),
      )
        .flatMap((entry) => entry.cli.map(() => `${entry.path}|${entry.id}`))
        .sort();
      expect(actual, company.name).toEqual(expected);
    }
  });

  // -- descriptions (O9) -------------------------------------------------------

  it('describes addresses update as an edit everywhere the address is used, and assign as leaving it unchanged', async () => {
    const addresses = await nodeOf(['people', 'individuals', 'addresses']);
    const byName = new Map((addresses.operations ?? []).map((operation) => [operation.name, operation]));
    const update = byName.get('people individuals addresses update');
    const assign = byName.get('people individuals addresses assign');
    expect(update, 'precondition: update is enumerated').toBeDefined();
    expect(update?.description).toMatch(/everywhere/i);
    expect(update?.description).toContain('people individuals addresses assign');
    expect(assign?.description).toMatch(/unchanged/i);
  });

  // -- an unknown subcommand --------------------------------------------------

  it('denies an unknown subcommand at a group with a usage error and sends nothing', async () => {
    await run(['people', 'nope']);
    expect(process.exitCode).toBe(2);
    expect(errored.join('')).toContain('nope');
    expect(fetchCalls).toBe(0);
  });

  // -- the status stub ---------------------------------------------------------

  it('the status stub sends no request, exits NOT_IMPLEMENTED, and names whoami and companies list', async () => {
    process.env.CORPBOOK_API_KEY = 'tsk_status_stub';
    const result = await run(['status']);
    delete process.env.CORPBOOK_API_KEY;
    const output = `${result.stdout}${result.stderr}`;
    expect(output.length, 'precondition: the stub produced output').toBeGreaterThan(0);
    expect(output).toContain('whoami');
    expect(output).toContain('companies list');
    expect(process.exitCode).toBe(11);
    expect(fetchCalls).toBe(0);
  });

  it('the status stub works with no credential, since it does not use action()', async () => {
    await run(['status']);
    expect(process.exitCode, 'exit 3 would mean the stub resolved a config').toBe(11);
  });

  it('under --json the status stub writes the error object to stdout, not an empty success payload', async () => {
    const result = await run(['status', '--json']);
    expect(result.stdout.length, 'precondition: the stub produced output').toBeGreaterThan(0);
    const parsed = JSON.parse(result.stdout) as { error: { code: string; message: string; see: string[] }; data?: unknown };
    expect(parsed.error.code).toBe('NOT_IMPLEMENTED');
    expect(parsed.error.see).toEqual(['whoami', 'companies list']);
    expect(parsed.error.message.length).toBeGreaterThan(0);
    expect(parsed.data).toBeUndefined();
    expect(process.exitCode).toBe(11);
  });
});
