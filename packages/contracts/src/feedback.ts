/**
 * The feedback report bodies, the list query and the answers of `/api/account/feedback`, and the comments of a report
 * (`/api/account/feedback/[reportId]/comments`).
 *
 * A signed-in person, or an API key, sends a bug report, a UX issue, a feature request or other feedback. The server
 * validates the body with a strict schema and records the submitter, the key, the auth method, the actor role, the user
 * agent, the app version and the instant itself, so the
 * body names none of them.
 */
import { z } from 'zod';

type IssueSink = Pick<z.RefinementCtx, 'addIssue'>;

/** What a report is about. */
export const FEEDBACK_KINDS = ['bug', 'ux', 'feature_request', 'other'] as const;

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

/** How much a defect hurts. */
export const FEEDBACK_SEVERITIES = ['blocking', 'major', 'minor'] as const;

export type FeedbackSeverity = (typeof FEEDBACK_SEVERITIES)[number];

/** The kinds that take a severity. */
export const FEEDBACK_SEVERITY_KINDS = ['bug', 'ux'] as const satisfies readonly FeedbackKind[];

/**
 * Where a report stands. A report with no status event reads `new`. Staff move a report; each move is an append-only event,
 * and the status is the newest event's target.
 */
export const FEEDBACK_STATUSES = ['new', 'in_progress', 'completed', 'dismissed'] as const;

export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

/** The statuses a move can target: every status but `new`, which only a report with no event holds. */
export const FEEDBACK_STATUS_TARGETS = ['in_progress', 'completed', 'dismissed'] as const satisfies readonly FeedbackStatus[];

export type FeedbackStatusTarget = (typeof FEEDBACK_STATUS_TARGETS)[number];

/** The moves staff can make, by the current status. The database CHECK on the event's pair holds the same set. */
export const FEEDBACK_STATUS_MOVES = {
	new: ['in_progress', 'completed', 'dismissed'],
	in_progress: ['completed', 'dismissed'],
	completed: ['in_progress'],
	dismissed: ['in_progress'],
} as const satisfies Record<FeedbackStatus, readonly FeedbackStatusTarget[]>;

/** Whether staff can move a report from the one status to the other. */
export function isAllowedFeedbackStatusMove(from: FeedbackStatus, to: FeedbackStatus): boolean {
	return (FEEDBACK_STATUS_MOVES[from] as readonly FeedbackStatus[]).includes(to);
}

/** The longest message a status move carries, after trimming. */
export const FEEDBACK_STATUS_MESSAGE_MAX_LENGTH = 2000;

/**
 * What a comment on a report is. The reporter writes the first kind. Staff
 * write the other three: a question that waits for the reporter's answer, a reply, and a note that only staff read.
 */
export const FEEDBACK_COMMENT_KINDS = ['reporter_comment', 'staff_question', 'staff_reply', 'staff_note'] as const;

export type FeedbackCommentKind = (typeof FEEDBACK_COMMENT_KINDS)[number];

/** The kinds staff can write. */
export const FEEDBACK_STAFF_COMMENT_KINDS = ['staff_question', 'staff_reply', 'staff_note'] as const satisfies readonly FeedbackCommentKind[];

export type FeedbackStaffCommentKind = (typeof FEEDBACK_STAFF_COMMENT_KINDS)[number];

/** The kinds the reporter reads. `staff_note` is absent, so no answer to a reporter can carry one. */
export const FEEDBACK_PUBLIC_COMMENT_KINDS = ['reporter_comment', 'staff_question', 'staff_reply'] as const satisfies readonly FeedbackCommentKind[];

/** The longest comment, after trimming. The database CHECK states the same bound. */
export const FEEDBACK_COMMENT_MAX_LENGTH = 10_000;

/** The most comments a reporter can add to one report, so a runaway agent cannot fill a report without end. */
export const FEEDBACK_REPORTER_COMMENTS_MAX = 200;

export const FEEDBACK_TITLE_MAX_LENGTH = 200;

export const FEEDBACK_BODY_MAX_LENGTH = 10_000;

export const FEEDBACK_PAGE_PATH_MAX_LENGTH = 2000;

export const FEEDBACK_SEVERITY_KIND_MESSAGE = 'A severity applies to a bug or a ux report only';

/** A backslash or a control character (U+0000 to U+001F, U+007F). */
const PAGE_PATH_FORBIDDEN_CHARACTER = /[\\\u0000-\u001f\u007f]/;

/**
 * Whether the value is a same-origin path: one leading slash and no second, no scheme, no host, no backslash, no control
 * character, and at most 2,000 characters. The page shares this rule with the route, so a `from` value the page shows is a
 * value the route accepts.
 */
export function isSameOriginPagePath(value: string | null | undefined): value is string {
	if (typeof value !== 'string') return false;
	if (value.length === 0 || value.length > FEEDBACK_PAGE_PATH_MAX_LENGTH) return false;
	if (!value.startsWith('/') || value.startsWith('//')) return false;
	return !PAGE_PATH_FORBIDDEN_CHARACTER.test(value);
}

/**
 * The path alone: everything from the first `?` or `#` is dropped. A query string or a fragment can carry a credential
 * (a reset `code`, a signed link), and a report needs the page, not what the address held. The page and the route both
 * apply this, so the link, the loader and the stored row agree.
 */
