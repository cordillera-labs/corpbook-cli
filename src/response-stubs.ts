/**
 * The answers a stubbed `fetch` gives in the CLI's own tests: for each route a command calls,
 * the response sample of its contract in `@corpbook/contracts/testing/samples`. The app's
 * conformance suites hold each sample to the real handler, so a CLI test reads the payloads the
 * server sends and not a hand-written shape that nothing checks.
 *
 * Only tests import this module.
 */
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { BODYLESS_WRITES, FILE_BYTES_CONTENT_TYPE, WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';
import { READ_RESPONSE_SAMPLES, WRITE_RESPONSE_SAMPLES } from '@corpbook/contracts/testing/samples';

interface RouteSample {
  readonly name: string;
  readonly method: string;
  readonly pattern: RegExp;
  readonly data: unknown;
  /** Set for the one route that two contracts share by method and path: an upload sends file bytes, a create sends JSON. */
  readonly sendsFileBytes: boolean;
}

/** A pattern that matches the path of a route id, where each `[name]` segment matches one path segment. */
function patternOf(routeId: string): RegExp {
  const source = routeId
    .split(/\[\w+\]/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]+');
  return new RegExp(`^${source}$`);
}

const ROUTE_SAMPLES: readonly RouteSample[] = [
  ...Object.entries(READ_CONTRACTS)
    .filter(([, contract]) => contract.response !== 'binary')
    .map(([name, contract]) => ({
      name,
      method: contract.method,
      pattern: patternOf(contract.path),
      data: READ_RESPONSE_SAMPLES[name as keyof typeof READ_RESPONSE_SAMPLES],
      sendsFileBytes: false,
    })),
  ...Object.entries(WRITE_CONTRACTS).map(([name, contract]) => ({
    name,
    method: contract.method,
    pattern: patternOf(contract.path),
    data: WRITE_RESPONSE_SAMPLES[name as keyof typeof WRITE_RESPONSE_SAMPLES],
    sendsFileBytes: false,
  })),
  ...Object.entries(BODYLESS_WRITES).map(([name, contract]) => ({
    name,
    method: contract.method,
    pattern: patternOf(contract.path),
    data: WRITE_RESPONSE_SAMPLES[name as keyof typeof WRITE_RESPONSE_SAMPLES],
    sendsFileBytes: contract.sends === 'file-bytes',
  })),
];

/** The route sample a request reaches: its method and path, and for an upload the content type the server's route requires. */
export function routeSampleFor(method: string, url: string, contentType?: string): RouteSample {
  const pathname = new URL(url).pathname;
  const upperMethod = method.toUpperCase();
  const matches = ROUTE_SAMPLES.filter((sample) => sample.method === upperMethod && sample.pattern.test(pathname));
  const sendsFileBytes = contentType?.startsWith(FILE_BYTES_CONTENT_TYPE) === true;
  const sample = matches.find((candidate) => candidate.sendsFileBytes === sendsFileBytes) ?? matches[0];
  if (sample === undefined) throw new Error(`No contract holds a response sample for ${upperMethod} ${pathname}.`);
  return sample;
}

/** The sample of a contract, by its name in the read, write or bodyless registry. */
export function sampleOf(name: string): unknown {
  const sample = ROUTE_SAMPLES.find((candidate) => candidate.name === name);
  if (sample === undefined) throw new Error(`No contract named ${name} holds a response sample.`);
  return sample.data;
}

/** A success envelope around a payload. */
export function envelopeOf(data: unknown, meta: Record<string, unknown> = {}): { data: unknown; error: null; meta: Record<string, unknown> } {
  return { data, error: null, meta };
}

export function jsonResponseOf(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** The `Content-Type` of a request init, for the upload test of `routeSampleFor`. */
export function contentTypeOf(init: RequestInit | undefined): string | undefined {
  const headers = init?.headers;
  if (headers === undefined || headers instanceof Headers || Array.isArray(headers)) return undefined;
  const value = headers['Content-Type'];
  return typeof value === 'string' ? value : undefined;
}

/**
 * A `fetch` stub that answers every request with the sample of the route it reaches, in a success
 * envelope. A request outside the contracts throws, so a test never reads a stub that no contract holds.
 */
export function sampleFetch(): (url: unknown, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    const method = init?.method ?? 'GET';
    const sample = routeSampleFor(method, String(url), contentTypeOf(init));
    return jsonResponseOf(envelopeOf(sample.data, method === 'POST' ? { created: true } : {}), method === 'POST' ? 201 : 200);
  };
}
