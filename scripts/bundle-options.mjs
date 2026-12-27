import { fileURLToPath } from 'node:url';

/**
 * The esbuild options of the release bundle. `build-bundle.mjs` builds `dist/`
 * with them, and `src/build-output.test.ts` builds a copy with them, so the
 * test holds the configuration the release uses.
 */
export function bundleOptions(outputFile) {
	return {
		entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
		bundle: true,
		platform: 'node',
		target: 'node18',
		format: 'cjs',
		outfile: outputFile,
		// The published file stays readable, so anyone can check it against the source.
		minify: false,
		sourcemap: false,
		legalComments: 'none',
	};
}
