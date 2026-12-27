/**
 * HTTP client for the Corpbook REST API.
 *
 * - Sends `Authorization: Bearer tsk_...` on every request.
 * - Takes the method and the path from a contract of `@corpbook/contracts`, so a
 *   call site cannot pair a path with another route's schema.
 * - Parses a 2xx answer through the contract's `response` and returns the
 *   original `data`, never the parse output.
 * - Surfaces a non-2xx answer as `ApiError` with the exit code of its HTTP status,
 *   whatever its body; a 2xx answer the CLI cannot read is a `ResponseShapeError`;
 *   a write the server captured for approval is a `PendingApprovalError`.
 * - Applies `Idempotency-Key` to unsafe methods (POST/PUT/PATCH/DELETE).
 *
 * The `fetch` implementation is injectable so tests never touch the network.
 */

import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { successEnvelopeSchema } from '@corpbook/contracts/envelope';
import type { RouteQuery } from '@corpbook/contracts/read-routes';
import { capturedProposal, fileBytesHeaders } from '@corpbook/contracts/write-routes';
import { ApiError, CliError, EXIT, PendingApprovalError, ResponseShapeError } from './errors.js';
import type { ResolvedConfig } from './config.js';
import { CLI_VERSION } from './version.js';

export type FetchLike = typeof fetch;

/** Names the CLI version, so the server can see which versions still call. */
const USER_AGENT = `corpbook-cli/${CLI_VERSION}`;

export interface ClientOptions {
  config: ResolvedConfig;
  fetchImpl?: FetchLike;
  /** Default idempotency key applied to writes when none is supplied per-call. */
  defaultIdempotencyKey?: string;
}

/** The contract of a route that answers an envelope. */
export interface EnvelopeContract {
  readonly method: string;
  /** The SvelteKit route id, e.g. `/api/companies/[id]/directors`. */
  readonly path: string;
  readonly response: z.ZodType;
  readonly query?: RouteQuery;
  readonly capturable?: true;
}

/** The contract of a route that answers file bytes. */
export interface BinaryContract {
  readonly method: 'GET';
  readonly path: string;
  readonly response: 'binary';
  readonly query?: RouteQuery;
}

/** The values of the `[name]` segments of a route id. */
export type PathParams = Readonly<Record<string, string | undefined>>;

export interface CallOptions {
  /** Query parameters; undefined/null values are dropped, and a list value is sent as a repeated parameter. */
  query?: Record<string, string | number | boolean | readonly string[] | undefined | null>;
  /** JSON body (object) — serialized and sent with application/json. */
  body?: unknown;
  /** The file of a `file-bytes` route: its bytes are the body, and its name travels in the headers. */
  file?: { readonly name: string; readonly bytes: Uint8Array };
  /** Per-request idempotency key (overrides client default). */
  idempotencyKey?: string;
}

export interface ApiResult<TData = unknown> {
  data: TData;
  meta: Record<string, unknown> | null;
  status: number;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The operator's escape hatch for a CLI older than a deployed API: skips the response parse and nothing else. */
const SKIP_VALIDATION_VARIABLE = 'CORPBOOK_SKIP_RESPONSE_VALIDATION';

/** A path value holds ASCII unreserved characters only, and is never a dot segment. */
const PATH_VALUE_PATTERN = /^[A-Za-z0-9._~-]+$/;
const DOT_SEGMENT_PATTERN = /^\.+$/;

/** The statuses of a gateway or an overloaded server, which a later request can outlive. */
const TRANSIENT_STATUSES = new Set([502, 503, 504]);

/** The most issue lines a response-shape message prints, so a wholly wrong payload stays readable. */
const MAX_ISSUE_LINES = 12;

type QueryValue = string | number | boolean | readonly string[] | undefined | null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** One line for each Zod issue: its path, then Zod's message, which names the expected and the received type. */
function describeIssues(issues: readonly z.core.$ZodIssue[]): string[] {
  const lines: string[] = [];
  const visit = (issue: z.core.$ZodIssue, indent: string): void => {
    const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    lines.push(`${indent}${path}: ${issue.message}`);
    if (issue.code === 'invalid_union') {
      issue.errors.forEach((branch, index) => {
        lines.push(`${indent}  branch ${index + 1}:`);
        for (const nested of branch) visit(nested, `${indent}    `);
      });
    }
  };
  for (const issue of issues) visit(issue, '  ');
  if (lines.length <= MAX_ISSUE_LINES) return lines;
  return [...lines.slice(0, MAX_ISSUE_LINES), `  ... and ${lines.length - MAX_ISSUE_LINES} more`];
}

/** The code, message and details of an error body, read from an error envelope or from a bare `{ code, message }`. */
function readErrorBody(body: unknown): { code?: string; message?: string; details?: Record<string, unknown> } {
  if (!isRecord(body)) return {};
  const envelopeError = body.error;
  if (isRecord(envelopeError)) {
    return {
      code: typeof envelopeError.code === 'string' ? envelopeError.code : undefined,
      message: typeof envelopeError.message === 'string' ? envelopeError.message : undefined,
      details: isRecord(envelopeError.details) ? envelopeError.details : undefined,
    };
  }
  if (typeof body.code === 'string' && typeof body.message === 'string') {
    return { code: body.code, message: body.message };
  }
  return {};
}

export class CorpbookClient {
  private readonly config: ResolvedConfig;
  private readonly fetchImpl: FetchLike;
  private readonly defaultIdempotencyKey?: string;
  private skipWarningPrinted = false;

