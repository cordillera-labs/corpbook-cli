/**
 * The document types a document record takes (`doc_type`). Values only, in the
 * order the app lists them. The app keeps the label and the group of each type
 * in `$lib/config/documents`, keyed by this list, and holds the two equal with
 * a test. `documents_doc_type_check` on `public.documents` admits exactly this
 * set; the app's `document-type-parity.integration.test.ts` holds the two
 * equal.
 *
 * This is the whole vocabulary. A purpose-built subset (the resolution, minutes
 * and AGM types) stays in the app.
 */
export const DOC_TYPES = [
	'filing_articles',
	'filing_notice_of_articles',
	'constitution',
	'filing_annual_return',
	'filing_notice_of_change',
	'filing_initial_return',
	'filing_other',
	'certificate_incorporation',
	'certificate_amendment',
	'certificate_good_standing',
	'certificate_other',
	'resolution_directors',
	'resolution_shareholders',
	'resolution_shareholders_unanimous',
	'resolution_members',
	'agenda_directors',
	'agenda_shareholders',
	'minutes_directors',
	'minutes_shareholders',
	'minutes_members',
	'financial_statements',
	'financial_tax_return',
	'financial_other',
	'bylaw',
	'share_certificate',
	'consent_to_act',
	'register',
	'correspondence',
	'transcript_meeting',
	'uploaded',
	'other',
] as const;

export type DocType = (typeof DOC_TYPES)[number];
