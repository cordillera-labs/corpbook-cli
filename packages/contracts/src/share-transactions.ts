/**
 * The share transaction bodies: an issuance, a transfer, and a redemption.
 *
 * Derived from `app/src/lib/schemas/share-transactions.ts` (2026-10-02). The
 * app layers nothing over these contracts: no route defaults a field here. A
 * share quantity and a consideration amount are JSON numbers, as the routes
 * have always taken them.
 */
import { z } from 'zod';
import { isoDate, uuid } from './field-formats.js';

/** The part of `z.RefinementCtx` a refinement here uses. */
type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

export const CONSIDERATION_TYPES = ['cash', 'non_cash', 'mixed'] as const;

export const CERTIFICATE_NUMBER_MAX_LENGTH = 50;

export const CONSIDERATION_PAIR_MESSAGE =
	'consideration_amount and consideration_type must both be provided or both be omitted';

/** The consideration the shares changed hands for. A body gives both fields or neither. */
export const shareConsiderationFields = z.object({
	consideration_amount: z.number().positive().nullable().optional(),
	consideration_type: z.enum(CONSIDERATION_TYPES).nullable().optional(),
});

const certificateNumberField = z.string().max(CERTIFICATE_NUMBER_MAX_LENGTH).nullable().optional();

/** Denies a body that gives one consideration field without the other. The issue sits at the root. */
export function checkConsiderationPaired(
	transaction: { consideration_amount?: number | null; consideration_type?: string | null },
	context: IssueSink,
): void {
	if ((transaction.consideration_amount == null) === (transaction.consideration_type == null)) return;
	context.addIssue({ code: 'custom', message: CONSIDERATION_PAIR_MESSAGE });
}

/** One lot a transfer or a redemption draws shares from. */
export const shareSourceFields = z
	.object({
		source_transaction_id: uuid,
		amount: z.number().int().positive(),
	})
	.strict();

/** `POST /api/companies/[id]/shares/issue`: issue shares to a person on the company's list. */
export const issueShareFields = z
	.object({
		person_id: uuid,
		share_class_id: uuid,
		num_shares: z.number().int().positive(),
		certificate_number: certificateNumberField,
		acquired_date: isoDate,
		...shareConsiderationFields.shape,
	})
	.strict();

export const issueShareBody = issueShareFields.superRefine(checkConsiderationPaired);

/**
 * `POST /api/companies/[id]/shares/transfer`: move shares from source lots to a
 * person. The route denies a repeated `source_transaction_id` with its own code.
 */
export const transferShareFields = z
	.object({
		to_person_id: uuid,
		sources: z.array(shareSourceFields).min(1),
		certificate_number: certificateNumberField,
		transaction_date: isoDate,
		...shareConsiderationFields.shape,
	})
	.strict();

export const transferShareBody = transferShareFields.superRefine(checkConsiderationPaired);

/** `POST /api/companies/[id]/shares/redeem`: cancel shares a person holds. */
export const redeemShareFields = z
	.object({
		person_id: uuid,
		sources: z.array(shareSourceFields).min(1),
		transaction_date: isoDate,
		...shareConsiderationFields.shape,
	})
	.strict();

export const redeemShareBody = redeemShareFields.superRefine(checkConsiderationPaired);

/**
 * A row of `v_share_holdings_expanded`: one active lot, with the holder and the class embedded
 * as the view builds them. `share_type` is present whenever `share_class` is.
 */
export const shareHoldingRow = z.object({
	id: z.string(),
	created_by_transaction_id: z.string(),
	company_id: z.string(),
	shareholder_id: z.string(),
	share_class_id: z.string(),
	instrument_type: z.string(),
	amount: z.number(),
	updated_at: z.string().nullable(),
	transaction_date: z.string(),
	certificate_number: z.string().nullable(),
	original_issuance_id: z.string(),
	person: z
		.object({
			id: z.string(),
			full_name: z.string(),
			email: z.string().nullable(),
			canadian_resident: z.boolean().nullable(),
			is_canadian_citizen_or_pr: z.boolean().nullable(),
		})
		.nullable(),
	share_class: z
		.object({
			id: z.string(),
			name: z.string(),
			voting_rights: z.boolean().nullable(),
			share_type: z.string(),
		})
		.nullable(),
});

/** `GET /api/companies/[id]/shares`: the active lots, oldest first. */
export const shareListResponse = z.array(shareHoldingRow);

/** The `share_transactions` columns the share write routes read back after the executor commits. */
export const shareTransactionRow = z.object({
	id: z.string(),
	company_id: z.string(),
	shareholder_id: z.string(),
	from_shareholder_id: z.string().nullable(),
	share_class_id: z.string(),
	instrument_type: z.string(),
	transaction_type: z.string(),
	amount: z.number(),
	certificate_number: z.string().nullable(),
	transaction_date: z.string(),
	consideration_amount: z.number().nullable(),
	consideration_type: z.string().nullable(),
});

/** `POST /api/companies/[id]/shares/issue`: the transactions the issuance wrote and the lots they created. */
export const shareIssueResponse = z.object({
	transactions: z.array(shareTransactionRow),
	holdings: z.array(shareHoldingRow),
});

/** `POST /api/companies/[id]/shares/transfer`: one transaction and lot per source lot moved. */
export const shareTransferResponse = shareIssueResponse;

/** `POST /api/companies/[id]/shares/redeem`: the redemption transactions. A redemption creates no lot. */
export const shareRedeemResponse = z.object({
	transactions: z.array(shareTransactionRow),
});