  constructor(options: ClientOptions) {
    this.config = options.config;
    const resolvedFetch = options.fetchImpl ?? globalThis.fetch;
    if (typeof resolvedFetch !== 'function') {
      throw new CliError('No fetch implementation available (Node >= 20 required).', EXIT.CONFIG);
    }
    this.fetchImpl = resolvedFetch;
    this.defaultIdempotencyKey = options.defaultIdempotencyKey;
  }

  /**
   * Call a route that answers an envelope. A 2xx answer is parsed through the contract and
   * the original `data` comes back; see the module header for the faults.
   */
  async call<Contract extends EnvelopeContract>(
    contract: Contract,
    pathParams: PathParams,
    options: CallOptions = {},
  ): Promise<ApiResult<z.output<Contract['response']>>> {
    const sent = await this.send(contract, pathParams, options, 'application/json');
    const { response } = sent;
    if (!response.ok) throw await this.apiErrorFrom(response, contract.method);

    const raiseShapeFault = (reasons: readonly string[]): never => {
      throw this.responseShapeError(contract, response.status, reasons, sent.idempotencyKey);
    };

    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return raiseShapeFault(['  The answer is not JSON.']);
    }
    const envelope = successEnvelopeSchema.safeParse(body);
    if (!envelope.success || !isRecord(body) || !('data' in body)) {
      const reasons = envelope.success
        ? ['  The answer has no `data` member.']
        : ['  The answer is not a success envelope ({ data, error: null, meta }).', ...describeIssues(envelope.error.issues)];
      return raiseShapeFault(reasons);
    }
    const { data, meta } = envelope.data;

    if (response.status === 202) {
      if (contract.capturable !== true) {
        return raiseShapeFault(['  The route answered 202, which it does not answer for this write.']);
      }
      if (meta.captured === true) {
        const proposal = capturedProposal.safeParse(data);
        if (!proposal.success) {
          return raiseShapeFault(['  The answer is flagged as a captured proposal and is not one.', ...describeIssues(proposal.error.issues)]);
        }
        throw new PendingApprovalError(proposal.data.pending_change_id, data, meta);
      }
    }

    if (this.skipsResponseValidation()) {
      return { data: data as z.output<Contract['response']>, meta, status: response.status };
    }
    const parsed = contract.response.safeParse(data);
    if (!parsed.success) return raiseShapeFault(describeIssues(parsed.error.issues));
    // Design rule 9: the parse returns the input's own values on every declared key. The
    // original comes back, so `--json` prints every field the server sent.
    return { data: data as z.output<Contract['response']>, meta, status: response.status };
  }

  /** Download a route that answers file bytes. No envelope parse runs. */
  async download(contract: BinaryContract, pathParams: PathParams): Promise<ApiResult<Uint8Array>> {
    const { response } = await this.send(contract, pathParams, {}, '*/*');
    if (!response.ok) throw await this.apiErrorFrom(response, contract.method);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return { data: bytes, meta: null, status: response.status };
  }

  private skipsResponseValidation(): boolean {
    if (process.env[SKIP_VALIDATION_VARIABLE] !== '1') return false;
    if (!this.skipWarningPrinted) {
      this.skipWarningPrinted = true;
      process.stderr.write(
        `warning: ${SKIP_VALIDATION_VARIABLE}=1 skips the check of the server's answers. ` +
          'Use it only while this CLI is older than the API.\n',
      );
    }
    return true;
  }

  /** Fill the `[name]` segments of a route id. A missing or unsafe value is a fault before any request. */
  private fillPath(path: string, pathParams: PathParams): string {
    return path.replace(/\[(\w+)\]/g, (_segment, name: string) => {
      const value = pathParams[name];
      if (value === undefined || value === '') {
        throw new CliError(`No value for the [${name}] segment of ${path}.`, EXIT.USAGE, 'BAD_PATH_PARAM');
      }
      if (!PATH_VALUE_PATTERN.test(value) || DOT_SEGMENT_PATTERN.test(value)) {
        throw new CliError(
          `The value for the [${name}] segment of ${path} holds a character outside A-Z, a-z, 0-9, "-", ".", "_" and "~".`,
          EXIT.USAGE,
          'BAD_PATH_PARAM',
        );
      }
      return value;
    });
  }

