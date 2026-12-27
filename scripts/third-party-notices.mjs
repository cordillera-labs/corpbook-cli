import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** The directory of the installed package that a bundled file belongs to, or null for a file of this repository. */
function packageDirectoryOf(inputPath) {
	const absolutePath = resolve(inputPath);
	if (!absolutePath.includes('/node_modules/')) return null;
	let directory = dirname(absolutePath);
	while (directory !== dirname(directory)) {
		const manifestPath = join(directory, 'package.json');
		// A package can hold nested manifests with no name, which only set the module type.
		if (existsSync(manifestPath) && JSON.parse(readFileSync(manifestPath, 'utf8')).name) return directory;
		directory = dirname(directory);
	}
	throw new Error(`No package.json names the package of ${inputPath}.`);
}

/**
 * The licence texts of the packages that esbuild put in the bundle. Their
 * licences ask for the notice in every copy, and the bundle is a copy. A
 * package with no licence file fails the build.
 *
 * @param {Record<string, unknown>} metafileInputs `metafile.inputs` of the esbuild result
 */
export function thirdPartyNotices(metafileInputs) {
	const directories = new Set();
	for (const inputPath of Object.keys(metafileInputs)) {
		const directory = packageDirectoryOf(inputPath);
		if (directory !== null) directories.add(directory);
	}
	const sections = [...directories].map((directory) => {
		const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
		const licenceFile = readdirSync(directory).find((name) => /^licen[cs]e(\.(md|txt))?$/i.test(name));
		if (licenceFile === undefined) throw new Error(`${manifest.name} is in the bundle and has no licence file.`);
		const licenceText = readFileSync(join(directory, licenceFile), 'utf8').trim();
		return `${manifest.name} ${manifest.version} (${manifest.license})\n\n${licenceText}`;
	});
	const rule = `\n\n${'-'.repeat(72)}\n\n`;
	return `The Corpbook CLI bundles the packages below.${rule}${sections.sort().join(rule)}\n`;
}
