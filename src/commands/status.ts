/**
 * `corpbook status`: orientation, held as a stub until response validation lands.
 *
 * The real command reads API responses, and `client.ts` returns them through a
 * bare cast, so a renamed field would corrupt the first thing an agent reads.
 * The stub holds the name and the tree position, sends no request, and reads no
 * API response. It exits non-zero, because an unimplemented command is not a
 * success: exit 0 with no content would read as "nothing is outstanding".
 */
import type { Command } from 'commander';
import { localAction } from '../context.js';
import { EXIT } from '../errors.js';
import { makeContext, renderJson } from '../output.js';

/** The commands that answer today the questions `status` will answer. */
export const STATUS_SEE_INSTEAD = ['whoami', 'companies list'] as const;

const STATUS_MESSAGE =
  'corpbook status is not implemented yet. Meanwhile: `corpbook whoami` shows the credential, ' +
  'and `corpbook companies list` shows the companies it reaches.';

export function registerStatus(program: Command): void {
  program
    .command('status')
    .description(`Show the operating context. Not implemented yet: use ${STATUS_SEE_INSTEAD.map((name) => `\`${name}\``).join(' and ')}`)
    .action(
      localAction((command) => {
        const options = command.optsWithGlobals<{ json?: boolean }>();
        process.exitCode = EXIT.NOT_IMPLEMENTED;
        if (options.json) {
          // The error object goes to stdout, so a caller that reads stdout sees an error and no payload.
          makeContext('json').write(
            renderJson({ error: { code: 'NOT_IMPLEMENTED', message: STATUS_MESSAGE, see: [...STATUS_SEE_INSTEAD] } }),
          );
          return;
        }
        process.stderr.write(`${STATUS_MESSAGE}\n`);
      }),
    );
}
