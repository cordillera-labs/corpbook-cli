/**
 * The CLI's commands against the disclosure tree in
 * `@corpbook/contracts/disclosure-tree`.
 *
 * The tree is the one definition. A command with no entry, an entry naming a
 * command the CLI lacks, or a rename row that disagrees with the program fails
 * here.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Command } from 'commander';
import { DISCLOSURE_TREE, entryById, isCallable } from '@corpbook/contracts/disclosure-tree';
import { buildProgram } from './index.js';
import { CLI_ENTRIES, RENAME_TABLE, type RenameRow } from './disclosure-binding.js';

const SOURCE_DIRECTORY = fileURLToPath(new URL('./', import.meta.url));

/** Every leaf command path of a program: a command with no subcommand. */
function leafPaths(command: Command, prefix: string[] = []): string[] {
  return command.commands.flatMap((child) => {
    const path = [...prefix, child.name()];
    return child.commands.length > 0 ? leafPaths(child, path) : [path.join(' ')];
  });
}

/** The commander command at a space-separated path, or undefined. */
function commandAt(program: Command, path: string): Command | undefined {
  let node: Command | undefined = program;
  for (const name of path.split(' ')) node = node?.commands.find((child) => child.name() === name);
  return node;
}

/** `rename-baseline.json`: every leaf command path of the program before the plan, written from `buildProgram()` and `setup set`. */
const baseline = JSON.parse(readFileSync(`${SOURCE_DIRECTORY}rename-baseline.json`, 'utf8')) as string[];

const PROGRAM = buildProgram();
const LEAVES = leafPaths(PROGRAM);

/**
 * The commands added after the baseline, which no baseline path maps to: those of the disclosure tree, the membership
 * class group, the beneficial-ownership register list, and the director history commands, which replace
 * `directors update`.
 */
const ADDED_COMMANDS = [
  'status',
  'governance resolutions list',
  'settings access list',
  'feedback submit',
  'feedback list',
  'feedback comment',
  'feedback comments',
  'people members classes list',
  'people members classes add',
  'people members classes update',
  'beneficial-ownership list',
  'people directors history',
  'people directors resign',
  'people directors correct',
  'people directors undo',
];

describe('the rename covers every command the CLI registered before the plan', () => {
  const rowsByFrom = new Map<string, RenameRow[]>();
  for (const row of RENAME_TABLE) rowsByFrom.set(row.from, [...(rowsByFrom.get(row.from) ?? []), row]);
  const retired = RENAME_TABLE.filter((row) => row.kind === 'moved' || row.kind === 'removed');

  it('the baseline holds the 99 paths of the program before the plan', () => {
    expect(baseline).toHaveLength(99);
    for (const known of ['compliance update-contact', 'compliance agm-history', 'directors list', 'people get', 'setup set']) {
      expect(baseline, `precondition: the baseline holds ${known}`).toContain(known);
    }
    expect(retired.length, 'precondition: the derived retired list is non-empty').toBeGreaterThan(0);
  });

  it('every baseline path has exactly one row, and no row names a path outside the baseline', () => {
    expect(baseline.filter((path) => (rowsByFrom.get(path) ?? []).length !== 1)).toEqual([]);
    expect(RENAME_TABLE.filter((row) => !baseline.includes(row.from)).map((row) => row.from)).toEqual([]);
  });

  it('every changed left-hand path is absent as a leaf, and may survive only as a group', () => {
    const leaves = new Set(LEAVES);
    for (const row of retired) {
      expect(leaves.has(row.from), `${row.from} must not stay a command`).toBe(false);
    }
    const group = commandAt(PROGRAM, 'compliance agm-history');
    expect(group?.commands.length, 'compliance agm-history is now a group').toBeGreaterThan(0);
  });

  it('every right-hand path resolves to a command', () => {
    const moved = RENAME_TABLE.filter((row): row is Extract<RenameRow, { kind: 'moved' }> => row.kind === 'moved');
    expect(moved.length, 'precondition: the table moves commands').toBeGreaterThan(50);
    expect(moved.filter((row) => !LEAVES.includes(row.to)).map((row) => `${row.from} -> ${row.to}`)).toEqual([]);
  });

  it('every leaf command is a right-hand path, an unchanged baseline path, or an added command', () => {
    const accounted = new Set<string>([
      ...ADDED_COMMANDS,
      ...RENAME_TABLE.flatMap((row) => (row.kind === 'moved' ? [row.to] : row.kind === 'unchanged' ? [row.from] : [])),
    ]);
    expect(LEAVES.filter((path) => !accounted.has(path))).toEqual([]);
  });

  it('removes setup set, and keeps the setup read at overview setup', () => {
    expect(RENAME_TABLE.find((row) => row.from === 'setup set')?.kind).toBe('removed');
    expect(LEAVES, 'precondition: overview setup is present').toContain('overview setup');
    expect(LEAVES.filter((path) => path.startsWith('setup'))).toEqual([]);
  });
});

