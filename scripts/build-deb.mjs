/**
 * Builds `dist/corpbook_<version>_all.deb` from the bundle in `dist/`. Run `pnpm build` first.
 *
 * The package holds the same single file as the npm package and depends on the
 * distribution's own `nodejs`, so one package serves every architecture and
 * Node.js gets its security updates from the distribution. The archive carries
 * no build time, so the same source gives the same file.
 */

import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const sourceEpoch = process.env.SOURCE_DATE_EPOCH ?? '1767225600'; // 2026-01-01T00:00:00Z
const outputFile = resolve('dist', `corpbook_${manifest.version}_all.deb`);
const root = mkdtempSync(join(tmpdir(), 'corpbook-deb-'));

function write(path, content, mode = 0o644) {
	writeFileSync(join(root, path), content);
	chmodSync(join(root, path), mode);
}

try {
	chmodSync(root, 0o755);
	for (const directory of ['DEBIAN', 'usr/bin', 'usr/lib/corpbook', 'usr/share/doc/corpbook']) {
		mkdirSync(join(root, directory), { recursive: true, mode: 0o755 });
	}

	const bundle = readFileSync(join('dist', 'index.cjs'), 'utf8');
	const npmShebang = '#!/usr/bin/env node\n';
	if (!bundle.startsWith(npmShebang)) throw new Error('dist/index.cjs does not start with the expected shebang.');
	// The package depends on the distribution's nodejs, so it runs that one and not a `node` found first on PATH.
	write('usr/lib/corpbook/index.cjs', `#!/usr/bin/node\n${bundle.slice(npmShebang.length)}`, 0o755);
	symlinkSync('../lib/corpbook/index.cjs', join(root, 'usr/bin/corpbook'));

	copyFileSync('README.md', join(root, 'usr/share/doc/corpbook/README.md'));
	chmodSync(join(root, 'usr/share/doc/corpbook/README.md'), 0o644);
	write(
		'usr/share/doc/corpbook/copyright',
		[
			readFileSync('NOTICE', 'utf8').trim(),
			'On Debian systems, the full text of the Apache License 2.0 is in\n/usr/share/common-licenses/Apache-2.0.',
			readFileSync(join('dist', 'THIRD_PARTY_NOTICES.txt'), 'utf8').trim(),
		].join('\n\n') + '\n',
	);
	write(
		'DEBIAN/control',
		[
			'Package: corpbook',
			`Version: ${manifest.version}`,
			'Architecture: all',
			'Maintainer: Cordillera Labs Ltd. <support@corpbook.ca>',
			`Depends: nodejs (${manifest.engines.node.replace('>=', '>= ')})`,
			'Section: utils',
			'Priority: optional',
			`Homepage: ${manifest.homepage}`,
			`Description: ${manifest.description.replace(/\.? For people and AI agents\.$/, '')}`,
			' A thin client of the Corpbook API for people and AI agents: readable',
			' tables, JSON output and stable exit codes. It needs a Corpbook API key.',
			'',
		].join('\n'),
	);

	const result = spawnSync('dpkg-deb', ['--root-owner-group', '-Zxz', '--build', root, outputFile], {
		stdio: ['ignore', 'ignore', 'inherit'],
		env: { ...process.env, SOURCE_DATE_EPOCH: sourceEpoch },
	});
	if (result.error) throw new Error(`Could not run dpkg-deb: ${result.error.message}`);
	if (result.status !== 0) throw new Error(`dpkg-deb failed (exit ${result.status}).`);
	process.stdout.write(`${outputFile}\n`);
} finally {
	rmSync(root, { recursive: true, force: true });
}
