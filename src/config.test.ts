import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig, requireConfig, DEFAULT_BASE_URL } from './config.js';
import { ConfigError } from './errors.js';

describe('config resolution', () => {
  let dir: string;
  let configPath: string;
  const savedKey = process.env.CORPBOOK_API_KEY;
  const savedUrl = process.env.CORPBOOK_BASE_URL;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'corpbook-test-'));
    configPath = join(dir, 'config.json');
    delete process.env.CORPBOOK_API_KEY;
    delete process.env.CORPBOOK_BASE_URL;
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    if (savedKey === undefined) delete process.env.CORPBOOK_API_KEY;
    else process.env.CORPBOOK_API_KEY = savedKey;
    if (savedUrl === undefined) delete process.env.CORPBOOK_BASE_URL;
    else process.env.CORPBOOK_BASE_URL = savedUrl;
  });

  it('defaults the base URL when nothing is set', () => {
    const resolved = resolveConfig({ config_path: configPath });
    expect(resolved.base_url).toBe(DEFAULT_BASE_URL);
    expect(resolved.api_key).toBeNull();
    expect(resolved.api_key_source).toBeNull();
  });

  it('prefers a flag over env over file', () => {
    writeFileSync(configPath, JSON.stringify({ api_key: 'tsk_file', base_url: 'https://file.example' }));
    process.env.CORPBOOK_API_KEY = 'tsk_env';
    const resolved = resolveConfig({ api_key: 'tsk_flag', config_path: configPath });
    expect(resolved.api_key).toBe('tsk_flag');
    expect(resolved.api_key_source).toBe('flag');
  });

  it('falls back to env then file', () => {
    writeFileSync(configPath, JSON.stringify({ api_key: 'tsk_file' }));
    process.env.CORPBOOK_API_KEY = 'tsk_env';
    const fromEnv = resolveConfig({ config_path: configPath });
    expect(fromEnv.api_key).toBe('tsk_env');
    expect(fromEnv.api_key_source).toBe('env');
    delete process.env.CORPBOOK_API_KEY;
    const fromFile = resolveConfig({ config_path: configPath });
    expect(fromFile.api_key).toBe('tsk_file');
    expect(fromFile.api_key_source).toBe('file');
  });

  it('strips a trailing slash from the base URL', () => {
    const resolved = resolveConfig({ base_url: 'https://corpbook.ca/', config_path: configPath });
    expect(resolved.base_url).toBe('https://corpbook.ca');
  });

  it('rejects a non-http base URL', () => {
    expect(() => resolveConfig({ base_url: 'ftp://x', config_path: configPath })).toThrow(ConfigError);
  });

  it('requireConfig throws when the key is missing', () => {
    expect(() => requireConfig({ config_path: configPath })).toThrow(ConfigError);
  });

  it('requireConfig rejects a key without the tsk_ prefix', () => {
    expect(() => requireConfig({ api_key: 'nope', config_path: configPath })).toThrow(/tsk_/);
  });

  it('requireConfig accepts a valid key', () => {
    const resolved = requireConfig({ api_key: 'tsk_valid', config_path: configPath });
    expect(resolved.api_key).toBe('tsk_valid');
  });
});
