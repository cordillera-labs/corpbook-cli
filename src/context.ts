/**
 * Per-invocation runtime context: resolves config, builds the HTTP client and
 * the output renderer from commander's merged global options, and wraps command
 * actions with uniform error handling and exit codes.
 */

import { CommanderError, type Command } from 'commander';
import { requireConfig } from './config.js';
import { CorpbookClient } from './client.js';
import { emit, makeContext, renderJson, renderKeyValue, type OutputMode, type RenderContext } from './output.js';
import { ApiError, CliError, EXIT, PendingApprovalError, exitCodeForCommanderError } from './errors.js';

export interface GlobalOptions {
  apiKey?: string;
  baseUrl?: string;
  config?: string;
  json?: boolean;
  idempotencyKey?: string;
}

export interface RuntimeContext {
  client: CorpbookClient;
  output: RenderContext;
  mode: OutputMode;
}

export function buildRuntime(command: Command): RuntimeContext {
  const options = command.optsWithGlobals() as GlobalOptions;
  const config = requireConfig({
    api_key: options.apiKey,
    base_url: options.baseUrl,
    config_path: options.config,
  });
  const client = new CorpbookClient({
    config,
    defaultIdempotencyKey: options.idempotencyKey,
  });
  const mode = modeOf(command);
  return { client, output: makeContext(mode), mode };
}

/** The output mode a command was given: `--json` on the program or on any group. */
function modeOf(command: Command): OutputMode {
  return command.optsWithGlobals<GlobalOptions>().json ? 'json' : 'human';
}

/**
 * Wrap an async command action so that:
 *  - CliError/ApiError print a clean message to stderr and set the exit code,
 *  - unexpected errors print a generic message,
 *  - the API key is never included in any error output.
 */
export function action(
  handler: (runtime: RuntimeContext, command: Command) => Promise<void>,
): (...args: unknown[]) => Promise<void> {
  return async (...args: unknown[]) => {
    // commander passes the Command instance last.
    const command = args[args.length - 1] as Command;
    let runtime: RuntimeContext;
    try {
      runtime = buildRuntime(command);
    } catch (error) {
      fail(error, modeOf(command));
      return;
    }
    try {
      await handler(runtime, command);
    } catch (error) {
      // A captured proposal prints the answer as the server sent it, so an agent reads `pending_change_id`.
      if (error instanceof PendingApprovalError && runtime.mode === 'json') {
        emit(runtime.output, { data: error.data, meta: error.meta });
        fail(error);
        return;
      }
      fail(error, runtime.mode);
    }
  };
}

/**
 * Wrap a command action that sends no request and reads no config: enumeration
 * and the `status` stub. It prints a `CliError` the way `action()` does and
 * resolves no credential, so it works with none configured.
 */
export function localAction(handler: (command: Command) => void): (...args: unknown[]) => void {
  return (...args: unknown[]) => {
    const command = args[args.length - 1] as Command;
    try {
      handler(command);
    } catch (error) {
      fail(error, modeOf(command));
    }
  };
}

/** The flags and help of the company option every company-scoped group declares. */
export const COMPANY_OPTION_FLAGS = '-c, --company <companyId>';

/**
 * Declare the company option on a group. The option is optional on the group,
 * because a group invoked bare enumerates and needs no company; a leaf that
 * sends a company-scoped request reads it through `requireCompany`.
 */
export function addCompanyOption(group: Command): Command {
  return group.option(COMPANY_OPTION_FLAGS, 'Company ID');
}

/**
 * The company a leaf command was given, from the option on its own group or an
 * ancestor. A missing option is a usage error with commander's own wording,
 * raised before any request.
 */
export function requireCompany(command: Command): string {
  const { company } = command.optsWithGlobals<{ company?: string }>();
  if (company === undefined) {
    throw new CliError(`required option '${COMPANY_OPTION_FLAGS}' not specified`, EXIT.USAGE, 'USAGE');
  }
  return company;
}

/** The failure as `--json` prints it. A fault that is no `CliError` carries the code `UNEXPECTED`. */
function errorObjectOf(error: unknown): { code: string; message: string; details?: Record<string, unknown> } {
  if (!(error instanceof CliError)) {
    return { code: 'UNEXPECTED', message: error instanceof Error ? error.message : String(error) };
  }
  const details = error instanceof ApiError ? error.details : undefined;
  return { code: error.code, message: error.message, ...(details === undefined ? {} : { details }) };
}

/**
 * Print a failure and set the exit code. The line for a person goes to stderr. Under `--json`
 * the same failure also goes to stdout as `{ error: { code, message, details? } }`, so an agent
 * that parses stdout reads the fault and not an empty answer. A `CommanderError` writes nothing:
 * commander has written its own output (the usage message, the help or the version) before it threw.
 */
export function fail(error: unknown, mode: OutputMode = 'human'): void {
  if (error instanceof CommanderError) {
    process.exitCode = exitCodeForCommanderError(error);
    return;
  }
  if (mode === 'json') makeContext('json').write(renderJson({ error: errorObjectOf(error) }));
  if (error instanceof CliError) {
    process.stderr.write(`error [${error.code}]: ${error.message}\n`);
    if (error instanceof ApiError && error.details !== undefined) {
      const indented = renderKeyValue(error.details)
        .split('\n')
        .map((line) => `  ${line}`);
      process.stderr.write(`${indented.join('\n')}\n`);
    }
    if (error instanceof ApiError && error.api_key_source !== undefined && ['API_KEY_EXPIRED', 'API_KEY_DISABLED', 'INVALID_API_KEY'].includes(error.code)) {
      const remedy = error.api_key_source === 'flag'
        ? 'The key came from the --api-key flag. Pass the new key there.'
        : error.api_key_source === 'env'
          ? 'The key came from the CORPBOOK_API_KEY environment variable. Set it to the new key.'
          : 'The key came from the config file. Run `corpbook config set api-key <tsk_...>` with the new key.';
      process.stderr.write(`${remedy}\n`);
    }
    process.exitCode = error.exit_code;
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`error: ${message}\n`);
  process.exitCode = EXIT.GENERIC;
}
