import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail } from './context.js';
import { ApiError, EXIT } from './errors.js';

describe('fail', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		process.exitCode = undefined;
	});

	it.each([
		['flag', 'The key came from the --api-key flag. Pass the new key there.'],
		['env', 'The key came from the CORPBOOK_API_KEY environment variable. Set it to the new key.'],
		['file', 'The key came from the config file. Run `corpbook config set api-key <tsk_...>` with the new key.'],
	] as const)('prints the %s replacement remedy for an expired key', (source, remedy) => {
		const output: string[] = [];
		vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
			output.push(String(chunk));
			return true;
		});

		fail(new ApiError(401, 'API_KEY_EXPIRED', 'expired', undefined, source));

		expect(output.join('')).toContain(remedy);
		expect(process.exitCode).toBe(EXIT.UNAUTHORIZED);
	});

	it('prints no replacement remedy for a rate-limited key', () => {
		const output: string[] = [];
		vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
			output.push(String(chunk));
			return true;
		});

		fail(new ApiError(429, 'API_KEY_RATE_LIMITED', 'wait', undefined, 'env'));

		expect(output.join('')).not.toContain('The key came from');
		expect(process.exitCode).toBe(EXIT.RATE_LIMITED);
	});
});