export function pagePathWithoutQuery(value: string): string {
	const cut = value.search(/[?#]/);
	return cut === -1 ? value : value.slice(0, cut);
}

/** A same-origin page path: the schema of `page_path`, shared with the page for its `from` parameter. */
export const feedbackPagePathField = z
	.string()
	.max(FEEDBACK_PAGE_PATH_MAX_LENGTH)
	.refine((value) => isSameOriginPagePath(value), { message: 'Must be a same-origin path that starts with exactly one /' });

/** `POST /api/account/feedback`: the fields, with no rule across them. */
export const feedbackCreateFields = z
	.object({
		kind: z.enum(FEEDBACK_KINDS),
		title: z.string().trim().min(1).max(FEEDBACK_TITLE_MAX_LENGTH),
		body: z.string().trim().min(1).max(FEEDBACK_BODY_MAX_LENGTH),
		severity: z.enum(FEEDBACK_SEVERITIES).optional(),
		page_path: feedbackPagePathField.optional(),
		company_id: z.uuid().optional(),
	})
	.strict();

/** Denies a severity on a kind that takes none. The issue sits at the `severity` path. */
export function checkFeedbackSeverityKind(report: { kind: FeedbackKind; severity?: FeedbackSeverity | undefined }, context: IssueSink): void {
	if (report.severity === undefined) return;
	if ((FEEDBACK_SEVERITY_KINDS as readonly string[]).includes(report.kind)) return;
	context.addIssue({ code: 'custom', path: ['severity'], message: FEEDBACK_SEVERITY_KIND_MESSAGE });
}

/** `POST /api/account/feedback`: a report. */
export const feedbackCreateBody = feedbackCreateFields.superRefine(checkFeedbackSeverityKind);

/** An ISO 8601 instant in UTC with up to six fractional digits, the precision of the stored `created_at`. */
export const FEEDBACK_CURSOR_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;

export const FEEDBACK_CURSOR_MESSAGE = 'Must be an ISO 8601 UTC instant, such as 2026-10-17T12:00:00.123456Z';

/** Whether a pattern-shaped cursor names a calendar instant that exists, compared to the second. */
function isExistingUtcInstant(value: string): boolean {
	const parsed = Date.parse(value);
	if (Number.isNaN(parsed)) return false;
	return new Date(parsed).toISOString().slice(0, 19) === value.slice(0, 19);
}

/** The `before` cursor: the `created_at` of the last report of the previous page. */
export const feedbackCursorField = z
	.string()
	.regex(FEEDBACK_CURSOR_PATTERN, { message: FEEDBACK_CURSOR_MESSAGE })
	// The pattern admits month 13, hour 25 and February 30. Date.parse refuses some of these and rolls others over to
	// the next month, while PostgreSQL refuses them all, so the cursor holds only when the parsed instant renders back
	// to the same date and time.
	.refine(isExistingUtcInstant, { message: FEEDBACK_CURSOR_MESSAGE });

/**
 * `GET /api/account/feedback`. The page size is fixed at 50, so the query takes the cursor alone. The list orders by
 * `(created_at, id)` descending, so the keyset cursor is the pair: `before` is the `created_at` and `before_id` the `id` of the
 * last report of the previous page. `before` alone is the instant-only cursor; `before_id` without `before` is denied.
 */
export const feedbackListQuery = z
	.strictObject({
		before: feedbackCursorField.optional(),
		before_id: z.uuid().optional(),
	})
	.refine((query) => query.before_id === undefined || query.before !== undefined, {
		path: ['before_id'],
		message: 'before_id needs before',
	});

/** What the create answers: the id, the kind and the instant. */
export const feedbackCreateResponse = z.object({
	id: z.uuid(),
	kind: z.enum(FEEDBACK_KINDS),
	created_at: z.string(),
});

/**
 * A stored report as the list answers it. The user agent, the submitter and the key are recorded for the operators and
 * stay out of the answer.
 */
export const feedbackReportRow = z.object({
	id: z.uuid(),
	kind: z.enum(FEEDBACK_KINDS),
	severity: z.enum(FEEDBACK_SEVERITIES).nullable(),
	title: z.string(),
	body: z.string(),
	page_path: z.string().nullable(),
	company_id: z.uuid().nullable(),
	app_version: z.string(),
	auth_method: z.enum(['session', 'api_key', 'oauth_integration']),
	actor_role: z.string(),
	created_at: z.string(),
	/** The current status: `new` until staff move the report. */
	status: z.enum(FEEDBACK_STATUSES),
	/** The instant of the newest status event, or null for a report with no event. */
	status_changed_at: z.string().nullable(),
	/** The message of the newest status event, or null. */
	status_message: z.string().nullable(),
	/** How many comments the reporter can read on the report. */
	comment_count: z.number().int().min(0),
	/** Whether the newest of those comments is a question from staff, so the report waits for the reporter's answer. */
	answer_requested: z.boolean(),
});

/** `GET /api/account/feedback`: the reports, newest first. The next page passes the last `created_at` as `before` and the last `id` as `before_id`. */
export const feedbackListResponse = z.array(feedbackReportRow);

/** `POST /api/account/feedback/[reportId]/comments`: the text. The server records the author, the key and the instant itself. */
export const feedbackCommentCreateBody = z.strictObject({
	body: z.string().trim().min(1).max(FEEDBACK_COMMENT_MAX_LENGTH),
});

/** One comment as its reporter reads it. It names no employee. */
export const feedbackCommentRow = z.object({
	id: z.uuid(),
	report_id: z.uuid(),
	kind: z.enum(FEEDBACK_PUBLIC_COMMENT_KINDS),
	body: z.string(),
	created_at: z.string(),
});

/** `GET /api/account/feedback/[reportId]/comments`: the comments the reporter can read, oldest first. */
export const feedbackCommentListResponse = z.array(feedbackCommentRow);
