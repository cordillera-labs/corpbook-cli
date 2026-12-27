/**
 * Cross-cutting commands: `config`, `whoami`, and `reference`.
 */

import { mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { Command } from 'commander';
import { action, localAction } from '../context.js';
import { emit, makeContext } from '../output.js';
import { loadConfigFile, defaultConfigPath, resolveConfig } from '../config.js';
import { CliError, EXIT } from '../errors.js';
import { parseArgument } from '../input.js';
import { jurisdictionCodeSchema } from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';

/** Mask a secret for display: keep the tsk_ prefix and last 4 chars. */
function maskKey(key: string | null): string {
  if (!key) return '(not set)';
  if (key.length <= 8) return 'tsk_****';
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

export function registerConfig(program: Command): void {
  const config = program
    .command('config')
    .description('View and edit local CLI configuration (~/.config/corpbook/config.json)');

  config
    .command('path')
    .description('Print the config file path')
    .action(() => {
      process.stdout.write(`${defaultConfigPath()}\n`);
    });

  config
    .command('show')
    .description('Show effective config (the API key is masked, never printed in full)')
    .action(localAction((command) => {
      const globals = command.optsWithGlobals();
      const resolved = resolveConfig({
        api_key: globals.apiKey,
        base_url: globals.baseUrl,
        config_path: globals.config,
      });
      const output = makeContext(globals.json ? 'json' : 'human');
      emit(output, {
        data: { base_url: resolved.base_url, api_key: maskKey(resolved.api_key) },
      });
    }));

  config
    .command('set <field> <value>')
    .description('Persist a config value. field = api-key | base-url')
    .action(localAction((command) => {
      const [field, value] = command.processedArgs as [string, string];
      const globals = command.optsWithGlobals();
      const path = globals.config ?? defaultConfigPath();
      const current = loadConfigFile(path);
      if (field === 'api-key') {
        if (!value.startsWith('tsk_')) {
          throw new CliError('API key must start with "tsk_".', EXIT.CONFIG, 'CONFIG_ERROR');
        }
        current.api_key = value;
      } else if (field === 'base-url') {
        current.base_url = value;
      } else {
        throw new CliError(`Unknown config field "${field}". Use api-key or base-url.`, EXIT.USAGE);
      }
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `${JSON.stringify(current, null, 2)}\n`, { mode: 0o600 });
      try {
        chmodSync(path, 0o600);
      } catch {
        // Best-effort on platforms without POSIX perms.
      }
      // Never echo the value back.
      process.stdout.write(`Saved ${field} to ${path}\n`);
    }));
}

export function registerWhoami(program: Command): void {
  program
    .command('whoami')
    .description('Show the authenticated profile for the current API key')
    .action(
      action(async ({ client, output }) => {
        const result = await client.call(READ_CONTRACTS.profileGet, {});
        emit(output, { data: result.data, meta: result.meta });
      }),
    );
}

export function registerReference(program: Command): void {
  const reference = program
    .command('reference')
    .description('Public reference data (jurisdictions, statute defaults)');

  reference
    .command('statute-defaults')
    .description('Global statute definitions + jurisdiction mappings')
    .action(
      action(async ({ client, output }) => {
        const result = await client.call(READ_CONTRACTS.statuteDefaultsGet, {});
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  reference
    .command('address-requirements <jurisdictionCode>')
    .description('Address format rules for a jurisdiction (e.g. BCBCA, OBCA, CBCA)')
    .action(
      action(async ({ client, output }, command) => {
        const code = parseArgument(jurisdictionCodeSchema, command.args[0], 'jurisdiction code');
        const result = await client.call(READ_CONTRACTS.jurisdictionAddressRequirementsGet, { code });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );
}

export { maskKey };
