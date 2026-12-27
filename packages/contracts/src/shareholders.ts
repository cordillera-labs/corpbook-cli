/**
 * The shareholder body: a person created as a shareholder, with addresses and
 * no shares.
 *
 * Derived from `app/src/lib/schemas/shareholder.ts` (2026-10-02).
 */
import { z } from 'zod';
import { uuid } from './field-formats.js';
import { addressRow } from './address.js';
import { personIdentitySchema } from './people.js';
import { shareHoldingRow } from './share-transactions.js';

/** `POST /api/companies/[id]/shareholders`. The route records no residency fact. */
export const shareholderCreateFields = personIdentitySchema
	.extend({
		mailing_address_id: uuid,
		delivery_address_id: uuid,
	})
	.strict();

/** The shareholder create states no cross-field rule, so the body is the fields object. */
export const shareholderCreateBody = shareholderCreateFields;

/** The person fields the shareholder routes embed. */
const shareholderPerson = z
	.object({
		id: z.string(),
		full_name: z.string(),
		email: z.string().nullable(),
		canadian_resident: z.boolean().nullable(),
		is_canadian_citizen_or_pr: z.boolean().nullable(),
	})
	.nullable();

/** `GET /api/companies/[id]/shareholders` row: one person with the stakes the route computes from share holdings. */
export const shareholderSummaryRow = z.object({
	id: z.string(),
	created_at: z.string().nullable(),
	person: shareholderPerson,
	total_shares: z.number(),
	equity_pct: z.number(),
	voting_shares: z.number(),
	voting_pct: z.number(),
	is_active: z.boolean(),
});

/** `GET /api/companies/[id]/shareholders`: the shareholders by creation time. */
export const shareholderListResponse = z.array(shareholderSummaryRow);

/**
 * `GET /api/companies/[id]/shareholders/[shareholderId]`: the shareholder, the mailing and delivery
 * addresses of the person (null when unassigned), the current lots and the transaction history. The history holds one item
 * for each recorded transaction: `id` is the share transaction, `user_action_id` groups the ones that one transfer or
 * redemption wrote, and `original_issuance_id` is the issuance that the lot traces back to.
 */
export const shareholderGetResponse = z.object({
	shareholder: z.object({
		id: z.string(),
		created_at: z.string().nullable(),
		person: shareholderPerson,
	}),
	addresses: z.object({
		mailing: addressRow.nullable(),
		delivery: addressRow.nullable(),
	}),
	current_holdings: z.array(shareHoldingRow),
	transactions: z.array(
		z.object({
			id: z.string(),
			user_action_id: z.string().nullable(),
			original_issuance_id: z.string().nullable(),
			transaction_type: z.string(),
			instrument_type: z.string(),
			amount: z.number(),
			transaction_date: z.string(),
			certificate_number: z.string().nullable(),
			share_class: z.object({ id: z.string(), name: z.string() }),
			counterparty: z.object({ id: z.string(), full_name: z.string() }).nullable(),
			direction: z.enum(['in', 'out']),
		}),
	),
});

/** `POST /api/companies/[id]/shareholders`: the person and the shareholder row it created. */
export const shareholderCreateResponse = z.object({
	person: z.object({
		id: z.string(),
		full_name: z.string(),
		email: z.string().nullable(),
	}),
	shareholder: z.object({
		id: z.string(),
		person_id: z.string(),
		created_at: z.string().nullable(),
	}),
});
