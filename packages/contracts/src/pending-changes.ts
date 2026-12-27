/**
 * The pending change list: the review queue of proposals that an approval-required key captured.
 *
 * `GET /api/companies/[id]/pending-changes` reads no body, so this module holds the query and the
 * response only.
 */
import { z } from 'zod';
import { jsonValue } from './response-fields.js';

/**
 * The stored statuses of a pending change: the `pending_changes_status_check` constraint.
 * `query-vocabulary-parity.integration.test.ts` holds the tuple to it.
 */
export const PENDING_CHANGE_STATUSES = ['pending', 'approved', 'rejected', 'applied', 'failed', 'stale', 'withdrawn'] as const;

/**
 * Every status a reader sees: the stored statuses plus the derived `expired`. A proposal is expired exactly when its
 * stored status is `pending` and its `expires_at` is at or before now. Nothing stores `expired`.
 */
export const PENDING_CHANGE_STATUS_FILTERS = [...PENDING_CHANGE_STATUSES, 'expired'] as const;

/**
 * The query of `GET /api/companies/[id]/pending-changes`. `status` filters by the effective status. Absent, the route
 * lists the live queue: the unexpired pending proposals. A value outside the set answers 400.
 */
export const pendingChangeListQuery = z.strictObject({
	status: z.enum(PENDING_CHANGE_STATUS_FILTERS).optional(),
});

/**
 * One proposal as the list answers it. The route names the fields it sends and leaves out the
 * key ids and `commit_permission`. `summary` is the one-line description of the change.
 */
export const pendingChangeRow = z.object({
	id: z.string(),
	company_id: z.string(),
	proposer_user_id: z.string(),
	proposer_auth_method: z.string(),
	resource_type: z.string(),
	operation: z.string(),
	target_resource_id: z.string().nullable(),
	payload: jsonValue,
	idempotency_key: z.string().nullable(),
	/** The effective status: a lapsed `pending` proposal reads as `expired`. */
	status: z.enum(PENDING_CHANGE_STATUS_FILTERS),
	reviewer_user_id: z.string().nullable(),
	decided_at: z.string().nullable(),
	applied_resource_id: z.string().nullable(),
	failure_reason: z.string().nullable(),
	created_at: z.string(),
	expires_at: z.string(),
	summary: z.string(),
});

/** `GET /api/companies/[id]/pending-changes`. */
export const pendingChangeListResponse = z.array(pendingChangeRow);