describe('every registered CLI command is bound by exactly one tree entry', () => {
  it('each leaf has one entry, and each entry names a registered command', () => {
    expect(LEAVES, 'precondition: the program registers a known command').toContain('people directors list');
    expect(entryById('list_directors')?.state, 'precondition: the tree holds a known entry').toBe('live');
    for (const leaf of LEAVES) {
      const bound = DISCLOSURE_TREE.filter((entry) => isCallable(entry) && entry.cli.includes(leaf));
      expect(
        bound.map((entry) => entry.id),
        leaf,
      ).toHaveLength(1);
    }
    const missing = [...CLI_ENTRIES.keys()].filter((path) => !LEAVES.includes(path));
    expect(missing).toEqual([]);
  });
});

describe('the CLI reads its entries from the shared module', () => {
  it('declares no tree entry in cli/src', () => {
    expect(entryById('list_directors'), 'precondition: the shared module holds a known id').toBeDefined();
    const sources = readdirSync(SOURCE_DIRECTORY, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .map((name) => ({ name, text: readFileSync(`${SOURCE_DIRECTORY}${name}`, 'utf8') }));
    expect(sources.length, 'precondition: the source scan found modules').toBeGreaterThan(10);
    const declaring = sources.filter(
      ({ text }) => /DISCLOSURE_TREE\s*(:|=)/.test(text) || /state:\s*'(live|reserved|human_only|stub)'/.test(text),
    );
    expect(declaring.map(({ name }) => name)).toEqual([]);
  });
});

describe('a name the tree reserves or hands to a person has no command', () => {
  it('registers no command for a reserved entry, and no governance approvals unlink', () => {
    const reserved = DISCLOSURE_TREE.filter((entry) => entry.state === 'reserved');
    expect(
      reserved.map((entry) => entry.id),
      'precondition: the tree holds login and unlink_record_approval as reserved entries',
    ).toEqual(expect.arrayContaining(['login', 'unlink_record_approval']));
    expect(PROGRAM.commands.map((command) => command.name())).not.toContain('login');
    expect(commandAt(PROGRAM, 'governance approvals unlink')).toBeUndefined();
    expect(commandAt(PROGRAM, 'governance approvals link'), 'precondition: link is registered').toBeDefined();
  });

  it('registers no command for a human_only entry', () => {
    const humanOnly = DISCLOSURE_TREE.filter((entry) => entry.state === 'human_only');
    expect(humanOnly.map((entry) => entry.id), 'precondition: the tree holds invite_member as human_only').toContain('invite_member');
    expect(LEAVES.filter((path) => path.startsWith('settings')).sort()).toEqual(['settings access list', 'settings pending-changes list']);
  });

  it('keeps list_company_access out of the binding exceptions once the CLI binds it', () => {
    expect(entryById('list_company_access')?.state, 'precondition').toBe('live');
    expect(entryById('list_company_access')).toMatchObject({ cli: ['settings access list'] });
  });
});
