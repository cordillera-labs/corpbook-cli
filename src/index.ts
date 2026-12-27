#!/usr/bin/env node
/**
 * Corpbook CLI entry point.
 *
 * A thin, authenticated client over the Corpbook REST API. It performs NO
 * privilege logic of its own — every request carries a `tsk_` API key and the
 * server enforces auth, RBAC, and company scoping. Sensitive operations
 * (deletes, key management, employee/admin) are session-only and are
 * intentionally not implemented here (see README "Out of scope"). The API admits an
 * approval or a rejection from a key that holds the commit permission, and the
 * CLI implements neither.
 */

import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { Command, CommanderError } from 'commander';
import { DEFAULT_BASE_URL } from './config.js';
import { CLI_VERSION } from './version.js';
import { registerCompanies, registerOverviewCompany } from './commands/companies.js';
import { registerDirectors } from './commands/directors.js';
import { registerOfficers } from './commands/officers.js';
import { registerShareholders, registerShareClasses, registerShares } from './commands/equity.js';
import { registerAddresses, registerIndividuals, registerMembers } from './commands/registry.js';
import { registerDocuments, registerTags } from './commands/documents.js';
import { registerMeetings } from './commands/meetings.js';
import { registerBeneficialOwnership } from './commands/transparency.js';
import { registerApprovals, registerGovernanceTemplates, registerResolutions } from './commands/governance.js';
import { registerCompliance, registerReminders, registerStatutes } from './commands/compliance.js';
import { registerAccess, registerPendingChanges, registerSetup } from './commands/workflow.js';
import { registerDataRoom } from './commands/data-room.js';
import { registerConfig, registerWhoami, registerReference } from './commands/misc.js';
import { registerFeedback } from './commands/feedback.js';
import { registerStatus } from './commands/status.js';
import { registerEnumeration } from './enumeration.js';
import { exitCodeForCommanderError } from './errors.js';

export const VERSION = CLI_VERSION;

/** A domain of the CLI: a group with no operation of its own, which holds the groups the tree places under it. */
function domain(program: Command, name: string, description: string): Command {
  return program.command(name).description(description);
}

export function buildProgram(): Command {
  const program = new Command();

  // Before any command is registered: commander copies the override to a subcommand only when it creates it.
  // With the override, commander writes its own output (usage message, help, version) and throws a
  // CommanderError, which `main()` and `fail()` map to an exit code and write nothing for.
  program.exitOverride();

  program
    .name('corpbook')
    .description(
      'Corpbook CLI — manage Canadian corporate records & compliance via the REST API.\n' +
        'Authenticates with a tsk_ API key (humans or AI agents). Tables by default; --json for agents.',
    )
    .version(VERSION, '-v, --version', 'Print the CLI version')
    .option('--api-key <key>', 'Corpbook API key (tsk_...). Env: CORPBOOK_API_KEY')
    .option('--base-url <url>', `API base URL (env: CORPBOOK_BASE_URL; default ${DEFAULT_BASE_URL})`)
    .option('--config <path>', 'Path to a config file (env: CORPBOOK_CONFIG)')
    .option('--json', 'Output raw JSON instead of human-readable tables')
    .option('--idempotency-key <key>', 'Idempotency-Key applied to write requests')
    .showHelpAfterError();

  // Level 0: company-independent commands.
  registerConfig(program);
  registerWhoami(program);
  registerReference(program);
  registerStatus(program);
  registerFeedback(program);
  registerCompanies(program);

  // The domains, in the web app's sidebar order. Each names its groups, which
  // `@corpbook/contracts/disclosure-tree` places by domain or section.
  const overview = domain(program, 'overview', 'The company, its statutes, and its setup state');
  registerOverviewCompany(overview);
  registerStatutes(overview);
  registerSetup(overview);

  const people = domain(program, 'people', 'Directors, officers, shareholders or members, and the individuals behind them');
  registerDirectors(people);
  registerOfficers(people);
  registerShareholders(people);
  registerMembers(people);
  const individuals = registerIndividuals(people);
  registerAddresses(individuals);

  const shares = registerShares(program);
  registerShareClasses(shares);

  const governance = domain(program, 'governance', 'Meetings, resolutions, templates, and record approvals');
  registerMeetings(governance);
  registerResolutions(governance);
  registerGovernanceTemplates(governance);
  registerApprovals(governance);

  const documents = registerDocuments(program);
  registerTags(documents);
  registerDataRoom(program);
  registerBeneficialOwnership(program);

  const compliance = registerCompliance(program);
  registerReminders(compliance);

  const settings = domain(program, 'settings', 'Pending changes and who holds access to the company');
  registerPendingChanges(settings);
  registerAccess(settings);

  // Every group enumerates when invoked with no subcommand. Register this last,
  // so the enumeration sees every command.
  registerEnumeration(program);

  return program;
}

export async function main(): Promise<void> {
  const program = buildProgram();
  try {
    await program.parseAsync(process.argv);
  } catch (error) {
    if (error instanceof CommanderError) {
      process.exitCode = exitCodeForCommanderError(error);
      return;
    }
    throw error;
  }
}

/**
 * Only auto-run when invoked as the CLI entry point — NOT when imported by
 * tests or other modules (which would otherwise parse the importer's argv).
 */
function isEntryPoint(): boolean {
	// In a Bun-compiled binary argv[1] is the first CLI argument rather than an
	// entry-module path. The source-runtime path below remains necessary for
	// `bun src/index.ts` and imports in tests.
	const isBunRuntime = (process as NodeJS.Process & { isBun?: boolean }).isBun === true;
	const bunMain = (globalThis as typeof globalThis & { Bun?: { main?: string } }).Bun?.main;
	if (isBunRuntime && bunMain?.startsWith('/$bunfs/')) return true;

	const entry = argv[1];
  if (!entry) return false;
  try {
    // The TypeScript source runs as ESM in development, while the release
    // bundle is CommonJS so Commander can retain its Node dynamic-require
    // compatibility. Support both module path conventions.
    const modulePath = typeof __filename === 'string'
      ? __filename
      : fileURLToPath(import.meta.url);
    return realpathSync(entry) === realpathSync(modulePath);
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`error: ${message}\n`);
    process.exitCode = 1;
  });
}
