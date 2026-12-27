/**
 * The read-route registry: for each GET route a CLI command calls, the SvelteKit
 * route id, the schema of the query the route reads, and the schema of the
 * payload it answers.
 *
 * A `query` is strict and states which parameters the route requires (D7). A
 * `response` states what an API key receives (D6), accepts unknown keys, and
 * returns its input's own values. The literal `'binary'` marks a route that
 * answers file bytes, not an envelope. The disclosure tree names a read entry
 * by its key here, as it names a write entry by its key in `write-routes.ts`.
 * The app holds every entry against the route's real handler.
 */
import { z } from 'zod';
import { addressListResponse } from './address.js';
import { deletedDirectorListResponse, directorEventListResponse, directorListResponse } from './directors.js';
import {
	agendaTemplateListQuery,
	agendaTemplateListResponse,
	governanceActionListQuery,
	proceduralItemListQuery,
	proceduralItemListResponse,
	governanceActionListResponse,
	requiredAgendaItemListQuery,
	requiredAgendaItemListResponse,
	resolutionTemplateListQuery,
	resolutionTemplateListResponse,
} from './governance-templates.js';
import {
	meetingAttendeeListQuery,
	meetingAttendeeListResponse,
	meetingGetResponse,
	meetingListQuery,
	meetingListResponse,
	meetingNoticeCandidateListResponse,
	meetingNoticeListResponse,
} from './meetings.js';
import { memberListResponse } from './member-register.js';
import { membershipClassListResponse } from './membership-classes.js';
import { officerListResponse } from './officers.js';
import { personGetResponse, personListResponse } from './people.js';
import { shareClassListResponse } from './share-classes.js';
import { shareListResponse } from './share-transactions.js';
import { shareholderGetResponse, shareholderListResponse } from './shareholders.js';
import { jurisdictionAddressRequirementsResponse } from './address.js';
import { companyDetailResponse, companyListResponse } from './company.js';
import { companySetupResponse } from './company-setup.js';
import { governingStatutesListResponse, statuteDefaultsResponse } from './governing-statutes.js';
import { profileGetResponse } from './profile.js';
import { companyAccessListResponse } from './company-access.js';
import { feedbackCommentListResponse, feedbackListQuery, feedbackListResponse } from './feedback.js';
import { agmHistoryListResponse, complianceContactListResponse, reminderListResponse, reminderPreferencesGetResponse } from './compliance.js';
import { dataRoomPackageGetResponse, dataRoomPackageListResponse } from './data-room.js';
import {
	documentFileDownloadQuery,
	documentFileGetResponse,
	documentFileListResponse,
	documentGetResponse,
	documentListQuery,
	documentListResponse,
	documentVersionGetResponse,
	documentVersionListResponse,
} from './documents.js';
import { pendingChangeListQuery, pendingChangeListResponse } from './pending-changes.js';
import { tagListResponse } from './tags.js';
import { transparencyRegisterQuery, transparencyRegisterResponse } from './transparency.js';

/** The part of a response contract that is a Zod schema; `'binary'` marks a file download. */
export type ReadResponse = z.ZodType | 'binary';

/** The query of a route: a strict object whose keys are the parameters the route reads. */
export type RouteQuery = z.ZodObject<z.core.$ZodLooseShape, z.core.$ZodObjectConfig>;

/** What a client read promises about one route. */
export type ReadContract = {
	readonly method: 'GET';
	/** The SvelteKit route id, e.g. `/api/companies/[id]/directors`. */
	readonly path: string;
	readonly query: RouteQuery;
	readonly response: ReadResponse;
};

/** The query of a route that reads no parameter. */
const NO_QUERY = z.strictObject({});

/**
 * Every read contract the package holds, one for each GET route a CLI command or a hosted MCP tool calls.
 * A route that two commands call has one entry, and the disclosure tree names it from both.
 */
