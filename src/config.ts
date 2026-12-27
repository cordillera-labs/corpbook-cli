/**
 * Configuration resolution for the Corpbook CLI.
 *
 * Precedence (highest wins):
 *   1. Explicit CLI flags  (--api-key, --base-url)
 *   2. Environment variables (CORPBOOK_API_KEY, CORPBOOK_BASE_URL)
 *   3. Config file          (~/.config/corpbook/config.json or $CORPBOOK_CONFIG)
 *   4. Built-in defaults     (base URL https://corpbook.ca)
 *
 * The API key is a secret (tsk_...) and is NEVER printed, logged, or echoed.
 */

import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { ConfigError } from './errors.js';

export const DEFAULT_BASE_URL = 'https://corpbook.ca';
export const API_KEY_PREFIX = 'tsk_';

export interface ResolvedConfig {
  /** Secret API key (tsk_...). Never log this. */
  api_key: string;
  /** Where the resolved secret came from, for a credential-replacement remedy. */
  api_key_source: ApiKeySource;
  /** Base URL with no trailing slash. The CLI appends `/api/...`. */
  base_url: string;
}

export type ApiKeySource = 'flag' | 'env' | 'file';

export interface ConfigInputs {
  api_key?: string;
  base_url?: string;
  config_path?: string;
}

const configFileSchema = z
  .object({
    api_key: z.string().optional(),
    base_url: z.string().optional(),
  })
  .strict()
  .partial();

export type ConfigFile = z.infer<typeof configFileSchema>;

function defaultConfigPath(): string {
  const explicit = process.env.CORPBOOK_CONFIG;
  if (explicit) return explicit;
  const xdg = process.env.XDG_CONFIG_HOME;
  const base = xdg && xdg.length > 0 ? xdg : join(homedir(), '.config');
  return join(base, 'corpbook', 'config.json');
}

export function loadConfigFile(config_path?: string): ConfigFile {
  const path = config_path ?? defaultConfigPath();
  if (!existsSync(path)) return {};
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    throw new ConfigError(`Cannot read config file at ${path}: ${(error as Error).message}`);
  }
  if (raw.trim().length === 0) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ConfigError(`Config file at ${path} is not valid JSON.`);
  }
  const result = configFileSchema.safeParse(parsed);
  if (!result.success) {
    throw new ConfigError(`Config file at ${path} has unexpected keys or types.`);
  }
  return result.data;
}

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new ConfigError(`Invalid base URL: ${value}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ConfigError(`Base URL must be http(s): ${value}`);
  }
  return trimmed;
}

/**
 * Resolve the effective configuration. Does NOT require an API key — call
 * `requireApiKey` for commands that hit the network so that `--help` and
 * `--version` work without credentials.
 */
export function resolveConfig(inputs: ConfigInputs): {
  base_url: string;
  api_key: string | null;
  api_key_source: ApiKeySource | null;
} {
  const file = loadConfigFile(inputs.config_path);

  const api_key = inputs.api_key ?? process.env.CORPBOOK_API_KEY ?? file.api_key ?? null;
  const api_key_source: ApiKeySource | null = inputs.api_key !== undefined
    ? 'flag'
    : process.env.CORPBOOK_API_KEY !== undefined
      ? 'env'
      : file.api_key !== undefined
        ? 'file'
        : null;

  const base_url_raw =
    inputs.base_url ?? process.env.CORPBOOK_BASE_URL ?? file.base_url ?? DEFAULT_BASE_URL;

  return { base_url: normalizeBaseUrl(base_url_raw), api_key, api_key_source };
}

/** Resolve config and assert an API key is present and well-formed. */
export function requireConfig(inputs: ConfigInputs): ResolvedConfig {
  const { base_url, api_key, api_key_source } = resolveConfig(inputs);
  if (!api_key) {
    throw new ConfigError(
      'No API key found. Set CORPBOOK_API_KEY, pass --api-key, or run `corpbook config set api-key <tsk_...>`.',
    );
  }
  if (!api_key.startsWith(API_KEY_PREFIX)) {
    throw new ConfigError(`API key must start with "${API_KEY_PREFIX}".`);
  }
  if (!api_key_source) {
    throw new ConfigError('No source found for API key.');
  }
  return { base_url, api_key, api_key_source };
}

export { defaultConfigPath };
