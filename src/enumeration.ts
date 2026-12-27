/**
 * CLI enumeration: a group invoked with no subcommand lists what it holds, read
 * from the shared disclosure tree.
 *
 * Enumeration reads the command tree and the shared tree, never the API. It
 * sends no request and resolves no config, so it works offline and with no
 * credential, and `localAction` runs it for that reason. It is not `--help`
 * renamed: help is prose for a person, and enumeration is structured, honours
 * `--json`, and marks each operation `read`, `write` or `destructive`.
 *
 * The output shares its schema with the MCP server's `corpbook_open`, plus
 * `command` (the CLI path of the node), which only a CLI node carries. The CLI
 * emits the unconditioned tree, because it reads no company policy: a node that
 * depends on the statute carries its `condition`. Nothing is hidden here, and
 * that asymmetry with the MCP server is deliberate: a CLI subcommand costs
 * nothing until it is invoked.
 */
import type { Command } from 'commander';
import {
  DISCLOSURE_TREE,
  DOMAINS,
  conditionOfPath,
  type Condition,
  type DomainName,
  type EntryState,
  type Effect,
  type HumanOnlyEntry,
  type TreeEntry,
  type TreePath,
} from '@corpbook/contracts/disclosure-tree';
import { indexCliEntries } from './disclosure-binding.js';
import { localAction } from './context.js';
import { CliError, EXIT } from './errors.js';
import { makeContext, renderJson, type RenderContext } from './output.js';

/** A command or domain named at the root. */
export interface EnumerationEntry {
  /** The tree entry's id, for a level-0 command that is itself an operation. */
  id?: string;
  name: string;
  command: string;
  kind: 'command' | 'group' | 'domain';
  description: string;
  /** The tree path of a domain; the entry's state, where the entry is a stub. */
  path?: TreePath;
  state?: EntryState;
  condition?: Condition;
}

export interface EnumerationSection {
  path: TreePath;
  command: string;
  label: string;
  operations: number;
  condition?: Condition;
}

export interface EnumerationOperation {
  id: string;
  name: string;
  effect: Effect;
  state: EntryState;
  description: string;
  condition?: Condition;
}

export interface EnumerationWebItem {
  id: string;
  description: string;
  web: string;
  condition?: Condition;
}

export interface EnumerationNode {
  path: TreePath;
  command: string;
  label: string;
  description: string;
  groups?: { label: string; entries: EnumerationEntry[] }[];
  sections?: EnumerationSection[];
  operations?: EnumerationOperation[];
  in_web_app?: EnumerationWebItem[];
}

/** The label of the heading the human-only list prints under. */
export const IN_WEB_APP_LABEL = 'Done by a person in the web app';

/** The words of a command's path below the program, `[]` for the root. */
function wordsOf(command: Command): string[] {
  const words: string[] = [];
  for (let node: Command | null = command; node?.parent; node = node.parent) words.unshift(node.name());
  return words;
}

/** Every leaf command beneath a node, as a space-separated path from the program. */
function leafPathsBelow(command: Command, prefix: string[]): string[] {
  return command.commands.flatMap((child) => {
    const path = [...prefix, child.name()];
    return child.commands.length > 0 ? leafPathsBelow(child, path) : [path.join(' ')];
  });
}

/** The longest dotted prefix every path shares: the tree path of a group of entries. */
function commonTreePath(paths: readonly TreePath[]): TreePath {
  const [first, ...rest] = paths.map((path) => (path === '' ? [] : path.split('.')));
  if (first === undefined) return '';
  let shared = first;
  for (const segments of rest) {
    let length = 0;
    while (length < shared.length && shared[length] === segments[length]) length += 1;
    shared = shared.slice(0, length);
  }
  return shared.join('.') as TreePath;
}

function titleCase(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1).replaceAll('-', ' ');
}

/**
 * Enumerate one node of the command tree against the tree. `tree` defaults to
 * the shared tree; a test passes a fixture tree.
 */
