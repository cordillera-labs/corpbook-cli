/**
 * The field schemas that more than one response schema shares.
 *
 * A response schema returns its input's own values, so nothing here
 * normalises, defaults or coerces. The request formats in `field-formats.ts`
 * trim their input, so a response schema does not reuse them.
 */
import { z } from 'zod';

/**
 * A `jsonb` column whose shape the database does not fix. Any JSON value
 * parses, and the parse returns the value as it stands. `z.json()` holds no
 * unknown, any or custom node, so a response schema may use it.
 */
export const jsonValue = z.json();
