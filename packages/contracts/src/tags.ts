/**
 * The document tag bodies: a create, and a rename or move.
 *
 * Derived from `app/src/lib/schemas/tags.ts` (2026-10-02).
 */
import { z } from 'zod';

type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

export const TAG_NAME_MAX_LENGTH = 200;

export const TAG_PARENT_PATH_MAX_LENGTH = 500;

export const TAG_PATCH_EMPTY_MESSAGE = 'At least one of name or parent_path must be provided';

const tagNameField = z.string().min(1).max(TAG_NAME_MAX_LENGTH);

/** `POST /api/companies/[id]/tags`: a tag, optionally under a parent path. */
export const tagCreateFields = z
	.object({
		name: tagNameField,
		parent_path: z.string().max(TAG_PARENT_PATH_MAX_LENGTH).optional(),
	})
	.strict();

export const tagCreateBody = tagCreateFields;

/**
 * `PATCH /api/companies/[id]/tags/[tagId]`. `parent_path` absent keeps the
 * current parent (a rename only), `null` moves the tag to the top level, and a
 * string moves it under that ltree path.
 */
export const tagPatchFields = z
	.object({
		name: tagNameField.optional(),
		parent_path: z.string().max(TAG_PARENT_PATH_MAX_LENGTH).nullable().optional(),
	})
	.strict();

/** Denies a patch that names neither `name` nor `parent_path`. The issue sits at the root. */
export function checkTagPatchNotEmpty(patch: { name?: string; parent_path?: string | null }, context: IssueSink): void {
	if (patch.name !== undefined || 'parent_path' in patch) return;
	context.addIssue({ code: 'custom', message: TAG_PATCH_EMPTY_MESSAGE });
}

/** The tag patch: a name, a parent path, or both. */
export const tagPatchBody = tagPatchFields.superRefine(checkTagPatchNotEmpty);

/** The `document_tags` row: the list, the create and the rename or move answer it. `path` is the text form of the `ltree` column. */
export const tagRow = z.object({
	id: z.string(),
	company_id: z.string(),
	name: z.string(),
	path: z.string(),
	created_by: z.string().nullable(),
	created_at: z.string().nullable(),
});

/** `GET /api/companies/[id]/tags`. */
export const tagListResponse = z.array(tagRow);

/** `POST /api/companies/[id]/tags`. */
export const tagCreateResponse = tagRow;

/** `PATCH /api/companies/[id]/tags/[tagId]`. */
export const tagUpdateResponse = tagRow;
