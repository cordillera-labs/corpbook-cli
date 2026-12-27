/**
 * Response samples of the shares domain: the share lots, the share transactions and the share classes.
 * Each parses with its contract's `response` and returns itself, so a sample sets every key the schema
 * names and no key it does not. A nullable key is set to a value in the full sample.
 */

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const PERSON_ID = '33333333-3333-4333-8333-333333333333';
const SHAREHOLDER_ID = '66666666-6666-4666-8666-666666666666';
const CLASS_ID = '99999999-9999-4999-8999-999999999999';
const CONVERSION_CLASS_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TRANSACTION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LOT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OTHER_SHAREHOLDER_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

/** A holding row of `v_share_holdings_expanded` with the person and class embedded. */
const HOLDING_ROW = {
	id: LOT_ID,
	created_by_transaction_id: TRANSACTION_ID,
	company_id: COMPANY_ID,
	shareholder_id: SHAREHOLDER_ID,
	share_class_id: CLASS_ID,
	instrument_type: 'share',
	amount: 100,
	updated_at: '2026-02-01T17:00:00.000Z',
	transaction_date: '2024-01-15',
	certificate_number: 'C-001',
	original_issuance_id: TRANSACTION_ID,
	person: {
		id: PERSON_ID,
		full_name: 'Jane Doe',
		email: 'jane@example.com',
		canadian_resident: true,
		is_canadian_citizen_or_pr: true,
	},
	share_class: { id: CLASS_ID, name: 'Common', voting_rights: true, share_type: 'common' },
} as const;

/** The `share_transactions` columns the write routes read back. */
const TRANSACTION_ROW = {
	id: TRANSACTION_ID,
	company_id: COMPANY_ID,
	shareholder_id: SHAREHOLDER_ID,
	from_shareholder_id: OTHER_SHAREHOLDER_ID,
	share_class_id: CLASS_ID,
	instrument_type: 'share',
	transaction_type: 'transfer',
	amount: 100,
	certificate_number: 'C-002',
	transaction_date: '2024-01-15',
	consideration_amount: 1000.5,
	consideration_type: 'cash',
} as const;

/** A `share_classes` row with every column. */
const SHARE_CLASS_ROW = {
	id: CLASS_ID,
	company_id: COMPANY_ID,
	name: 'Class A Preferred',
	par_value: 1.5,
	voting_rights: true,
	authorized_shares: 10000,
	created_at: '2026-01-05T17:00:00.000Z',
	updated_at: '2026-02-01T17:00:00.000Z',
	share_type: 'preferred',
	dividend_cumulative: true,
	dividend_participating: false,
	liquidation_priority: 1,
	converts_to_class_id: CONVERSION_CLASS_ID,
	conversion_ratio: 2,
} as const;

export const SHARES_READ_SAMPLES = {
	shareList: [HOLDING_ROW],
	shareClassList: [{ ...SHARE_CLASS_ROW, issued_shares: 100 }],
} as const;

export const SHARES_WRITE_SAMPLES = {
	shareIssue: { transactions: [{ ...TRANSACTION_ROW, from_shareholder_id: null, transaction_type: 'issuance' }], holdings: [HOLDING_ROW] },
	shareTransfer: { transactions: [TRANSACTION_ROW], holdings: [HOLDING_ROW] },
	shareRedeem: { transactions: [{ ...TRANSACTION_ROW, transaction_type: 'redemption' }] },
	shareClassCreate: { ...SHARE_CLASS_ROW, issued_shares: 0 },
	shareClassUpdate: SHARE_CLASS_ROW,
} as const;
