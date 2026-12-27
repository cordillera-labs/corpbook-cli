/**
 * The disclosure tree: one list of the agent-facing operations, placed in the
 * web app's navigation hierarchy, which the CLI and the MCP server each bind to
 * by operation id.
 *
 * The domains and sections follow `app/src/lib/components/app/AppSidebar.svelte`,
 * not the MCP tool files. The mapping, which
 * `app/src/lib/components/app/sidebar-disclosure-drift.test.ts` holds:
 *
 *   overview              the Overview tab (`/company/[id]`)
 *   people.directors      the Directors sub-link (`people/directors`)
 *   people.officers       the Officers sub-link (`people/officers`)
 *   people.shareholders   the Shareholders sub-link, for a company with share capital
 *   people.members        the Members sub-link, for a company without
 *   people.individuals    the People tab itself, the "All People" landing page
 *   shares                the Shares tab and its Classes, Cap Table and Securities Register sub-links
 *   finances.<section>    the Transactions, To review, Bank & cards and Accountant (General Ledger) sub-links, and the Chart of
 *                         Accounts, Periods and Trial Balance pages of the Finances tab row; no agent operation today
 *   governance.meetings   the Meetings tab and its Past sub-link (interim: a top-level tab)
 *   governance.resolutions the Resolutions tab (interim: a top-level tab)
 *   governance.templates  the Templates tab (interim: a top-level tab)
 *   governance.approvals  no sidebar entry yet; the Approvals page is open
 *   filings               the Filings tab; no agent operation today
 *   documents             the Documents tab
 *   data-room             the Data Room tab (`data-room/packages`)
 *   beneficial-ownership  the Transparency or ISC Register tab (`transparency`)
 *   compliance            the Compliance tab and its Reminders and Recipients sub-links
 *   settings              the Company Settings tab
 *
 * The module is pure data. It imports the registry's types and nothing else.
 */
import type { ReadContractName } from './read-routes.js';
import type { BodylessWriteName, WriteContractName } from './write-routes.js';

// ---------------------------------------------------------------------------
// The closed sets
// ---------------------------------------------------------------------------

/** Every state an entry takes. Every state list in code and tests is this one or `CALLABLE_STATES`. */
export const ENTRY_STATES = ['live', 'stub', 'reserved', 'human_only'] as const;

export type EntryState = (typeof ENTRY_STATES)[number];

/** The states an agent surface can call: a `live` operation, or a `stub` that answers and does not do its job yet. */
export const CALLABLE_STATES = ['live', 'stub'] as const satisfies readonly EntryState[];

export type CallableState = (typeof CALLABLE_STATES)[number];

/** What a reserved entry in the awaits form waits on. */
export const AWAITS = ['login-command', 'resolution-composition-endpoint'] as const;

export type Awaits = (typeof AWAITS)[number];

/** What an operation does to the records. */
export const EFFECTS = ['read', 'write', 'destructive'] as const;

export type Effect = (typeof EFFECTS)[number];

/** The statute fact that must hold for a path to exist for a company. */
export type Condition = { readonly has_share_capital: true } | { readonly has_share_capital: false } | 'beneficial_ownership_register';

// ---------------------------------------------------------------------------
// The domains and sections
// ---------------------------------------------------------------------------

type SectionDefinition = { readonly label: string; readonly condition?: Condition };

type DomainDefinition = {
	readonly label: string;
	readonly condition?: Condition;
	/** Empty for a domain that opens whole. */
	readonly sections: Readonly<Record<string, SectionDefinition>>;
};

/** The domains, in sidebar order. A domain with sections opens by section. */
export const DOMAINS = {
	overview: { label: 'Overview', sections: {} },
	people: {
		label: 'People',
		sections: {
			directors: { label: 'Directors' },
			officers: { label: 'Officers' },
			shareholders: { label: 'Shareholders', condition: { has_share_capital: true } },
			members: { label: 'Members', condition: { has_share_capital: false } },
			individuals: { label: 'Individuals' },
		},
	},
	shares: { label: 'Shares', condition: { has_share_capital: true }, sections: {} },
	finances: {
		label: 'Finances',
		sections: {
			transactions: { label: 'Transactions' },
			review: { label: 'To review' },
			'bank-accounts': { label: 'Bank & cards' },
			ledger: { label: 'General Ledger' },
			accounts: { label: 'Chart of Accounts' },
			periods: { label: 'Periods' },
			'trial-balance': { label: 'Trial Balance' },
		},
	},
	governance: {
		label: 'Governance',
		sections: {
			meetings: { label: 'Meetings' },
			resolutions: { label: 'Resolutions' },
			templates: { label: 'Templates' },
			approvals: { label: 'Approvals' },
		},
	},
	filings: { label: 'Filings', sections: {} },
	documents: { label: 'Documents', sections: {} },
	'data-room': { label: 'Data Room', sections: {} },
	'beneficial-ownership': { label: 'Beneficial Ownership', condition: 'beneficial_ownership_register', sections: {} },
	compliance: { label: 'Compliance', sections: {} },
	settings: { label: 'Settings', sections: {} },
} as const satisfies Readonly<Record<string, DomainDefinition>>;

export type DomainName = keyof typeof DOMAINS;

export type SectionPath = {
	[Domain in DomainName]: `${Domain}.${keyof (typeof DOMAINS)[Domain]['sections'] & string}`;
}[DomainName];

/** `''` is level 0; every other path is a domain or a section. */
export type TreePath = '' | DomainName | SectionPath;

/** Every path the tree defines, level 0 first, then each domain followed by its sections. */
export function treePaths(): TreePath[] {
	const paths: TreePath[] = [''];
	for (const [domain, definition] of Object.entries(DOMAINS) as [DomainName, DomainDefinition][]) {
		paths.push(domain);
		for (const section of Object.keys(definition.sections)) paths.push(`${domain}.${section}` as SectionPath);
	}
	return paths;
}

/** The condition a path carries: its section's, or else its domain's. */
export function conditionOfPath(path: TreePath): Condition | undefined {
	if (path === '') return undefined;
	const [domainName, sectionName] = path.split('.') as [DomainName, string | undefined];
	const domain: DomainDefinition = DOMAINS[domainName];
	if (sectionName === undefined) return domain.condition;
	return domain.sections[sectionName]?.condition ?? domain.condition;
}

