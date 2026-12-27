/**
 * The CLI sends no approval requirement.
 *
 * The propose-only option of key issuance is retired, and the request body of key issuance is strict, so
 * a client that sends `approval_required` answers `400 VALIDATION_ERROR`. The CLI never issued a key, and it
 * never sent the field. This case keeps it that way: no source file of the CLI names the field.
 *
 * The scan matches the field as a word, so the key tier `editor_approval_required` does not match.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SOURCE_DIRECTORY = fileURLToPath(new URL('./', import.meta.url));
const APPROVAL_FIELD = /\b(approval_required|approvalRequired)\b/;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(`${path}/`);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('the CLI sources', () => {
  it('name no approval_required field, so no request carries it', () => {
    const files = sourceFiles(SOURCE_DIRECTORY);
    expect(files.length, 'precondition: the scan reads the command sources and the client').toBeGreaterThan(10);
    expect(files.some((path) => path.endsWith('/client.ts')), 'precondition: the HTTP client is in the scan').toBe(true);
    const named = files.filter((path) => APPROVAL_FIELD.test(readFileSync(path, 'utf8')));
    expect(named).toEqual([]);
  });
});
