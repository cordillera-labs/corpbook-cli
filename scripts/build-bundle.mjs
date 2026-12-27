import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { bundleOptions } from './bundle-options.mjs';
import { thirdPartyNotices } from './third-party-notices.mjs';

const outputDirectory = resolve('dist');
const outputFile = resolve(outputDirectory, 'index.cjs');

rmSync(outputDirectory, { recursive: true, force: true });
mkdirSync(outputDirectory, { recursive: true });

const { metafile } = await build({ ...bundleOptions(outputFile), metafile: true });

chmodSync(outputFile, 0o755);
writeFileSync(resolve(outputDirectory, 'THIRD_PARTY_NOTICES.txt'), thirdPartyNotices(metafile.inputs));