// ---------------------------------------------------------------------------
// The entry type: one variant per state
// ---------------------------------------------------------------------------

/**
 * An entry of `WRITE_CONTRACTS` or `BODYLESS_WRITES` in `@corpbook/contracts/write-routes`, or of
 * `READ_CONTRACTS` in `@corpbook/contracts/read-routes`. A read entry names its contract when the
 * CLI calls the route, so the CLI client takes the contract and nothing else.
 */
export type RegistryRouteRef = { readonly registry: WriteContractName | BodylessWriteName | ReadContractName };

/** An API method and a SvelteKit route id, written in the route catalog's parameter spelling. */
export type ExplicitRouteRef = {
	readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	readonly routeId: `/api/${string}`;
};

/** A route with a registry entry uses the registry shape. */
export type RouteRef = RegistryRouteRef | ExplicitRouteRef;

/** An MCP tool name. */
export type McpToolName = `corpbook_${string}`;

type EntryBase = {
	/** The MCP tool name without its `corpbook_` prefix, or a snake_case id for an operation with no tool. */
	readonly id: string;
	readonly path: TreePath;
	readonly effect: Effect;
	readonly condition?: Condition;
};

/** The operation works on every surface that binds it. */
export type LiveEntry = EntryBase & {
	readonly state: 'live';
	/** `null` for a command that runs locally. */
	readonly route: RouteRef | null;
	/** Written exactly as the registry entry states `sessionGatedBranchNotTaken`, when this is a branch operation. */
	readonly branch?: string;
	readonly mcp: McpToolName | null;
	/** CLI command paths; may be empty. */
	readonly cli: readonly string[];
	readonly awaits?: never;
	readonly web?: never;
	readonly description?: never;
};

/** A command answers but does not do its job yet. */
export type StubEntry = EntryBase & {
	readonly state: 'stub';
	readonly route: RouteRef | null;
	readonly mcp: McpToolName | null;
	readonly cli: readonly string[];
	readonly branch?: never;
	readonly awaits?: never;
	readonly web?: never;
	readonly description?: never;
};

type ReservedBase = EntryBase & {
	readonly state: 'reserved';
	readonly mcp?: never;
	readonly cli?: never;
	readonly web?: never;
	readonly description?: never;
};

/** A name held for a route method that is session-only today, or a session-gated branch of one. */
export type ReservedRouteEntry = ReservedBase & {
	readonly route: RouteRef;
	readonly branch?: string;
	readonly awaits?: never;
};

/** A name held for an operation whose command or endpoint does not exist yet. */
export type ReservedAwaitsEntry = ReservedBase & {
	readonly awaits: Awaits;
	readonly route?: never;
	readonly branch?: never;
};

export type ReservedEntry = ReservedRouteEntry | ReservedAwaitsEntry;

/** An operation a person performs in the web app, which both surfaces point to and neither calls. */
export type HumanOnlyEntry = EntryBase & {
	readonly state: 'human_only';
	readonly route: RouteRef;
	readonly branch?: string;
	/** The web-app page, as a route id under `app/src/routes/(app)/`. */
	readonly web: `/company/${string}`;
	/** One line written for a person. */
	readonly description: string;
	readonly mcp?: never;
	readonly cli?: never;
	readonly awaits?: never;
};

export type TreeEntry = LiveEntry | StubEntry | ReservedEntry | HumanOnlyEntry;

export type CallableEntry = LiveEntry | StubEntry;

/** True for an entry of `CALLABLE_STATES`. */
export function isCallable(entry: TreeEntry): entry is CallableEntry {
	switch (entry.state) {
		case 'live':
		case 'stub':
			return true;
		case 'reserved':
		case 'human_only':
			return false;
		default: {
			const unhandled: never = entry;
			throw new Error(`unhandled entry state: ${JSON.stringify(unhandled)}`);
		}
	}
}

// ---------------------------------------------------------------------------
// The entries
// ---------------------------------------------------------------------------

const PEOPLE_SHAREHOLDERS = { has_share_capital: true } as const;
const PEOPLE_MEMBERS = { has_share_capital: false } as const;
const SHARES = { has_share_capital: true } as const;
const REGISTER = 'beneficial_ownership_register' as const;
const ACCESS_PAGE = '/company/[id]/settings/access' as const;
const KEYS_PAGE = '/company/[id]/settings/access/keys' as const;
const PERSON_PAGE = '/company/[id]/settings/access/people/[userId]' as const;
const DANGER_PAGE = '/company/[id]/settings/danger' as const;