export const READ_CONTRACTS = {
	// Root
	companyList: { method: 'GET', path: '/api/companies', query: NO_QUERY, response: companyListResponse },
	profileGet: { method: 'GET', path: '/api/auth/profile', query: NO_QUERY, response: profileGetResponse },
	feedbackList: { method: 'GET', path: '/api/account/feedback', query: feedbackListQuery, response: feedbackListResponse },
	feedbackCommentList: { method: 'GET', path: '/api/account/feedback/[reportId]/comments', query: NO_QUERY, response: feedbackCommentListResponse },
	statuteDefaultsGet: {
		method: 'GET',
		path: '/api/statute-defaults',
		query: z.strictObject({
			country: z.string().optional(),
			subdivision: z.string().optional(),
			corporation_type: z.string().optional(),
		}),
		response: statuteDefaultsResponse,
	},
	jurisdictionAddressRequirementsGet: {
		method: 'GET',
		path: '/api/jurisdictions/[code]/address-requirements',
		query: NO_QUERY,
		response: jurisdictionAddressRequirementsResponse,
	},
	companyGet: { method: 'GET', path: '/api/companies/[id]', query: NO_QUERY, response: companyDetailResponse },

	// Documents and tags
	documentList: {
		method: 'GET',
		path: '/api/companies/[id]/documents',
		query: documentListQuery,
		response: documentListResponse,
	},
	documentGet: {
		method: 'GET',
		path: '/api/companies/[id]/documents/[docId]',
		query: NO_QUERY,
		response: documentGetResponse,
	},
	documentVersionList: {
		method: 'GET',
		path: '/api/companies/[id]/documents/[docId]/versions',
		query: NO_QUERY,
		response: documentVersionListResponse,
	},
	documentVersionGet: {
		method: 'GET',
		path: '/api/companies/[id]/documents/[docId]/versions/[versionId]',
		query: NO_QUERY,
		response: documentVersionGetResponse,
	},
	documentFileList: {
		method: 'GET',
		path: '/api/companies/[id]/documents/[docId]/files',
		query: NO_QUERY,
		response: documentFileListResponse,
	},
	documentFileGet: {
		method: 'GET',
		path: '/api/companies/[id]/documents/[docId]/files/[fileId]',
		query: NO_QUERY,
		response: documentFileGetResponse,
	},
	documentFileDownload: {
		method: 'GET',
		path: '/api/companies/[id]/documents/[docId]/files/[fileId]/download',
		query: documentFileDownloadQuery,
		response: 'binary',
	},
	tagList: { method: 'GET', path: '/api/companies/[id]/tags', query: NO_QUERY, response: tagListResponse },

	// Data room
	dataRoomPackageList: {
		method: 'GET',
		path: '/api/companies/[id]/data-room/packages',
		query: NO_QUERY,
		response: dataRoomPackageListResponse,
	},
	dataRoomPackageGet: {
		method: 'GET',
		path: '/api/companies/[id]/data-room/packages/[packageId]',
		query: NO_QUERY,
		response: dataRoomPackageGetResponse,
	},

	// Compliance
	complianceContactList: {
		method: 'GET',
		path: '/api/companies/[id]/compliance-contacts',
		query: NO_QUERY,
		response: complianceContactListResponse,
	},
	agmHistoryList: {
		method: 'GET',
		path: '/api/companies/[id]/agm-history',
		query: NO_QUERY,
		response: agmHistoryListResponse,
	},
	reminderList: { method: 'GET', path: '/api/companies/[id]/reminders', query: NO_QUERY, response: reminderListResponse },
	reminderPreferencesGet: {
		method: 'GET',
		path: '/api/companies/[id]/reminder-preferences',
		query: NO_QUERY,
		response: reminderPreferencesGetResponse,
	},

	// Overview and settings
	governingStatutesList: {
		method: 'GET',
		path: '/api/companies/[id]/governing-statutes',
		query: NO_QUERY,
		response: governingStatutesListResponse,
	},
	companySetupGet: { method: 'GET', path: '/api/companies/[id]/setup', query: NO_QUERY, response: companySetupResponse },
	pendingChangeList: {
		method: 'GET',
		path: '/api/companies/[id]/pending-changes',
		query: pendingChangeListQuery,
		response: pendingChangeListResponse,
	},
	companyAccessList: {
		method: 'GET',
		path: '/api/companies/[id]/access',
		query: NO_QUERY,
		response: companyAccessListResponse,
	},

	// People
	directorList: {
		method: 'GET',
		path: '/api/companies/[id]/directors',
		query: z.strictObject({ status: z.enum(['all', 'active', 'inactive']).optional() }),
		response: directorListResponse,
	},
	directorDeletedList: {
		method: 'GET',
		path: '/api/companies/[id]/directors/deleted',
		query: NO_QUERY,
		response: deletedDirectorListResponse,
	},
	directorEventList: {
		method: 'GET',
		path: '/api/companies/[id]/directors/[directorId]/events',
		query: NO_QUERY,
		response: directorEventListResponse,
	},
	officerList: { method: 'GET', path: '/api/companies/[id]/officers', query: NO_QUERY, response: officerListResponse },
	shareholderList: {
		method: 'GET',
		path: '/api/companies/[id]/shareholders',
		query: NO_QUERY,
		response: shareholderListResponse,
	},
	shareholderGet: {
		method: 'GET',
		path: '/api/companies/[id]/shareholders/[shareholderId]',
		query: NO_QUERY,
		response: shareholderGetResponse,
	},
	// The CLI sends `active_only=false` to include ceased memberships and nothing otherwise.
	memberList: {
		method: 'GET',
		path: '/api/companies/[id]/members',
		query: z.strictObject({ active_only: z.enum(['true', 'false']).optional() }),
		response: memberListResponse,
	},
	membershipClassList: {
		method: 'GET',
		path: '/api/companies/[id]/membership-classes',
		query: NO_QUERY,
		response: membershipClassListResponse,
	},
	// `q` selects the search (up to 10 matches, not paginated); `include_roles` and the paging apply to the roster.
	personList: {
		method: 'GET',
		path: '/api/companies/[id]/people',
		query: z.strictObject({
			q: z.string().optional(),
			include_roles: z.enum(['true', 'false']).optional(),
			page: z.number().optional(),
			per_page: z.number().optional(),
		}),
		response: personListResponse,
	},
	personGet: { method: 'GET', path: '/api/companies/[id]/people/[personId]', query: NO_QUERY, response: personGetResponse },
	addressList: { method: 'GET', path: '/api/companies/[id]/addresses', query: NO_QUERY, response: addressListResponse },

	// Shares
	shareList: { method: 'GET', path: '/api/companies/[id]/shares', query: NO_QUERY, response: shareListResponse },
	shareClassList: {
		method: 'GET',
		path: '/api/companies/[id]/share-classes',
		query: NO_QUERY,
		response: shareClassListResponse,
	},

	// Beneficial ownership
	transparencyRegisterGet: {
		method: 'GET',
		path: '/api/companies/[id]/transparency',
		query: transparencyRegisterQuery,
		response: transparencyRegisterResponse,
	},

	// Governance
	meetingList: { method: 'GET', path: '/api/companies/[id]/meetings', query: meetingListQuery, response: meetingListResponse },
	meetingGet: { method: 'GET', path: '/api/companies/[id]/meetings/[meetingId]', query: NO_QUERY, response: meetingGetResponse },
	meetingAttendeeList: {
		method: 'GET',
		path: '/api/companies/[id]/meetings/[meetingId]/attendees',
		query: meetingAttendeeListQuery,
		response: meetingAttendeeListResponse,
	},
	meetingNoticeCandidateList: {
		method: 'GET',
		path: '/api/companies/[id]/meetings/[meetingId]/notices/candidates',
		query: NO_QUERY,
		response: meetingNoticeCandidateListResponse,
	},
	meetingNoticeList: {
		method: 'GET',
		path: '/api/companies/[id]/meetings/[meetingId]/notices',
		query: NO_QUERY,
		response: meetingNoticeListResponse,
	},
	governanceActionList: {
		method: 'GET',
		path: '/api/companies/[id]/governance-actions',
		query: governanceActionListQuery,
		response: governanceActionListResponse,
	},
	resolutionTemplateList: {
		method: 'GET',
		path: '/api/companies/[id]/resolution-templates',
		query: resolutionTemplateListQuery,
		response: resolutionTemplateListResponse,
	},
	agendaTemplateList: {
		method: 'GET',
		path: '/api/companies/[id]/agenda-templates',
		query: agendaTemplateListQuery,
		response: agendaTemplateListResponse,
	},
	proceduralItemList: {
		method: 'GET',
		path: '/api/companies/[id]/procedural-items',
		query: proceduralItemListQuery,
		response: proceduralItemListResponse,
	},
	requiredAgendaItemList: {
		method: 'GET',
		path: '/api/companies/[id]/required-agenda-items',
		query: requiredAgendaItemListQuery,
		response: requiredAgendaItemListResponse,
	},
} as const satisfies Record<string, ReadContract>;

export type ReadContractName = keyof typeof READ_CONTRACTS;
