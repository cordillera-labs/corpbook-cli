/**
 * The rule a patch body states when its route writes only the fields the patch
 * names: an empty patch is denied with a 400, before the request leaves a
 * client. Without the rule such a route sends PostgREST an empty update, which
 * answers `200 []`, and `.single()` turns that into a 500.
 *
 * The message is the one the director, officer, transparency and reminder
 * completion patches carry.
 */
import type { z } from 'zod';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

export const EMPTY_PATCH_MESSAGE = 'At least one field must be provided for update';

/** Denies a patch that names no field: every value is undefined. The issue sits at the root. */
export function checkPatchNotEmpty(patch: object, context: IssueSink): void {
	if (Object.values(patch).some((value) => value !== undefined)) return;
	context.addIssue({ code: 'custom', message: EMPTY_PATCH_MESSAGE });
}