export const DISCLOSURE_TREE: readonly TreeEntry[] = [
	// ── Level 0: company-independent ────────────────────────────────────────
	{ id: 'list_companies', state: 'live', path: '', effect: 'read', route: { registry: 'companyList' }, mcp: 'corpbook_list_companies', cli: ['companies list'] },
	{ id: 'create_company', state: 'live', path: '', effect: 'write', route: { registry: 'companyCreate' }, mcp: 'corpbook_create_company', cli: ['companies create'] },
	{ id: 'get_profile', state: 'live', path: '', effect: 'read', route: { registry: 'profileGet' }, mcp: 'corpbook_get_profile', cli: ['whoami'] },
	{ id: 'submit_feedback', state: 'live', path: '', effect: 'write', route: { registry: 'feedbackCreate' }, mcp: 'corpbook_submit_feedback', cli: ['feedback submit'] },
	{ id: 'list_feedback', state: 'live', path: '', effect: 'read', route: { registry: 'feedbackList' }, mcp: 'corpbook_list_feedback', cli: ['feedback list'] },
	{ id: 'comment_on_feedback', state: 'live', path: '', effect: 'write', route: { registry: 'feedbackCommentCreate' }, mcp: 'corpbook_comment_on_feedback', cli: ['feedback comment'] },
	{ id: 'list_feedback_comments', state: 'live', path: '', effect: 'read', route: { registry: 'feedbackCommentList' }, mcp: 'corpbook_list_feedback_comments', cli: ['feedback comments'] },
	{ id: 'get_statute_defaults', state: 'live', path: '', effect: 'read', route: { registry: 'statuteDefaultsGet' }, mcp: 'corpbook_get_statute_defaults', cli: ['reference statute-defaults'] },
	{
		id: 'get_jurisdiction_address_requirements',
		state: 'live',
		path: '',
		effect: 'read',
		route: { registry: 'jurisdictionAddressRequirementsGet' },
		mcp: 'corpbook_get_jurisdiction_address_requirements',
		cli: ['reference address-requirements'],
	},
	// The CLI's own configuration. Each sends no request, so each reads by effect: the effect classifies the API request.
	{ id: 'config_path', state: 'live', path: '', effect: 'read', route: null, mcp: null, cli: ['config path'] },
	{ id: 'config_show', state: 'live', path: '', effect: 'read', route: null, mcp: null, cli: ['config show'] },
	{ id: 'config_set', state: 'live', path: '', effect: 'read', route: null, mcp: null, cli: ['config set'] },
	{ id: 'status', state: 'stub', path: '', effect: 'read', route: null, mcp: null, cli: ['status'] },
	{ id: 'login', state: 'reserved', path: '', effect: 'write', awaits: 'login-command' },

	// ── Overview ────────────────────────────────────────────────────────────
	{ id: 'get_company', state: 'live', path: 'overview', effect: 'read', route: { registry: 'companyGet' }, mcp: 'corpbook_get_company', cli: ['overview show'] },
	{ id: 'update_company', state: 'live', path: 'overview', effect: 'write', route: { registry: 'companyUpdate' }, mcp: 'corpbook_update_company', cli: ['overview update'] },
	{
		id: 'list_governing_statutes',
		state: 'live',
		path: 'overview',
		effect: 'read',
		route: { registry: 'governingStatutesList' },
		mcp: 'corpbook_list_governing_statutes',
		cli: ['overview statutes'],
	},
	{ id: 'get_company_setup', state: 'live', path: 'overview', effect: 'read', route: { registry: 'companySetupGet' }, mcp: 'corpbook_get_company_setup', cli: ['overview setup'] },

	// ── People: directors ───────────────────────────────────────────────────
	{ id: 'list_directors', state: 'live', path: 'people.directors', effect: 'read', route: { registry: 'directorList' }, mcp: 'corpbook_list_directors', cli: ['people directors list'] },
	{
		id: 'list_deleted_directors',
		state: 'live',
		path: 'people.directors',
		effect: 'read',
		route: { registry: 'directorDeletedList' },
		mcp: 'corpbook_list_deleted_directors',
		cli: ['people directors deleted'],
	},
	{ id: 'create_director', state: 'live', path: 'people.directors', effect: 'write', route: { registry: 'directorCreate' }, mcp: 'corpbook_create_director', cli: ['people directors add'] },
	{
		id: 'list_director_history',
		state: 'live',
		path: 'people.directors',
		effect: 'read',
		route: { registry: 'directorEventList' },
		mcp: 'corpbook_list_director_history',
		cli: ['people directors history'],
	},
	{ id: 'resign_director', state: 'live', path: 'people.directors', effect: 'write', route: { registry: 'directorResign' }, mcp: 'corpbook_resign_director', cli: ['people directors resign'] },
	{
		id: 'correct_director_date',
		state: 'live',
		path: 'people.directors',
		effect: 'write',
		route: { registry: 'directorCorrection' },
		mcp: 'corpbook_correct_director_date',
		cli: ['people directors correct'],
	},
	// The undo adds an entry to the history and deletes nothing, so it is a write. The undo of the appointment removes the
	// director from the register, and a restore brings the director back.
	{
		id: 'undo_director_entry',
		state: 'live',
		path: 'people.directors',
		effect: 'write',
		route: { registry: 'directorRetraction' },
		mcp: 'corpbook_undo_director_entry',
		cli: ['people directors undo'],
	},
	{ id: 'restore_director', state: 'live', path: 'people.directors', effect: 'write', route: { registry: 'directorRestore' }, mcp: 'corpbook_restore_director', cli: ['people directors restore'] },

	// ── People: officers ────────────────────────────────────────────────────
	{ id: 'list_officers', state: 'live', path: 'people.officers', effect: 'read', route: { registry: 'officerList' }, mcp: 'corpbook_list_officers', cli: ['people officers list'] },
	{
		id: 'create_officer',
		state: 'live',
		path: 'people.officers',
		effect: 'write',
		route: { registry: 'officerCreate' },
		mcp: 'corpbook_create_officer',
		cli: ['people officers add-existing', 'people officers add-new'],
	},
	{ id: 'resign_officer', state: 'live', path: 'people.officers', effect: 'write', route: { registry: 'officerResign' }, mcp: 'corpbook_resign_officer', cli: ['people officers resign'] },
	{ id: 'update_officer', state: 'live', path: 'people.officers', effect: 'write', route: { registry: 'officerCorrection' }, mcp: 'corpbook_update_officer', cli: ['people officers update'] },

	// ── People: shareholders, for a company with share capital ──────────────
	{
		id: 'list_shareholders',
		state: 'live',
		path: 'people.shareholders',
		effect: 'read',
		condition: PEOPLE_SHAREHOLDERS,
		route: { registry: 'shareholderList' },
		mcp: 'corpbook_list_shareholders',
		cli: ['people shareholders list'],
	},
	{
		id: 'get_shareholder',
		state: 'live',
		path: 'people.shareholders',
		effect: 'read',
		condition: PEOPLE_SHAREHOLDERS,
		route: { registry: 'shareholderGet' },
		mcp: 'corpbook_get_shareholder',
		cli: ['people shareholders get'],
	},
	{
		id: 'create_shareholder',
		state: 'live',
		path: 'people.shareholders',
		effect: 'write',
		condition: PEOPLE_SHAREHOLDERS,
		route: { registry: 'shareholderCreate' },
		mcp: 'corpbook_create_shareholder',
		cli: ['people shareholders create'],
	},

	// ── People: members, for a company without share capital ────────────────
	{
		id: 'list_members',
		state: 'live',
		path: 'people.members',
		effect: 'read',
		condition: PEOPLE_MEMBERS,
		route: { registry: 'memberList' },
		mcp: 'corpbook_list_members',
		cli: ['people members list'],
	},
	{ id: 'create_member', state: 'live', path: 'people.members', effect: 'write', condition: PEOPLE_MEMBERS, route: { registry: 'memberCreate' }, mcp: 'corpbook_create_member', cli: ['people members add'] },
	{ id: 'update_member', state: 'live', path: 'people.members', effect: 'write', condition: PEOPLE_MEMBERS, route: { registry: 'memberUpdate' }, mcp: 'corpbook_update_member', cli: ['people members cease'] },
	// The classes of the member register (migration 000331): defined once, assigned on admission. No delete: a class retires.
	{
		id: 'list_membership_classes',
		state: 'live',
		path: 'people.members',
		effect: 'read',
		condition: PEOPLE_MEMBERS,
		route: { registry: 'membershipClassList' },
		mcp: 'corpbook_list_membership_classes',
		cli: ['people members classes list'],
	},
	{
		id: 'create_membership_class',
		state: 'live',
		path: 'people.members',
		effect: 'write',
		condition: PEOPLE_MEMBERS,
		route: { registry: 'membershipClassCreate' },
		mcp: 'corpbook_create_membership_class',
		cli: ['people members classes add'],
	},
	{
		id: 'update_membership_class',
		state: 'live',
		path: 'people.members',
		effect: 'write',
		condition: PEOPLE_MEMBERS,
		route: { registry: 'membershipClassUpdate' },
		mcp: 'corpbook_update_membership_class',
		cli: ['people members classes update'],
	},

	// ── People: individuals — a person, their addresses, and the office addresses ─
	{ id: 'list_people', state: 'live', path: 'people.individuals', effect: 'read', route: { registry: 'personList' }, mcp: 'corpbook_list_people', cli: ['people individuals list'] },
	{ id: 'get_person', state: 'live', path: 'people.individuals', effect: 'read', route: { registry: 'personGet' }, mcp: 'corpbook_get_person', cli: ['people individuals show'] },
	{ id: 'update_person', state: 'live', path: 'people.individuals', effect: 'write', route: { registry: 'personUpdate' }, mcp: 'corpbook_update_person', cli: ['people individuals update'] },
	{
		id: 'list_addresses',
		state: 'live',
		path: 'people.individuals',
		effect: 'read',
		route: { registry: 'addressList' },
		mcp: 'corpbook_list_addresses',
		cli: ['people individuals addresses list'],
	},
	{ id: 'create_address', state: 'live', path: 'people.individuals', effect: 'write', route: { registry: 'addressCreate' }, mcp: 'corpbook_create_address', cli: ['people individuals addresses create'] },
	{ id: 'update_address', state: 'live', path: 'people.individuals', effect: 'write', route: { registry: 'addressUpdate' }, mcp: 'corpbook_update_address', cli: ['people individuals addresses update'] },
	{
		id: 'update_person_address_assignments',
		state: 'live',
		path: 'people.individuals',
		effect: 'write',
		route: { registry: 'personAddressAssignments' },
		mcp: 'corpbook_update_person_address_assignments',
		cli: ['people individuals addresses assign'],
	},
	{
		id: 'assign_company_office_addresses',
		state: 'live',
		path: 'people.individuals',
		effect: 'write',
		route: { registry: 'companyAddressAssignments' },
		mcp: 'corpbook_assign_company_office_addresses',
		cli: ['people individuals addresses assign-office'],
	},

	// ── Shares, for a company with share capital ────────────────────────────
	{ id: 'list_shares', state: 'live', path: 'shares', effect: 'read', condition: SHARES, route: { registry: 'shareList' }, mcp: 'corpbook_list_shares', cli: ['shares list'] },
	{ id: 'issue_shares', state: 'live', path: 'shares', effect: 'write', condition: SHARES, route: { registry: 'shareIssue' }, mcp: 'corpbook_issue_shares', cli: ['shares issue'] },
	{ id: 'transfer_shares', state: 'live', path: 'shares', effect: 'write', condition: SHARES, route: { registry: 'shareTransfer' }, mcp: 'corpbook_transfer_shares', cli: ['shares transfer'] },
	{ id: 'redeem_shares', state: 'live', path: 'shares', effect: 'write', condition: SHARES, route: { registry: 'shareRedeem' }, mcp: 'corpbook_redeem_shares', cli: ['shares redeem'] },
	{
		id: 'list_share_classes',
		state: 'live',
		path: 'shares',
		effect: 'read',
		condition: SHARES,
		route: { registry: 'shareClassList' },
		mcp: 'corpbook_list_share_classes',
		cli: ['shares classes list'],
	},
	{ id: 'create_share_class', state: 'live', path: 'shares', effect: 'write', condition: SHARES, route: { registry: 'shareClassCreate' }, mcp: 'corpbook_create_share_class', cli: ['shares classes create'] },
	{ id: 'update_share_class', state: 'live', path: 'shares', effect: 'write', condition: SHARES, route: { registry: 'shareClassUpdate' }, mcp: 'corpbook_update_share_class', cli: ['shares classes update'] },

	// ── Governance: meetings ────────────────────────────────────────────────
	{ id: 'list_meetings', state: 'live', path: 'governance.meetings', effect: 'read', route: { registry: 'meetingList' }, mcp: 'corpbook_list_meetings', cli: ['governance meetings list'] },
	{
		id: 'get_meeting',
		state: 'live',
		path: 'governance.meetings',
		effect: 'read',
		route: { registry: 'meetingGet' },
		mcp: 'corpbook_get_meeting',
		cli: ['governance meetings get'],
	},
	{ id: 'create_meeting', state: 'live', path: 'governance.meetings', effect: 'write', route: { registry: 'meetingCreate' }, mcp: 'corpbook_create_meeting', cli: ['governance meetings create'] },
	{ id: 'update_meeting', state: 'live', path: 'governance.meetings', effect: 'write', route: { registry: 'meetingUpdate' }, mcp: 'corpbook_update_meeting', cli: ['governance meetings update'] },
	{
		id: 'set_meeting_agenda',
		state: 'live',
		path: 'governance.meetings',
		effect: 'write',
		route: { registry: 'meetingAgendaSave' },
		mcp: 'corpbook_set_meeting_agenda',
		cli: ['governance meetings set-agenda'],
	},
	{
		id: 'list_meeting_attendees',
		state: 'live',
		path: 'governance.meetings',
		effect: 'read',
		route: { registry: 'meetingAttendeeList' },
		mcp: 'corpbook_list_meeting_attendees',
		cli: ['governance meetings attendees'],
	},
	{
		id: 'add_meeting_attendee',
		state: 'live',
		path: 'governance.meetings',
		effect: 'write',
		route: { registry: 'meetingAttendeeAdd' },
		mcp: 'corpbook_add_meeting_attendee',
		cli: ['governance meetings add-attendee'],
	},
	{ id: 'update_meeting_attendee', state: 'live', path: 'governance.meetings', effect: 'write', route: { registry: 'meetingAttendeeUpdate' }, mcp: 'corpbook_update_meeting_attendee', cli: [] },
	{
		id: 'remove_meeting_attendee',
		state: 'live',
		path: 'governance.meetings',
		effect: 'destructive',
		route: { registry: 'meetingAttendeeRemove' },
		mcp: 'corpbook_remove_meeting_attendee',
		cli: ['governance meetings remove-attendee'],
	},
	{
		id: 'list_meeting_notice_candidates',
		state: 'live',
		path: 'governance.meetings',
		effect: 'read',
		route: { registry: 'meetingNoticeCandidateList' },
		mcp: 'corpbook_list_meeting_notice_candidates',
		cli: ['governance meetings notice-candidates'],
	},
	{
		id: 'list_meeting_notices',
		state: 'live',
		path: 'governance.meetings',
		effect: 'read',
		route: { registry: 'meetingNoticeList' },
		mcp: 'corpbook_list_meeting_notices',
		cli: ['governance meetings notices'],
	},
	{
		id: 'send_meeting_notice',
		state: 'live',
		path: 'governance.meetings',
		effect: 'write',
		route: { registry: 'meetingNoticeSend' },
		mcp: 'corpbook_send_meeting_notice',
		cli: ['governance meetings issue-notice'],
	},

	// ── Governance: resolutions ─────────────────────────────────────────────
	// The list reads the documents route with the three resolution types as a repeated `doc_type`.
	{
		id: 'list_resolutions',
		state: 'live',
		path: 'governance.resolutions',
		effect: 'read',
		route: { registry: 'documentList' },
		mcp: 'corpbook_list_resolutions',
		cli: ['governance resolutions list'],
	},
	// Composition waits on a server-side endpoint, so each name is held.
	{ id: 'create_resolution', state: 'reserved', path: 'governance.resolutions', effect: 'write', awaits: 'resolution-composition-endpoint' },
	{ id: 'show_resolution', state: 'reserved', path: 'governance.resolutions', effect: 'read', awaits: 'resolution-composition-endpoint' },
	{ id: 'add_resolution_clause', state: 'reserved', path: 'governance.resolutions', effect: 'write', awaits: 'resolution-composition-endpoint' },
	{ id: 'remove_resolution_clause', state: 'reserved', path: 'governance.resolutions', effect: 'write', awaits: 'resolution-composition-endpoint' },
	{ id: 'move_resolution_clause', state: 'reserved', path: 'governance.resolutions', effect: 'write', awaits: 'resolution-composition-endpoint' },

	// ── Governance: templates ───────────────────────────────────────────────
	{
		id: 'list_governance_actions',
		state: 'live',
		path: 'governance.templates',
		effect: 'read',
		route: { registry: 'governanceActionList' },
		mcp: 'corpbook_list_governance_actions',
		cli: ['governance templates actions'],
	},
	{
		id: 'create_governance_action',
		state: 'live',
		path: 'governance.templates',
		effect: 'write',
		route: { registry: 'governanceActionCreate' },
		mcp: 'corpbook_create_governance_action',
		cli: ['governance templates create-action'],
	},
	{ id: 'update_governance_action', state: 'live', path: 'governance.templates', effect: 'write', route: { registry: 'governanceActionUpdate' }, mcp: 'corpbook_update_governance_action', cli: [] },
	{
		id: 'list_resolution_templates',
		state: 'live',
		path: 'governance.templates',
		effect: 'read',
		route: { registry: 'resolutionTemplateList' },
		mcp: 'corpbook_list_resolution_templates',
		cli: ['governance templates resolution'],
	},
	{ id: 'create_resolution_template', state: 'live', path: 'governance.templates', effect: 'write', route: { registry: 'resolutionTemplateCreate' }, mcp: 'corpbook_create_resolution_template', cli: [] },
	{ id: 'update_resolution_template', state: 'live', path: 'governance.templates', effect: 'write', route: { registry: 'resolutionTemplateUpdate' }, mcp: 'corpbook_update_resolution_template', cli: [] },
	{
		id: 'list_agenda_templates',
		state: 'live',
		path: 'governance.templates',
		effect: 'read',
		route: { registry: 'agendaTemplateList' },
		mcp: 'corpbook_list_agenda_templates',
		cli: ['governance templates agenda'],
	},
	{
		id: 'create_agenda_template',
		state: 'live',
		path: 'governance.templates',
		effect: 'write',
		route: { registry: 'agendaTemplateCreate' },
		mcp: 'corpbook_create_agenda_template',
		cli: ['governance templates create-agenda'],
	},
	{ id: 'update_agenda_template', state: 'live', path: 'governance.templates', effect: 'write', route: { registry: 'agendaTemplateUpdate' }, mcp: 'corpbook_update_agenda_template', cli: [] },
	{
		id: 'list_procedural_items',
		state: 'live',
		path: 'governance.templates',
		effect: 'read',
		route: { registry: 'proceduralItemList' },
		mcp: 'corpbook_list_procedural_items',
		cli: [],
	},
	{ id: 'create_procedural_item', state: 'live', path: 'governance.templates', effect: 'write', route: { registry: 'proceduralItemCreate' }, mcp: 'corpbook_create_procedural_item', cli: [] },
	{ id: 'update_procedural_item', state: 'live', path: 'governance.templates', effect: 'write', route: { registry: 'proceduralItemUpdate' }, mcp: 'corpbook_update_procedural_item', cli: [] },
	{
		id: 'list_required_agenda_items',
		state: 'live',
		path: 'governance.templates',
		effect: 'read',
		route: { registry: 'requiredAgendaItemList' },
		mcp: 'corpbook_list_required_agenda_items',
		cli: ['governance templates required-items'],
	},

	// ── Governance: approvals ───────────────────────────────────────────────
	{
		id: 'link_record_approval',
		state: 'live',
		path: 'governance.approvals',
		effect: 'write',
		route: { registry: 'recordApprovalLink' },
		mcp: 'corpbook_link_record_approval',
		cli: ['governance approvals link'],
	},
	// The route gates DELETE to a user session. Live when the access control plan opens it to a key; human_only if it stays session-only.
	{
		id: 'unlink_record_approval',
		state: 'reserved',
		path: 'governance.approvals',
		effect: 'destructive',
		route: { method: 'DELETE', routeId: '/api/companies/[id]/record-approvals' },
	},

	// ── Documents ───────────────────────────────────────────────────────────
	{ id: 'list_documents', state: 'live', path: 'documents', effect: 'read', route: { registry: 'documentList' }, mcp: 'corpbook_list_documents', cli: ['documents list'] },
	{ id: 'get_document', state: 'live', path: 'documents', effect: 'read', route: { registry: 'documentGet' }, mcp: 'corpbook_get_document', cli: ['documents get'] },
	{
		id: 'create_authored_document',
		state: 'live',
		path: 'documents',
		effect: 'write',
		route: { registry: 'documentCreate' },
		mcp: 'corpbook_create_authored_document',
		cli: ['documents create'],
	},
	{ id: 'upload_document', state: 'live', path: 'documents', effect: 'write', route: { registry: 'documentUpload' }, mcp: null, cli: ['documents upload'] },
	{ id: 'update_document', state: 'live', path: 'documents', effect: 'write', route: { registry: 'documentUpdate' }, mcp: 'corpbook_update_document', cli: ['documents update'] },
	{
		id: 'list_document_versions',
		state: 'live',
		path: 'documents',
		effect: 'read',
		route: { registry: 'documentVersionList' },
		mcp: 'corpbook_list_document_versions',
		cli: ['documents versions'],
	},
	{
		id: 'get_document_version',
		state: 'live',
		path: 'documents',
		effect: 'read',
		route: { registry: 'documentVersionGet' },
		mcp: 'corpbook_get_document_version',
		cli: ['documents version'],
	},
	{
		id: 'list_document_files',
		state: 'live',
		path: 'documents',
		effect: 'read',
		route: { registry: 'documentFileList' },
		mcp: 'corpbook_list_document_files',
		cli: ['documents files'],
	},
	{
		id: 'get_document_file',
		state: 'live',
		path: 'documents',
		effect: 'read',
		route: { registry: 'documentFileGet' },
		mcp: 'corpbook_get_document_file',
		cli: [],
	},
	{ id: 'attach_document_file', state: 'live', path: 'documents', effect: 'write', route: { registry: 'documentFileAttach' }, mcp: null, cli: ['documents attach'] },
	{
		id: 'download_document_file',
		state: 'live',
		path: 'documents',
		effect: 'read',
		route: { registry: 'documentFileDownload' },
		mcp: 'corpbook_download_document_file',
		cli: ['documents download'],
	},
	{ id: 'list_tags', state: 'live', path: 'documents', effect: 'read', route: { registry: 'tagList' }, mcp: 'corpbook_list_tags', cli: ['documents tags list'] },
	{ id: 'create_tag', state: 'live', path: 'documents', effect: 'write', route: { registry: 'tagCreate' }, mcp: 'corpbook_create_tag', cli: ['documents tags create'] },
	{ id: 'update_tag', state: 'live', path: 'documents', effect: 'write', route: { registry: 'tagUpdate' }, mcp: 'corpbook_update_tag', cli: ['documents tags rename'] },
	{ id: 'assign_document_tag', state: 'live', path: 'documents', effect: 'write', route: { registry: 'documentTagAssign' }, mcp: 'corpbook_assign_document_tag', cli: ['documents tag'] },

	// ── Data Room: the CLI alone today ──────────────────────────────────────
	{
		id: 'list_data_room_packages',
		state: 'live',
		path: 'data-room',
		effect: 'read',
		route: { registry: 'dataRoomPackageList' },
		mcp: null,
		cli: ['data-room packages list'],
	},
	{
		id: 'get_data_room_package',
		state: 'live',
		path: 'data-room',
		effect: 'read',
		route: { registry: 'dataRoomPackageGet' },
		mcp: null,
		cli: ['data-room packages show'],
	},
	{ id: 'create_data_room_package', state: 'live', path: 'data-room', effect: 'write', route: { registry: 'dataRoomPackageCreate' }, mcp: null, cli: ['data-room packages create'] },
	{ id: 'add_data_room_document', state: 'live', path: 'data-room', effect: 'write', route: { registry: 'dataRoomDocumentAdd' }, mcp: null, cli: ['data-room documents add'] },
	{ id: 'add_data_room_export', state: 'live', path: 'data-room', effect: 'write', route: { registry: 'dataRoomExportAdd' }, mcp: null, cli: ['data-room exports add'] },
	{ id: 'add_data_room_record_view', state: 'live', path: 'data-room', effect: 'write', route: { registry: 'dataRoomRecordViewAdd' }, mcp: null, cli: ['data-room record-views add'] },

	// ── Beneficial ownership, for a company that keeps the register ─────────
	{
		id: 'create_transparency_entry',
		state: 'live',
		path: 'beneficial-ownership',
		effect: 'write',
		condition: REGISTER,
		route: { registry: 'transparencyEntryCreate' },
		mcp: 'corpbook_create_transparency_entry',
		cli: ['beneficial-ownership add'],
	},
	{
		id: 'update_transparency_entry',
		state: 'live',
		path: 'beneficial-ownership',
		effect: 'write',
		condition: REGISTER,
		route: { registry: 'transparencyEntryUpdate' },
		mcp: 'corpbook_update_transparency_entry',
		cli: ['beneficial-ownership update'],
	},
	{
		id: 'send_transparency_questionnaire',
		state: 'live',
		path: 'beneficial-ownership',
		effect: 'write',
		condition: REGISTER,
		route: { registry: 'transparencyQuestionnaireSend' },
		mcp: 'corpbook_send_transparency_questionnaire',
		cli: ['beneficial-ownership send-questionnaire'],
	},
	{
		id: 'resend_transparency_questionnaire',
		state: 'live',
		path: 'beneficial-ownership',
		effect: 'write',
		condition: REGISTER,
		route: { registry: 'transparencyQuestionnaireResend' },
		mcp: 'corpbook_resend_transparency_questionnaire',
		cli: ['beneficial-ownership resend-questionnaire'],
	},
	{
		id: 'list_transparency_entries',
		state: 'live',
		path: 'beneficial-ownership',
		effect: 'read',
		condition: REGISTER,
		route: { registry: 'transparencyRegisterGet' },
		mcp: 'corpbook_list_transparency_entries',
		cli: ['beneficial-ownership list'],
	},

	// ── Compliance ──────────────────────────────────────────────────────────
	{
		id: 'list_compliance_contacts',
		state: 'live',
		path: 'compliance',
		effect: 'read',
		route: { registry: 'complianceContactList' },
		mcp: 'corpbook_list_compliance_contacts',
		cli: ['compliance recipients list'],
	},
	{
		id: 'create_compliance_contact',
		state: 'live',
		path: 'compliance',
		effect: 'write',
		route: { registry: 'complianceContactCreate' },
		mcp: 'corpbook_create_compliance_contact',
		cli: ['compliance recipients add'],
	},
	{
		id: 'update_compliance_contact',
		state: 'live',
		path: 'compliance',
		effect: 'write',
		route: { registry: 'complianceContactUpdate' },
		mcp: 'corpbook_update_compliance_contact',
		cli: ['compliance recipients update'],
	},
	// The deactivating branch of the same PATCH is session-only today. An API key deactivates under `compliance.archive` once the access control plan lands.
	{
		id: 'deactivate_compliance_contact',
		state: 'reserved',
		path: 'compliance',
		effect: 'destructive',
		route: { registry: 'complianceContactUpdate' },
		branch: 'a patch with is_active false (the soft delete) calls requireUserSession',
	},
	{
		id: 'list_agm_history',
		state: 'live',
		path: 'compliance',
		effect: 'read',
		route: { registry: 'agmHistoryList' },
		mcp: 'corpbook_list_agm_history',
		cli: ['compliance agm-history list'],
	},
	{ id: 'create_agm_history', state: 'live', path: 'compliance', effect: 'write', route: { registry: 'agmHistoryCreate' }, mcp: 'corpbook_create_agm_history', cli: ['compliance agm-history add'] },
	{ id: 'update_agm_history', state: 'live', path: 'compliance', effect: 'write', route: { registry: 'agmHistoryUpdate' }, mcp: 'corpbook_update_agm_history', cli: [] },
	{ id: 'get_reminders', state: 'live', path: 'compliance', effect: 'read', route: { registry: 'reminderList' }, mcp: 'corpbook_get_reminders', cli: ['compliance reminders list'] },
	{ id: 'complete_reminder', state: 'live', path: 'compliance', effect: 'write', route: { registry: 'reminderComplete' }, mcp: 'corpbook_complete_reminder', cli: ['compliance reminders complete'] },
	{
		id: 'update_reminder_completion',
		state: 'live',
		path: 'compliance',
		effect: 'write',
		route: { registry: 'reminderCompletionUpdate' },
		mcp: 'corpbook_update_reminder_completion',
		cli: ['compliance reminders update-completion'],
	},
	{ id: 'dismiss_reminder', state: 'live', path: 'compliance', effect: 'write', route: { registry: 'reminderDismiss' }, mcp: 'corpbook_dismiss_reminder', cli: ['compliance reminders dismiss'] },
	{ id: 'snooze_reminder', state: 'live', path: 'compliance', effect: 'write', route: { registry: 'reminderSnooze' }, mcp: 'corpbook_snooze_reminder', cli: ['compliance reminders snooze'] },
	{
		id: 'get_reminder_preferences',
		state: 'live',
		path: 'compliance',
		effect: 'read',
		route: { registry: 'reminderPreferencesGet' },
		mcp: 'corpbook_get_reminder_preferences',
		cli: ['compliance reminders preferences'],
	},
	{
		id: 'update_reminder_preferences',
		state: 'live',
		path: 'compliance',
		effect: 'write',
		route: { registry: 'reminderPreferencesUpdate' },
		mcp: 'corpbook_update_reminder_preferences',
		cli: ['compliance reminders set-preferences'],
	},

	// ── Settings ────────────────────────────────────────────────────────────
	{
		id: 'list_pending_changes',
		state: 'live',
		path: 'settings',
		effect: 'read',
		route: { registry: 'pendingChangeList' },
		mcp: 'corpbook_list_pending_changes',
		cli: ['settings pending-changes list'],
	},
	{ id: 'list_company_access', state: 'live', path: 'settings', effect: 'read', route: { registry: 'companyAccessList' }, mcp: 'corpbook_list_company_access', cli: ['settings access list'] },
	// The authorization changes a person performs in the web app.
	{
		id: 'issue_api_key',
		state: 'human_only',
		path: 'settings',
		effect: 'write',
		route: { method: 'POST', routeId: '/api/companies/[id]/keys' },
		web: KEYS_PAGE,
		description: 'Issue an API key for this company. A person does this in the web app, with a fresh sign-in.',
	},
	{
		id: 'invite_member',
		state: 'human_only',
		path: 'settings',
		effect: 'write',
		route: { method: 'POST', routeId: '/api/companies/[id]/invites' },
		web: ACCESS_PAGE,
		description: 'Invite a person to this company. A person sends the invitation in the web app.',
	},
	{
		id: 'update_member_access',
		state: 'human_only',
		path: 'settings',
		effect: 'write',
		route: { method: 'PATCH', routeId: '/api/companies/[id]/access/[userId]' },
		web: ACCESS_PAGE,
		description: "Change a member's role in this company. A person makes the change in the web app.",
	},
	{
		id: 'revoke_api_key',
		state: 'human_only',
		path: 'settings',
		effect: 'destructive',
		route: { method: 'DELETE', routeId: '/api/companies/[id]/keys/[keyId]' },
		web: KEYS_PAGE,
		description: 'Revoke an API key for this company. A person revokes it in the web app.',
	},
	{
		id: 'set_company_delegation_cap',
		state: 'human_only',
		path: 'settings',
		effect: 'write',
		route: { method: 'PUT', routeId: '/api/companies/[id]/delegation-cap' },
		web: KEYS_PAGE,
		description: 'Set what API keys and AI connections may do in this company. A person does this in the web app, and letting them send needs a fresh sign-in.',
	},
	{
		id: 'set_member_delegation_cap',
		state: 'human_only',
		path: 'settings',
		effect: 'write',
		route: { method: 'PUT', routeId: '/api/companies/[id]/access/[userId]/delegation-cap' },
		web: PERSON_PAGE,
		description: "Set what one member's API keys and AI connections may do in this company. A person does this in the web app, and letting them send needs a fresh sign-in.",
	},
	{
		id: 'revoke_invite',
		state: 'human_only',
		path: 'settings',
		effect: 'destructive',
		route: { method: 'DELETE', routeId: '/api/companies/[id]/invites/[inviteId]' },
		web: ACCESS_PAGE,
		description: 'Revoke a pending invitation to this company. A person revokes it in the web app.',
	},
	{
		id: 'end_member_access',
		state: 'human_only',
		path: 'settings',
		effect: 'destructive',
		route: { method: 'DELETE', routeId: '/api/companies/[id]/access/[userId]' },
		web: ACCESS_PAGE,
		description: "End a member's access to this company. A person removes the member in the web app.",
	},
	{
		id: 'transfer_account_principal',
		state: 'human_only',
		path: 'settings',
		effect: 'write',
		route: { method: 'POST', routeId: '/api/companies/[id]/account-principal/transfer' },
		web: DANGER_PAGE,
		description: 'Make another member the account principal of this company. The account principal does this in the web app, with a fresh sign-in.',
	},
];

