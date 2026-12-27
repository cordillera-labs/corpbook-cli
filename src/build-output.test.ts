/**
 * The built CLI: the bundle a release ships, the npm package and the .deb.
 *
 * The CLI inlines `@corpbook/contracts`, `zod` and `commander` into
 * `dist/index.cjs`, so an installer fetches one file and nothing else. The
 * bundle breaks quietly when it leaves the contracts as an import that no
 * installer can resolve, or when it carries two copies of zod, so a contract's
 * verdict could differ from the one the engine gives elsewhere.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';
import packageJson from '../package.json';
// @ts-expect-error The build scripts are plain ES modules without type declarations.
import { bundleOptions } from '../scripts/bundle-options.mjs';

const CLI_DIRECTORY = fileURLToPath(new URL('..', import.meta.url));
const WORK_DIRECTORY = mkdtempSync(join(tmpdir(), 'corpbook-cli-build-'));

afterAll(() => {
  rmSync(WORK_DIRECTORY, { recursive: true, force: true });
});

function run(command: string, args: string[], options: { cwd?: string } = {}) {
  return spawnSync(command, args, { cwd: options.cwd ?? CLI_DIRECTORY, encoding: 'utf8' });
}

describe('the release bundle', () => {
  const outputFile = join(WORK_DIRECTORY, 'bundle', 'index.cjs');
  const bundleReady = build({ ...bundleOptions(outputFile), metafile: true, logLevel: 'silent' });

  it('runs: `node index.cjs --help` exits 0', async () => {
    await bundleReady;
    const result = run('node', [outputFile, '--help']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Corpbook CLI');
  }, 60_000);

  it('reports the version `package.json` states', async () => {
    await bundleReady;
    const result = run('node', [outputFile, '--version']);
    expect(result.stdout.trim()).toBe(packageJson.version);
  }, 60_000);

  it('inlines the contracts: the bundle requires no @corpbook/contracts at run time', async () => {
    const { metafile } = await bundleReady;
    const contractInputs = Object.keys(metafile.inputs).filter((input) => input.includes('packages/contracts/src/'));
    expect(contractInputs.length, 'precondition: the bundle holds contracts source, or the checks below are vacuous').toBeGreaterThan(0);
    const bundle = readFileSync(outputFile, 'utf8');
    expect(bundle).not.toMatch(/require\(\s*["']@corpbook\/contracts/);
    expect(bundle).not.toContain('@corpbook/contracts');
    const externalImports = Object.values(metafile.inputs)
      .flatMap((input) => input.imports)
      .filter((entry) => entry.external === true && entry.path.startsWith('@corpbook/'));
    expect(externalImports).toEqual([]);
  }, 60_000);

  it('holds exactly one copy of zod', async () => {
    const { metafile } = await bundleReady;
    const zodCopies = new Set(
      Object.keys(metafile.inputs).flatMap((input) => {
        const copy = input.match(/node_modules\/\.pnpm\/(zod@[^/]+)\//);
        return copy?.[1] ? [copy[1]] : [];
      }),
    );
    expect(zodCopies.size, 'precondition: zod is bundled').toBeGreaterThan(0);
    expect([...zodCopies], 'two copies means two engines, so two verdicts for one body').toHaveLength(1);
  }, 60_000);
});

describe('the npm package', () => {
  const packDirectory = join(WORK_DIRECTORY, 'pack');
  const packedRoot = join(WORK_DIRECTORY, 'package');
  let tarball = '';

  beforeAll(() => {
    mkdirSync(packDirectory, { recursive: true });
    const packed = run('pnpm', ['pack', '--pack-destination', packDirectory]);
    expect(packed.status, packed.stderr).toBe(0);
    const tarballs = readdirSync(packDirectory).filter((name) => name.endsWith('.tgz'));
    expect(tarballs, 'one tarball').toHaveLength(1);
    tarball = join(packDirectory, tarballs[0] ?? '');
    const unpacked = run('tar', ['-xzf', tarball, '-C', WORK_DIRECTORY]);
    expect(unpacked.status, unpacked.stderr).toBe(0);
  }, 120_000);

  it('holds the bundle, the notices and the project documents, and no source', () => {
    const files = readdirSync(packedRoot, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(packedRoot.length + 1).replace(/\.md$/, ''));
    expect(files.sort()).toEqual(['LICENSE', 'NOTICE', 'README', 'dist/THIRD_PARTY_NOTICES.txt', 'dist/index.cjs', 'package.json']);
  });

  it('asks an installer for no other package, and holds no workspace: or catalog: specifier', () => {
    expect(readFileSync(join(CLI_DIRECTORY, 'package.json'), 'utf8'), 'precondition: the source manifest holds a workspace: specifier').toContain('workspace:');
    const manifestText = readFileSync(join(packedRoot, 'package.json'), 'utf8');
    expect(manifestText).not.toContain('workspace:');
    expect(manifestText).not.toContain('catalog:');
    const manifest = JSON.parse(manifestText) as Record<string, unknown>;
    expect(manifest.dependencies).toBeUndefined();
    expect(manifest.optionalDependencies).toBeUndefined();
    expect(manifest.peerDependencies).toBeUndefined();
  });

  it('carries the licence text of every package in the bundle', () => {
    const notices = readFileSync(join(packedRoot, 'dist', 'THIRD_PARTY_NOTICES.txt'), 'utf8');
    for (const name of ['commander', 'zod']) expect(notices).toMatch(new RegExp(`^${name} \\d+\\.\\d+\\.\\d+ \\(MIT\\)$`, 'm'));
    expect(notices.match(/Permission is hereby granted/g)).toHaveLength(2);
  });

  it('installs with no network and puts a working `corpbook` on the path', () => {
    const prefix = join(WORK_DIRECTORY, 'installed');
    const installed = run('npm', ['install', '--global', '--offline', '--prefix', prefix, tarball]);
    expect(installed.status, installed.stderr).toBe(0);
    const version = run(join(prefix, 'bin', 'corpbook'), ['--version']);
    expect(version.stdout.trim(), version.stderr).toBe(packageJson.version);
  }, 60_000);

  // CI has dpkg-deb, so a missing one fails there. A Mac has none and skips.
  it.skipIf(!process.env.CI && spawnSync('dpkg-deb', ['--version']).error !== undefined)('builds a .deb of the same bundle, the same file each time', () => {
    const debFile = join(CLI_DIRECTORY, 'dist', `corpbook_${packageJson.version}_all.deb`);
    const digests = [1, 2].map(() => {
      const built = run('node', ['scripts/build-deb.mjs']);
      expect(built.status, built.stderr).toBe(0);
      return createHash('sha256').update(readFileSync(debFile)).digest('hex');
    });
    expect(digests[0]).toBe(digests[1]);

    const debRoot = join(WORK_DIRECTORY, 'deb');
    expect(run('dpkg-deb', ['--extract', debFile, debRoot]).status).toBe(0);
    const version = run('node', [join(debRoot, 'usr', 'bin', 'corpbook'), '--version']);
    expect(version.stdout.trim(), version.stderr).toBe(packageJson.version);
    expect(readFileSync(join(debRoot, 'usr/lib/corpbook/index.cjs'), 'utf8').split('\n')[0]).toBe('#!/usr/bin/node');
    expect(run('dpkg-deb', ['--field', debFile, 'Depends']).stdout.trim()).toBe('nodejs (>= 18)');
  }, 60_000);
});
