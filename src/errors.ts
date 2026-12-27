/**
 * Error types and process exit codes for the Corpbook CLI.
 *
 * Exit-code contract (stable; agents may branch on these):
 *   0  success
 *   1  generic/unexpected failure
 *   2  usage / bad arguments (commander also uses this)
 *   3  configuration error (missing API key, bad base URL)
 *   4  authentication failure (401)
 *   5  authorization failure (403 — insufficient role/scope)
 *   6  not found (404)
 *   7  validation error (400 / 422)
 *   8  conflict (409)
 *   9  rate limited (429)
 *  10  server error (5xx)
 *  11  not implemented (a command that holds its name and does not do its job yet)
 *  12  response shape (the server answered 2xx, and this CLI cannot read the answer)
 *  13  pending approval (the server captured a write for approval and applied nothing)
 *
 * A non-2xx answer keeps the exit code of its HTTP status, whatever its body.
 */

import type { CommanderError } from 'commander';
import type { ApiKeySource } from './config.js';

export const EXIT = {
  SUCCESS: 0,
  GENERIC: 1,
  USAGE: 2,
  CONFIG: 3,
  UNAUTHORIZED: 4,
  FORBIDDEN: 5,
  NOT_FOUND: 6,
  VALIDATION: 7,
  CONFLICT: 8,
  RATE_LIMITED: 9,
  SERVER: 10,
  NOT_IMPLEMENTED: 11,
  RESPONSE_SHAPE: 12,
  PENDING_APPROVAL: 13,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** A CLI-level failure with a deterministic exit code. */
export class CliError extends Error {
  public readonly exit_code: ExitCode;
  /** Machine-readable code (API envelope `error.code`, or a CLI code). */
  public readonly code: string;

  constructor(message: string, exit_code: ExitCode = EXIT.GENERIC, code = 'CLI_ERROR') {
    super(message);
    this.name = 'CliError';
    this.exit_code = exit_code;
    this.code = code;
  }
}

/** Raised when the configuration (API key / base URL) is missing or invalid. */
export class ConfigError extends CliError {
  constructor(message: string) {
    super(message, EXIT.CONFIG, 'CONFIG_ERROR');
    this.name = 'ConfigError';
  }
}

/** Raised when the Corpbook API returns an error envelope. */
export class ApiError extends CliError {
  public readonly status: number;
  /** The error envelope's `details`, such as `{ blockers: [...] }`, when the server sent them. */
  public readonly details: Record<string, unknown> | undefined;
  public readonly api_key_source: ApiKeySource | undefined;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>, apiKeySource?: ApiKeySource) {
    super(message, statusToExitCode(status), code || 'API_ERROR');
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.api_key_source = apiKeySource;
  }
}

/** Raised when the server answered 2xx and this CLI cannot read the answer. */
export class ResponseShapeError extends CliError {
  constructor(message: string) {
    super(message, EXIT.RESPONSE_SHAPE, 'RESPONSE_SHAPE');
    this.name = 'ResponseShapeError';
  }
}

/** Raised when the server captured a write as a proposal for approval and applied nothing. */
export class PendingApprovalError extends CliError {
  public readonly pending_change_id: string;
  /** The captured answer as the server sent it, so `--json` prints `{ data, meta }`. */
  public readonly data: unknown;
  public readonly meta: Record<string, unknown>;

  constructor(pendingChangeId: string, data: unknown, meta: Record<string, unknown>) {
    super(
      `The server captured this write for approval and applied nothing. Pending change id: ${pendingChangeId}. ` +
        'The record does not exist until a reviewer approves the change.',
      EXIT.PENDING_APPROVAL,
      'PENDING_APPROVAL',
    );
    this.name = 'PendingApprovalError';
    this.pending_change_id = pendingChangeId;
    this.data = data;
    this.meta = meta;
  }
}

/** The commander codes that report a display the user asked for, which is a success. */
const COMMANDER_DISPLAY_CODES: ReadonlySet<string> = new Set(['commander.helpDisplayed', 'commander.version']);

/**
 * The exit code for a `CommanderError`. Commander writes its own output first (the
 * usage message, the help or the version), so the caller writes nothing more.
 * The help and version displays exit 0, and every other code is a usage error.
 */
export function exitCodeForCommanderError(error: CommanderError): ExitCode {
  if (COMMANDER_DISPLAY_CODES.has(error.code)) return EXIT.SUCCESS;
  if (error.code === 'commander.help' && error.exitCode === 0) return EXIT.SUCCESS;
  return EXIT.USAGE;
}

export function statusToExitCode(status: number): ExitCode {
  switch (status) {
    case 401:
      return EXIT.UNAUTHORIZED;
    case 403:
      return EXIT.FORBIDDEN;
    case 404:
      return EXIT.NOT_FOUND;
    case 400:
    case 422:
      return EXIT.VALIDATION;
    case 409:
      return EXIT.CONFLICT;
    case 429:
      return EXIT.RATE_LIMITED;
    default:
      if (status >= 500) return EXIT.SERVER;
      return EXIT.GENERIC;
  }
}