  /** The query the contract admits, with the unset values dropped. A query the contract denies is a fault before any request. */
  private checkQuery(
    contract: { readonly method: string; readonly path: string; readonly query?: RouteQuery },
    query: CallOptions['query'],
  ): Record<string, Exclude<QueryValue, undefined | null>> {
    const present: Record<string, Exclude<QueryValue, undefined | null>> = {};
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null) present[key] = value;
    }
    if (contract.query === undefined) {
      if (Object.keys(present).length > 0) {
        throw new CliError(`${contract.method} ${contract.path} reads no query parameter.`, EXIT.VALIDATION, 'INVALID_QUERY');
      }
      return present;
    }
    const parsed = contract.query.safeParse(present);
    if (!parsed.success) {
      throw new CliError(
        `The query for ${contract.method} ${contract.path} is not valid:\n${describeIssues(parsed.error.issues).join('\n')}`,
        EXIT.VALIDATION,
        'INVALID_QUERY',
      );
    }
    return present;
  }

  private buildUrl(path: string, query: Record<string, Exclude<QueryValue, undefined | null>>): string {
    const url = new URL(`${this.config.base_url}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === 'object') {
        for (const item of value) url.searchParams.append(key, item);
      } else {
        url.searchParams.set(key, String(value));
      }
    }
    return url.toString();
  }

  private async send(
    contract: { readonly method: string; readonly path: string; readonly query?: RouteQuery },
    pathParams: PathParams,
    options: CallOptions,
    accept: string,
  ): Promise<{ response: Response; idempotencyKey: string | undefined }> {
    const path = this.fillPath(contract.path, pathParams);
    const query = this.checkQuery(contract, options.query);
    const url = this.buildUrl(path, query);
    const upperMethod = contract.method.toUpperCase();

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.config.api_key}`,
      Accept: accept,
      'User-Agent': USER_AGENT,
    };

    // An ArrayBuffer-backed copy: the DOM `BodyInit` type (which the app's type
    // check applies when its contract suites import this module) takes no
    // view over a SharedArrayBuffer.
    let body: string | Uint8Array<ArrayBuffer> | undefined;
    if (options.file !== undefined) {
      body = new Uint8Array(options.file.bytes);
      Object.assign(headers, fileBytesHeaders(options.file.name));
    } else if (options.body !== undefined) {
      body = JSON.stringify(options.body);
      headers['Content-Type'] = 'application/json';
    }

    let idempotencyKey: string | undefined;
    if (!SAFE_METHODS.has(upperMethod)) {
      idempotencyKey = options.idempotencyKey ?? this.defaultIdempotencyKey ?? randomUUID();
      headers['Idempotency-Key'] = idempotencyKey;
    }

    try {
      const response = await this.fetchImpl(url, { method: upperMethod, headers, body });
      return { response, idempotencyKey };
    } catch (error) {
      throw new CliError(
        `Network error contacting ${this.config.base_url}: ${(error as Error).message}`,
        EXIT.GENERIC,
        'NETWORK_ERROR',
      );
    }
  }

  /**
   * The error of a non-2xx answer. The exit code follows the HTTP status, whatever the body is.
   * The code and the message come from the body when it holds them.
   */
  private async apiErrorFrom(response: Response, method: string): Promise<ApiError> {
    const text = await response.text().catch(() => '');
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    const fields = readErrorBody(body);
    const code = fields.code ?? `HTTP_${response.status}`;
    let message = fields.message ?? (response.statusText || `Request failed with HTTP ${response.status}.`);
    if (TRANSIENT_STATUSES.has(response.status)) {
      message += ' This fault is transient.';
      if (!SAFE_METHODS.has(method.toUpperCase())) {
        message += ' The server may have applied the write; read the record before any retry.';
      }
    }
    return new ApiError(response.status, code, message, fields.details, this.config.api_key_source);
  }

  /** The fault of a 2xx answer the CLI cannot read. After a write it states what the server did and what a retry does. */
  private responseShapeError(
    contract: { readonly method: string; readonly path: string },
    status: number,
    reasons: readonly string[],
    idempotencyKey: string | undefined,
  ): ResponseShapeError {
    const method = contract.method.toUpperCase();
    const lines = [
      `The server answered ${method} ${contract.path} with HTTP ${status}, and this CLI (CLI ${CLI_VERSION}) cannot read the answer:`,
      ...reasons,
      'Upgrade the CLI: an older CLI cannot read an answer from a newer API.',
    ];
    if (!SAFE_METHODS.has(method)) {
      lines.push('The server applied the write.');
      if (method === 'POST' && idempotencyKey !== undefined) {
        lines.push(
          `The request carried the Idempotency-Key ${idempotencyKey}. A retry with --idempotency-key ${idempotencyKey} ` +
            'within 24 hours replays the stored response and applies nothing twice.',
        );
      } else {
        lines.push('A retry runs the write again. Read the record before any retry.');
      }
    }
    return new ResponseShapeError(lines.join('\n'));
  }
}
