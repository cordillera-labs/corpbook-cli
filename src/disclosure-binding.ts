/**
 * The CLI's binding to the disclosure tree in `@corpbook/contracts/disclosure-tree`.
 *
 * The CLI keeps no entry of its own. Each entry names its CLI command paths, and
 * this module indexes them: path to entry. It also holds the rename table, one
 * row per command path the CLI registered before the plan (the 99 paths of
 * `rename-baseline.json`), so a reader can see where each command went and the
 * test can hold the table to the program.
 */
import { DISCLOSURE_TREE, isCallable, type CallableEntry, type TreeEntry } from '@corpbook/contracts/disclosure-tree';

/** Where a command path of the program before the plan went. */
export type RenameRow =
  | { readonly from: string; readonly kind: 'moved'; readonly to: string }
  | { readonly from: string; readonly kind: 'unchanged' }
  | { readonly from: string; readonly kind: 'removed'; readonly reason: string };

const moved = (from: string, to: string): RenameRow => ({ from, kind: 'moved', to });
const unchanged = (from: string): RenameRow => ({ from, kind: 'unchanged' });

/** Rows for a group whose every command keeps its name under a new prefix. */
function movedGroup(fromPrefix: string, toPrefix: string, names: readonly string[]): RenameRow[] {
  return names.map((name) => moved(`${fromPrefix} ${name}`, `${toPrefix} ${name}`));
}

export const RENAME_TABLE: readonly RenameRow[] = [
  // Level 0 and the groups that keep their paths.
  unchanged('config path'),
  unchanged('config show'),
  unchanged('config set'),
  unchanged('whoami'),
  unchanged('reference statute-defaults'),
  unchanged('reference address-requirements'),
  unchanged('companies list'),
  unchanged('companies create'),
  // Overview.
  moved('companies get', 'overview show'),
  moved('companies update', 'overview update'),
  moved('compliance statutes', 'overview statutes'),
  moved('setup status', 'overview setup'),
  { from: 'setup set', kind: 'removed', reason: 'Skipping the setup wizard is a person\'s act (plan item 3).' },
  // People.
  ...movedGroup('directors', 'people directors', ['list', 'deleted', 'add', 'restore']),
  {
    from: 'directors update',
    kind: 'removed',
    reason:
      'The director register is a history of entries, so the in-place edit is retired: ' +
      '`people directors resign`, `correct` and `undo` each add an entry.',
  },
  ...movedGroup('officers', 'people officers', ['list', 'add-existing', 'add-new', 'resign', 'update']),
  ...movedGroup('shareholders', 'people shareholders', ['list', 'get', 'create']),
  ...movedGroup('members', 'people members', ['list', 'add', 'cease']),
  moved('people list', 'people individuals list'),
  moved('people get', 'people individuals show'),
  moved('people update', 'people individuals update'),
  ...movedGroup('addresses', 'people individuals addresses', ['list', 'create', 'update', 'assign', 'assign-office']),
  // Shares.
  ...movedGroup('share-classes', 'shares classes', ['list', 'create', 'update']),
  ...['list', 'issue', 'transfer', 'redeem'].map((name) => unchanged(`shares ${name}`)),
  // Governance.
  ...movedGroup('meetings', 'governance meetings', [
    'list',
    'get',
    'create',
    'update',
    'set-agenda',
    'attendees',
    'add-attendee',
    'remove-attendee',
    'notices',
    'issue-notice',
    'notice-candidates',
  ]),
  moved('governance actions', 'governance templates actions'),
  moved('governance create-action', 'governance templates create-action'),
  moved('governance resolution-templates', 'governance templates resolution'),
  moved('governance agenda-templates', 'governance templates agenda'),
  moved('governance create-agenda-template', 'governance templates create-agenda'),
  moved('governance required-agenda-items', 'governance templates required-items'),
  moved('link-record', 'governance approvals link'),
  // Documents.
  ...['list', 'get', 'create', 'upload', 'update', 'files', 'attach', 'download', 'versions', 'version', 'tag'].map((name) =>
    unchanged(`documents ${name}`),
  ),
  ...movedGroup('tags', 'documents tags', ['list', 'create', 'rename']),
  // Data room.
  ...['packages list', 'packages show', 'packages create', 'documents add', 'exports add', 'record-views add'].map((name) =>
    unchanged(`data-room ${name}`),
  ),
  // Beneficial ownership.
  ...movedGroup('transparency', 'beneficial-ownership', ['add', 'update', 'send-questionnaire', 'resend-questionnaire']),
  // Compliance.
  moved('compliance contacts', 'compliance recipients list'),
  moved('compliance add-contact', 'compliance recipients add'),
  moved('compliance update-contact', 'compliance recipients update'),
  moved('compliance agm-history', 'compliance agm-history list'),
  moved('compliance add-agm', 'compliance agm-history add'),
  ...movedGroup('reminders', 'compliance reminders', [
    'list',
    'preferences',
    'set-preferences',
    'complete',
    'update-completion',
    'dismiss',
    'snooze',
  ]),
  // Settings.
  moved('pending-changes list', 'settings pending-changes list'),
];

/**
 * The callable tree entry bound to each CLI command path. A path two entries
 * name is a fault in the tree, so the index throws rather than choosing one.
 */
export function indexCliEntries(tree: readonly TreeEntry[]): ReadonlyMap<string, CallableEntry> {
  const entries = new Map<string, CallableEntry>();
  for (const entry of tree) {
    if (!isCallable(entry)) continue;
    for (const path of entry.cli) {
      const existing = entries.get(path);
      if (existing !== undefined) {
        throw new Error(`The disclosure tree binds the CLI command "${path}" twice: ${existing.id} and ${entry.id}.`);
      }
      entries.set(path, entry);
    }
  }
  return entries;
}

export const CLI_ENTRIES: ReadonlyMap<string, CallableEntry> = indexCliEntries(DISCLOSURE_TREE);
