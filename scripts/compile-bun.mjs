import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const targets = [
	'bun-darwin-arm64',
	'bun-darwin-x64',
	'bun-linux-x64',
	'bun-linux-arm64',
	'bun-windows-x64',
];
const outputDirectory = resolve('dist', 'bin');
const bunExecutable = process.env.BUN_EXECUTABLE ?? 'bun';
const entryPoint = './src/index.ts';

function isHostTarget(target) {
	const hostTarget = `bun-${process.platform}-${process.arch}`;
	return target === hostTarget;
}

mkdirSync(outputDirectory, { recursive: true });

for (const target of targets) {
	const extension = target.startsWith('bun-windows-') ? '.exe' : '';
	const outputFile = resolve(outputDirectory, `corpbook-${target.slice(4)}${extension}`);
	const result = spawnSync(
		bunExecutable,
		[
			'build', entryPoint, '--compile', '--minify', '--bytecode',
			`--target=${target}`, `--outfile=${outputFile}`,
		],
		{ stdio: 'inherit' },
	);
	if (result.error) throw new Error(`Could not run Bun for ${target}: ${result.error.message}`);
	if (result.status !== 0) throw new Error(`Bun compilation failed for ${target} (exit ${result.status ?? 'unknown'}).`);

	// A cross-compiled binary cannot run on this host. Exercise the native one so
	// an entry-point regression cannot ship as a seemingly successful release.
	if (isHostTarget(target)) {
		const smoke = spawnSync(outputFile, ['--help'], { encoding: 'utf8' });
		if (smoke.error || smoke.status !== 0 || !smoke.stdout.includes('Corpbook CLI')) {
			throw new Error(`Bun binary smoke test failed for ${target}: ${smoke.error?.message ?? smoke.stderr}`);
		}
	}
}