/** The entry with this id, or `undefined`. */
export function entryById(id: string): TreeEntry | undefined {
	return DISCLOSURE_TREE.find((entry) => entry.id === id);
}

// ---------------------------------------------------------------------------
// Missing bindings, each a stated absence
// ---------------------------------------------------------------------------

/**
 * A callable entry with no binding on one surface. `by-design`: the operation
 * belongs to that surface alone. `gap`: the other surface carries it and this
 * one does not yet.
 */
export type BindingException = {
	readonly id: string;
	readonly surface: 'mcp' | 'cli';
	readonly kind: 'by-design' | 'gap';
	readonly reason: string;
};

const CLI_CONFIGURATION = 'The command configures or describes the CLI itself; the MCP server has its own configuration.';
const DATA_ROOM_ON_CLI = 'The MCP server has no Data Room tool yet; the CLI carries the Data Room commands.';
const NO_CLI_COMMAND = 'The CLI has no command for this operation yet; the MCP server carries it.';

export const BINDING_EXCEPTIONS: readonly BindingException[] = [
	{ id: 'config_path', surface: 'mcp', kind: 'by-design', reason: CLI_CONFIGURATION },
	{ id: 'config_show', surface: 'mcp', kind: 'by-design', reason: CLI_CONFIGURATION },
	{ id: 'config_set', surface: 'mcp', kind: 'by-design', reason: CLI_CONFIGURATION },
	{ id: 'status', surface: 'mcp', kind: 'by-design', reason: 'The stub orients a CLI session; the MCP server orients through its instructions and level 0.' },
	{ id: 'update_meeting_attendee', surface: 'cli', kind: 'gap', reason: 'The CLI lists, adds and removes attendees, and has no command that updates one.' },
	{ id: 'update_governance_action', surface: 'cli', kind: 'gap', reason: NO_CLI_COMMAND },
	{ id: 'create_resolution_template', surface: 'cli', kind: 'gap', reason: NO_CLI_COMMAND },
	{ id: 'update_resolution_template', surface: 'cli', kind: 'gap', reason: NO_CLI_COMMAND },
	{ id: 'update_agenda_template', surface: 'cli', kind: 'gap', reason: NO_CLI_COMMAND },
	{ id: 'list_procedural_items', surface: 'cli', kind: 'gap', reason: 'The CLI has no procedural item command.' },
	{ id: 'create_procedural_item', surface: 'cli', kind: 'gap', reason: 'The CLI has no procedural item command.' },
	{ id: 'update_procedural_item', surface: 'cli', kind: 'gap', reason: 'The CLI has no procedural item command.' },
	{ id: 'get_document_file', surface: 'cli', kind: 'gap', reason: "The CLI lists a document's files and downloads one, and has no command that reads one file's record." },
	{ id: 'update_agm_history', surface: 'cli', kind: 'gap', reason: 'The CLI lists and adds AGM history entries, and has no command that updates one.' },
	{ id: 'upload_document', surface: 'mcp', kind: 'gap', reason: 'The MCP server creates an authored document and has no tool that uploads file bytes.' },
	{ id: 'attach_document_file', surface: 'mcp', kind: 'gap', reason: 'The MCP server has no tool that uploads file bytes.' },
	{ id: 'list_data_room_packages', surface: 'mcp', kind: 'gap', reason: DATA_ROOM_ON_CLI },
	{ id: 'get_data_room_package', surface: 'mcp', kind: 'gap', reason: DATA_ROOM_ON_CLI },
	{ id: 'create_data_room_package', surface: 'mcp', kind: 'gap', reason: DATA_ROOM_ON_CLI },
	{ id: 'add_data_room_document', surface: 'mcp', kind: 'gap', reason: DATA_ROOM_ON_CLI },
	{ id: 'add_data_room_export', surface: 'mcp', kind: 'gap', reason: DATA_ROOM_ON_CLI },
	{ id: 'add_data_room_record_view', surface: 'mcp', kind: 'gap', reason: DATA_ROOM_ON_CLI },
];