export function enumerateNode(node: Command, tree: readonly TreeEntry[] = DISCLOSURE_TREE): EnumerationNode {
  const index = indexCliEntries(tree);
  const words = wordsOf(node);
  const prefix = words.join(' ');

  const entryAt = (path: string) => {
    const entry = index.get(path);
    if (entry === undefined) throw new Error(`The command "${path}" has no entry in the disclosure tree.`);
    return entry;
  };
  const treePathOfGroup = (group: Command): TreePath =>
    commonTreePath(leafPathsBelow(group, wordsOf(group)).map((path) => entryAt(path).path));

  const treePath = treePathOfGroup(node);
  const leaves = node.commands.filter((child) => child.commands.length === 0);
  const groups = node.commands.filter((child) => child.commands.length > 0);

  const result: EnumerationNode = {
    path: treePath,
    command: prefix,
    label: labelOf(words, treePath),
    description: node.description(),
  };

  if (words.length === 0) {
    const levelZero: EnumerationEntry[] = [];
    const domains: EnumerationEntry[] = [];
    for (const child of node.commands) {
      const childWords = [child.name()];
      const childPath = child.commands.length > 0 ? treePathOfGroup(child) : entryAt(child.name()).path;
      if (childPath === '') {
        const entry = child.commands.length === 0 ? entryAt(child.name()) : undefined;
        levelZero.push({
          ...(entry !== undefined ? { id: entry.id } : {}),
          name: child.name(),
          command: childWords.join(' '),
          kind: child.commands.length > 0 ? 'group' : 'command',
          description: child.description(),
          ...(entry !== undefined && entry.state === 'stub' ? { state: entry.state } : {}),
        });
      } else {
        const condition = conditionOfPath(childPath);
        domains.push({
          name: child.name(),
          command: child.name(),
          kind: 'domain',
          path: childPath.split('.')[0] as DomainName,
          description: child.description(),
          ...(condition !== undefined ? { condition } : {}),
        });
      }
    }
    const domainOrder = Object.keys(DOMAINS);
    domains.sort((left, right) => domainOrder.indexOf(left.path ?? '') - domainOrder.indexOf(right.path ?? ''));
    result.groups = [
      { label: 'Commands you can run now', entries: levelZero },
      { label: 'Domains', entries: domains },
    ];
    return result;
  }

  if (groups.length > 0) {
    result.sections = groups.map((group) => {
      const groupPath = treePathOfGroup(group);
      const condition = conditionOfPath(groupPath);
      return {
        path: groupPath,
        command: wordsOf(group).join(' '),
        label: labelOf(wordsOf(group), groupPath),
        operations: leafPathsBelow(group, wordsOf(group)).length,
        ...(condition !== undefined ? { condition } : {}),
      };
    });
  }

  if (leaves.length > 0) {
    result.operations = leaves.map((leaf) => {
      const entry = entryAt(`${prefix} ${leaf.name()}`);
      return {
        id: entry.id,
        name: `${prefix} ${leaf.name()}`,
        effect: entry.effect,
        state: entry.state,
        description: leaf.description(),
        ...(entry.condition !== undefined ? { condition: entry.condition } : {}),
      };
    });
  }

  // The human-only list sits on the node that is the tree path itself: the domain, or the section.
  if (treePath !== '' && words.length === treePath.split('.').length) {
    const webItems = tree
      .filter((entry): entry is HumanOnlyEntry => entry.state === 'human_only' && entry.path === treePath)
      .map((entry) => ({
        id: entry.id,
        description: entry.description,
        web: entry.web,
        ...(entry.condition !== undefined ? { condition: entry.condition } : {}),
      }));
    if (webItems.length > 0) result.in_web_app = webItems;
  }

  return result;
}

/** A node's label: a domain's or section's own, or a title for a group the tree does not split. */
function labelOf(words: readonly string[], treePath: TreePath): string {
  if (words.length === 0) return 'Corpbook';
  if (treePath === '') return titleCase(words.join(' '));
  const [domainName, sectionName] = treePath.split('.') as [DomainName, string | undefined];
  const domain = DOMAINS[domainName];
  const sections: Readonly<Record<string, { label: string }>> = domain.sections;
  const treeLabel = sectionName === undefined ? domain.label : `${domain.label}: ${sections[sectionName]?.label ?? titleCase(sectionName)}`;
  return words.length === treePath.split('.').length ? treeLabel : `${treeLabel}: ${titleCase(words[words.length - 1] ?? '')}`;
}

/** Render a node for a person. */
export function renderEnumeration(node: EnumerationNode): string {
  const lines: string[] = [];
  if (node.groups !== undefined) {
    lines.push(`corpbook: ${node.description}`, '');
    for (const group of node.groups) {
      lines.push(`${group.label}:`);
      for (const entry of group.entries) {
        const mark = entry.state === 'stub' ? ' [stub: not implemented yet]' : entry.kind === 'group' ? ' [group]' : '';
        const condition = entry.condition === undefined ? '' : ` (${describeCondition(entry.condition)})`;
        lines.push(`  ${entry.name.padEnd(22)}${entry.description}${mark}${condition}`);
      }
      lines.push('');
    }
    lines.push('Run `corpbook <name>` to see what a domain or group holds, and `corpbook status` for the operating context.');
    return lines.join('\n');
  }

  lines.push(`corpbook ${node.command}: ${node.description}`, '');
  for (const section of node.sections ?? []) {
    const condition = section.condition === undefined ? '' : ` (${describeCondition(section.condition)})`;
    lines.push(`  ${section.command.padEnd(34)}[${section.operations} commands]${condition}`);
  }
  for (const operation of node.operations ?? []) {
    const condition = operation.condition === undefined ? '' : ` (${describeCondition(operation.condition)})`;
    const stub = operation.state === 'stub' ? ' [stub]' : '';
    lines.push(`  ${operation.name.padEnd(34)}(${operation.effect})${stub}${condition} ${operation.description}`);
  }
  if (node.in_web_app !== undefined) {
    lines.push('', IN_WEB_APP_LABEL);
    for (const item of node.in_web_app) lines.push(`  ${item.id}: ${item.description} (${item.web})`);
  }
  lines.push('', `Run \`corpbook ${node.command} <command> --help\` for a command's options.`);
  return lines.join('\n');
}

function describeCondition(condition: Condition): string {
  if (condition === 'beneficial_ownership_register') return 'only for a company with a beneficial-ownership register';
  return condition.has_share_capital ? 'only for a company with share capital' : 'only for a company without share capital';
}

function emitNode(context: RenderContext, node: EnumerationNode): void {
  context.write(context.mode === 'json' ? renderJson(node) : renderEnumeration(node));
}

/**
 * Make every group of the program enumerate when invoked with no subcommand.
 * Call it once, after every command is registered.
 */
export function registerEnumeration(program: Command, tree: readonly TreeEntry[] = DISCLOSURE_TREE): void {
  const visit = (group: Command): void => {
    group.action(
      localAction((command) => {
        if (command.args.length > 0) {
          throw new CliError(
            `Unknown command "${command.args[0]}" for "corpbook ${wordsOf(command).join(' ')}". Run it with no command to list what it holds.`,
            EXIT.USAGE,
            'USAGE',
          );
        }
        const options = command.optsWithGlobals<{ json?: boolean }>();
        emitNode(makeContext(options.json ? 'json' : 'human'), enumerateNode(command, tree));
      }),
    );
    for (const child of group.commands) if (child.commands.length > 0) visit(child);
  };
  visit(program);
}
