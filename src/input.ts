/**
 * Input parsing & validation helpers for command options.
 *
 * Centralizes the small conversions commander options need (booleans, ints,
 * comma lists, key=value metadata, JSON blobs) plus a Zod-backed body builder
 * so request payloads are validated before they leave the machine.
 */

import { z } from 'zod';
import { CliError, EXIT } from './errors.js';

/** Collect repeated `--opt value` into an array (commander reducer). */
export function collect(value: string, previous: string[] = []): string[] {
  return previous.concat([value]);
}

/** Parse a comma-separated list, trimming and dropping empties. */
export function parseList(value: string | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const items = value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  return items;
}

/** Parse a string into a boolean (true/false/yes/no/1/0). */
export function parseBoolean(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  const normalized = value.trim().toLowerCase();
  if (['true', 'yes', '1', 'y'].includes(normalized)) return true;
  if (['false', 'no', '0', 'n'].includes(normalized)) return false;
  throw new CliError(`Expected a boolean (true/false), got "${value}".`, EXIT.USAGE, 'BAD_ARG');
}

/** Parse an integer option, erroring on non-numeric input. */
export function parseInteger(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new CliError(`Expected an integer, got "${value}".`, EXIT.USAGE, 'BAD_ARG');
  }
  return parsed;
}

/** Parse a numeric option (allows decimals). */
export function parseNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new CliError(`Expected a number, got "${value}".`, EXIT.USAGE, 'BAD_ARG');
  }
  return parsed;
}

/** Parse a `--meta key=value` collected list into an object. */
export function parseKeyValues(pairs: string[] | undefined): Record<string, string> | undefined {
  if (!pairs || pairs.length === 0) return undefined;
  const record: Record<string, string> = {};
  for (const pair of pairs) {
    const index = pair.indexOf('=');
    if (index === -1) {
      throw new CliError(`Expected key=value, got "${pair}".`, EXIT.USAGE, 'BAD_ARG');
    }
    record[pair.slice(0, index)] = pair.slice(index + 1);
  }
  return record;
}

/** Parse an inline JSON option (e.g. `--metadata '{"a":1}'`). */
export function parseJson(value: string | undefined): unknown {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    throw new CliError(`Expected valid JSON, got: ${value}`, EXIT.USAGE, 'BAD_ARG');
  }
}

/** An enum with more values than this reports a count and a few examples, not every value. */
const MAX_LISTED_VALUES = 12;
const EXAMPLE_VALUE_COUNT = 5;

/** The message of one issue. A long enum (the 248 country codes) would otherwise fill the terminal. */
function describeIssue(issue: z.core.$ZodIssue): string {
  if (issue.code === 'invalid_value' && issue.values.length > MAX_LISTED_VALUES) {
    const examples = issue.values
      .slice(0, EXAMPLE_VALUE_COUNT)
      .map((value) => JSON.stringify(value))
      .join(', ');
    return `Invalid option: expected one of ${issue.values.length} values, e.g. ${examples}`;
  }
  return issue.message;
}

/**
 * Build a request body, then validate it against a Zod schema. A record drops
 * its `undefined` values first; an array (a route that takes a list) is
 * validated as given. Throws a VALIDATION CliError on failure so bad input
 * never reaches the network.
 */
export function buildBody<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  raw: Record<string, unknown> | readonly unknown[],
): z.infer<TSchema> {
  const cleaned: unknown = Array.isArray(raw)
    ? raw
    : Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== undefined));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${describeIssue(issue)}`)
      .join('; ');
    throw new CliError(`Invalid input — ${issues}`, EXIT.VALIDATION, 'VALIDATION_ERROR');
  }
  return result.data;
}

/** The message a patch command gives when it was run with no field to change. */
export const NO_FIELD_TO_UPDATE_MESSAGE = 'Provide at least one field to update.';

/**
 * `buildBody` for a patch: a command run with no option set asks for one field
 * before it validates. The check is the CLI's own and sits ahead of the schema,
 * so the schema stays the contract body and a contract that also denies an
 * empty patch does not report the same fault twice.
 */
export function buildPatchBody<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  raw: Record<string, unknown>,
): z.infer<TSchema> {
  if (Object.values(raw).every((value) => value === undefined)) {
    throw new CliError(`Invalid input — (root): ${NO_FIELD_TO_UPDATE_MESSAGE}`, EXIT.VALIDATION, 'VALIDATION_ERROR');
  }
  return buildBody(schema, raw);
}

/**
 * Validate one positional argument against a schema before it fills a path
 * segment. Throws a VALIDATION CliError on failure, as `buildBody` does.
 */
export function parseArgument<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  value: string | undefined,
  label: string,
): z.infer<TSchema> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => issue.message).join('; ');
    throw new CliError(`Invalid ${label} — ${issues}`, EXIT.VALIDATION, 'VALIDATION_ERROR');
  }
  return result.data;
}
