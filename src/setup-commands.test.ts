/**
 * Skipping the setup wizard leaves the agent surfaces, and the read stays.
 * The read lives at `overview setup`.
 */
import { describe, expect, it } from 'vitest';
import type { Command } from 'commander';
import { buildProgram } from './index.js';

function findCommand(program: Command, path: string): Command | undefined {
  let node: Command | undefined = program;
  for (const name of path.split(' ')) node = node?.commands.find((candidate) => candidate.name() === name);
  return node;
}

describe('the setup read', () => {
  it('reads the setup state at overview setup, and has no command that skips the wizard', () => {
    const program = buildProgram();
    expect(findCommand(program, 'overview setup'), 'precondition: the setup read stays').toBeDefined();
    expect(findCommand(program, 'setup'), 'the old setup group is gone').toBeUndefined();
    expect(findCommand(program, 'overview setup set')).toBeUndefined();
    expect(program.commands.map((command) => command.name())).not.toContain('setup');
  });
});
