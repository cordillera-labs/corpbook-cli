/**
 * The write-route registry: for each write contract a client sends, the HTTP
 * method, the SvelteKit route id, the body schema, and the route-policy facts
 * an API key needs. `BODYLESS_WRITES` states the same route facts for each
 * client write that sends no JSON body.
 */
import { z } from 'zod';
import type { RouteQuery } from './read-routes.js';
import {
	addressCreateBody,
	addressCreateResponse,
	addressPatchBody,
	addressUpdateResponse,
	companyAddressAssignmentsBody,
	companyAddressAssignmentsResponse,
	personAddressAssignmentsBody,
	personAddressAssignmentsResponse,
} from './address.js';
import { companyCreateBody, companyCreateResponse, companyUpdateBody, companyUpdateResponse } from './company.js';
import { companySettingsUpdateBody, companySettingsUpdateResponse } from './company-settings.js';
import { feedbackCommentCreateBody, feedbackCommentRow, feedbackCreateBody, feedbackCreateResponse } from './feedback.js';
import {
	agmHistoryCreateBody,
	agmHistoryCreateResponse,
	agmHistoryUpdateBody,
	agmHistoryUpdateResponse,
	complianceContactCreateBody,
	complianceContactCreateResponse,
	complianceContactUpdateBody,
	complianceContactUpdateResponse,
	reminderCompleteResponse,
	reminderCompletionCreateBody,
	reminderCompletionUpdateBody,
	reminderCompletionUpdateResponse,
	reminderDismissResponse,
	reminderPreferencesUpdateBody,
	reminderPreferencesUpdateResponse,
	reminderSnoozeBody,
	reminderSnoozeResponse,
} from './compliance.js';
import { companySetupUpdateResponse, setupPatchBody } from './company-setup.js';
import {
	dataRoomDocumentAddBody,
	dataRoomDocumentAddResponse,
	dataRoomExportAddBody,
	dataRoomExportAddResponse,
	dataRoomPackageCreateBody,
	dataRoomPackageCreateResponse,
	dataRoomRecordViewAddBody,
	dataRoomRecordViewAddResponse,
} from './data-room.js';
import {
	directorCreateBody,
	directorCreateResponse,
	directorRestoreResponse,
	directorCorrectionBody,
	directorEventResponse,
	directorResignBody,
	directorRestoreBody,
	directorRetractionBody,
} from './directors.js';
import {
	documentCreateBody,
	documentCreateResponse,
	documentFileAttachQuery,
	documentFileAttachResponse,
	documentPatchBody,
	documentTagAssignBody,
	documentTagAssignResponse,
	documentUpdateResponse,
	documentUploadQuery,
	documentUploadResponse,
} from './documents.js';
import {
	agendaTemplateCreateBody,
	agendaTemplateCreateResponse,
	agendaTemplatePatchBody,
	agendaTemplateUpdateResponse,
	governanceActionCreateBody,
	governanceActionCreateResponse,
	governanceActionPatchBody,
	governanceActionUpdateResponse,
	proceduralItemCreateBody,
	proceduralItemCreateResponse,
	proceduralItemPatchBody,
	proceduralItemUpdateResponse,
	resolutionTemplateCreateBody,
	resolutionTemplateCreateResponse,
	resolutionTemplatePatchBody,
	resolutionTemplateUpdateResponse,
} from './governance-templates.js';
import {
	attendeeAddBody,
	attendeeUpdateBody,
	meetingAgendaSaveBody,
	meetingAgendaSaveResponse,
	meetingAttendeeAddResponse,
	meetingAttendeeRemoveResponse,
	meetingAttendeeUpdateResponse,
	meetingCreateBody,
	meetingCreateResponse,
	meetingNoticeSendResponse,
	meetingUpdateBody,
	meetingUpdateResponse,
	noticeSendBody,
} from './meetings.js';
import {
	memberCreateResponse,
	memberRegisterEntryCreateBody,
	memberRegisterEntryPatchBody,
	memberUpdateResponse,
} from './member-register.js';
import {
	membershipClassCreateBody,
	membershipClassCreateResponse,
	membershipClassPatchBody,
	membershipClassUpdateResponse,
} from './membership-classes.js';
import {
	officerCorrectionBody,
	officerCorrectionResponse,
	officerCreateBody,
	officerCreateResponse,
	officerResignBody,
	officerResignResponse,
} from './officers.js';
import { personPatchBody, personUpdateResponse } from './people.js';
import { recordApprovalLinkBody, recordApprovalLinkResponse } from './record-approvals.js';
import {
	shareClassCreateBody,
	shareClassCreateResponse,
	shareClassPatchBody,
	shareClassUpdateResponse,
} from './share-classes.js';
import { shareholderCreateBody, shareholderCreateResponse } from './shareholders.js';
import {
	issueShareBody,
	redeemShareBody,
	shareIssueResponse,
	shareRedeemResponse,
	shareTransferResponse,
	transferShareBody,
} from './share-transactions.js';
import { tagCreateBody, tagCreateResponse, tagPatchBody, tagUpdateResponse } from './tags.js';
import {
	questionnaireSendBody,
	transparencyEntryCreateBody,
	transparencyEntryCreateResponse,
	transparencyEntryPatchBody,
	transparencyEntryUpdateResponse,
	transparencyQuestionnaireResendResponse,
	transparencyQuestionnaireSendResponse,
} from './transparency.js';

/** The methods a write uses. GET, HEAD and OPTIONS only read. */
export const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;

export type WriteMethod = (typeof WRITE_METHODS)[number];

/** The route and the route-policy facts a client write states, whatever it sends. */
export type WriteRoute = {
	method: WriteMethod;
	/** The SvelteKit route id, e.g. `/api/companies/[id]/addresses`. */
	path: string;
	/**
	 * Set when the route catalog lists the method in `conditionalSessionMethods`.
	 * The value names the branch that calls `requireUserSession`, which the
	 * client never takes.
	 */
	sessionGatedBranchNotTaken?: string;
	/** Set when the route calls `requireRecipientSendGrant`. */
	grant?: 'send';
	/** Set when the route admits only an account-wide key. */
	keyRequirement?: 'account_wide';
	/**
	 * The schema of the payload the route answers when it applies the write: what an API
	 * key receives (D6), unknown keys accepted, values returned as they stand.
	 */
	response: z.ZodType;
	/**
	 * Set only when the route reads query parameters, such as the title of an upload. A strict
	 * schema of the parameters, in the type the client sends them (D7).
	 */
	query?: RouteQuery;
	/**
	 * Set when the route catalog lists the method in the route's `dispatchMethods`: an
	 * approval-required key then receives `capturedProposal` with status 202 and
	 * `meta.captured`, and the route writes nothing.
	 */
	capturable?: true;
};

/**
 * The payload of a write that an approval-required key sent and the server captured as a
 * proposal. `proposal-response.ts` answers it with status 202 and `meta: { captured: true }`.
 */
export const capturedProposal = z.object({
	pending_change_id: z.uuid(),
	status: z.string(),
});

/** What a client write promises about one route, with the body it sends. */
export type WriteContract = WriteRoute & {
	/** The schema a body for this route must pass. */
	body: z.ZodType;
};

/** What a client write that sends no JSON body puts in its request. */
export const BODYLESS_REQUESTS = ['empty-object', 'no-body', 'file-bytes'] as const;

export type BodylessRequest = (typeof BODYLESS_REQUESTS)[number];

/**
 * A client write that sends no JSON contract: `empty-object` sends `{}` to a
 * route that reads no body, `no-body` sends the request with none, and
 * `file-bytes` sends the bytes of a file.
 */
export type BodylessWrite = WriteRoute & { sends: BodylessRequest };

/** The one content type a `file-bytes` route reads as a file. The documents route parses any other type as JSON. */
export const FILE_BYTES_CONTENT_TYPE = 'application/octet-stream';

/**
 * The headers of a `file-bytes` request. The route finds the real type in the bytes, so the content type never names it,
 * and it reads the file name from `Content-Disposition`. `fetch` throws on a header value outside Latin-1, so an accent
 * travels composed and any other such character travels as `_`.
 */
export function fileBytesHeaders(fileName: string): { 'Content-Type': string; 'Content-Disposition': string } {
	const headerSafeName = fileName
		.normalize('NFC')
		.replace(/["\p{Cc}]/gu, '')
		.replace(/[^\u0020-\u00ff]/gu, '_');
	return {
		'Content-Type': FILE_BYTES_CONTENT_TYPE,
		'Content-Disposition': `attachment; filename="${headerSafeName}"`,
	};
}

/**
 * The problems with a contract's own facts: a method that does not write, a
 * path outside `/api/`, or a policy fact outside the value its type admits.
 * The app holds each fact against the route itself.
 */
export function policyFactProblems(contract: WriteRoute): string[] {
	const problems: string[] = [];
	if (!(WRITE_METHODS as readonly string[]).includes(contract.method)) {
		problems.push(`method ${String(contract.method)} is not a write method`);
	}
	if (!contract.path.startsWith('/api/')) {
		problems.push(`path ${contract.path} is not under /api/`);
	}
	if (contract.sessionGatedBranchNotTaken !== undefined && contract.sessionGatedBranchNotTaken.trim() === '') {
		problems.push('sessionGatedBranchNotTaken names no branch');
	}
	if (contract.grant !== undefined && contract.grant !== 'send') {
		problems.push(`grant ${String(contract.grant)} is not 'send'`);
	}
	if (contract.keyRequirement !== undefined && contract.keyRequirement !== 'account_wide') {
		problems.push(`keyRequirement ${String(contract.keyRequirement)} is not 'account_wide'`);
	}
	return problems;
}

/**
 * Every write contract the package holds. The meeting notice send, the
 * transparency questionnaire send and the compliance contact create and patch
 * need the send grant: each emails a real recipient or sets the address that
 * receives reminders. The company create admits only an account-wide key, and the
 * company patch and the compliance contact patch are session-gated on the
 * branch that changes a statute-driving field or deactivates a contact. The
 * director, officer, shareholder, member, membership class, share transaction, share class,
 * document, tag, record approval, data-room, meeting, governance template,
 * transparency entry, AGM history, reminder and reminder preference routes
 * admit an API key on every method here, so they state no other policy fact. The director routes marked capturable capture
 * the write as a proposal for an approval-required key; the contract is the same body.
 */
export const WRITE_CONTRACTS = {
	personUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/people/[personId]',
		body: personPatchBody,
		response: personUpdateResponse,
	},
	personAddressAssignments: {
		method: 'PUT',
		path: '/api/companies/[id]/people/[personId]/address-assignments',
		body: personAddressAssignmentsBody,
		response: personAddressAssignmentsResponse,
	},
	// The route also exports PATCH, with the same handler. Both clients send PUT.
	companyAddressAssignments: {
		method: 'PUT',
		path: '/api/companies/[id]/address-assignments',
		body: companyAddressAssignmentsBody,
		response: companyAddressAssignmentsResponse,
	},
	addressCreate: {
		method: 'POST',
		path: '/api/companies/[id]/addresses',
		body: addressCreateBody,
		response: addressCreateResponse,
	},
	addressUpdate: {
		method: 'PUT',
		path: '/api/companies/[id]/addresses/[addressId]',
		body: addressPatchBody,
		response: addressUpdateResponse,
	},
	// A company-scoped key names only existing companies, so it cannot hold one it creates.
	companyCreate: {
		method: 'POST',
		path: '/api/companies',
		body: companyCreateBody,
		response: companyCreateResponse,
		keyRequirement: 'account_wide',
	},
	companyUpdate: {
		method: 'PUT',
		path: '/api/companies/[id]',
		body: companyUpdateBody,
		response: companyUpdateResponse,
		sessionGatedBranchNotTaken:
			'a patch to corporation_type, incorporation_country or incorporation_subdivision calls requireUserSession',
	},
	// The settings of a company, apart from its information: `PUT /api/companies/[id]` answers 400 to a setting.
	companySettingsUpdate: {
		method: 'PUT',
		path: '/api/companies/[id]/settings',
		body: companySettingsUpdateBody,
		response: companySettingsUpdateResponse,
		sessionGatedBranchNotTaken: 'a patch that names time_zone calls requireUserSession',
	},
	companySetupUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/setup',
		body: setupPatchBody,
		response: companySetupUpdateResponse,
	},
	directorCreate: {
		method: 'POST',
		path: '/api/companies/[id]/directors',
		capturable: true,
		body: directorCreateBody,
		response: directorCreateResponse,
	},
	directorResign: {
		method: 'POST',
		path: '/api/companies/[id]/directors/[directorId]/resignation',
		capturable: true,
		body: directorResignBody,
		response: directorEventResponse,
	},
	directorCorrection: {
		method: 'POST',
		path: '/api/companies/[id]/directors/[directorId]/correction',
		capturable: true,
		body: directorCorrectionBody,
		response: directorEventResponse,
	},
	// The entry it undoes decides the bits: a removal, a restore or an undo after 30 days needs `directors.archive` and is never
	// captured, and any other undo is captured for an approval-required key.
	directorRetraction: {
		method: 'POST',
		path: '/api/companies/[id]/directors/[directorId]/events/[eventId]/retraction',
		capturable: true,
		body: directorRetractionBody,
		response: directorEventResponse,
	},
	directorRestore: {
		method: 'POST',
		path: '/api/companies/[id]/directors/[directorId]/restore',
		body: directorRestoreBody,
		response: directorRestoreResponse,
	},
	officerCreate: {
		method: 'POST',
		path: '/api/companies/[id]/officers',
		body: officerCreateBody,
		response: officerCreateResponse,
	},
	officerResign: {
		method: 'PUT',
		path: '/api/companies/[id]/officers/[officerId]',
		body: officerResignBody,
		response: officerResignResponse,
	},
	officerCorrection: {
		method: 'PATCH',
		path: '/api/companies/[id]/officers/[officerId]',
		body: officerCorrectionBody,
		response: officerCorrectionResponse,
	},
	shareholderCreate: {
		method: 'POST',
		path: '/api/companies/[id]/shareholders',
		body: shareholderCreateBody,
		response: shareholderCreateResponse,
	},
	memberCreate: {
		method: 'POST',
		path: '/api/companies/[id]/members',
		body: memberRegisterEntryCreateBody,
		response: memberCreateResponse,
	},
	memberUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/members/[entryId]',
		body: memberRegisterEntryPatchBody,
		response: memberUpdateResponse,
	},
	membershipClassCreate: {
		method: 'POST',
		path: '/api/companies/[id]/membership-classes',
		body: membershipClassCreateBody,
		response: membershipClassCreateResponse,
	},
	// No DELETE exists: a class retires through `is_active: false`.
	membershipClassUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/membership-classes/[classId]',
		body: membershipClassPatchBody,
		response: membershipClassUpdateResponse,
	},
	shareIssue: {
		method: 'POST',
		path: '/api/companies/[id]/shares/issue',
		body: issueShareBody,
		response: shareIssueResponse,
	},
	shareTransfer: {
		method: 'POST',
		path: '/api/companies/[id]/shares/transfer',
		body: transferShareBody,
		response: shareTransferResponse,
	},
	// The route declares `shares.update`, so an API key needs the `write` scope here, as for the issue
	// and the transfer: a redemption records a new share transaction. The route has no session
	// gate, so the contract states no policy fact.
	shareRedeem: {
		method: 'POST',
		path: '/api/companies/[id]/shares/redeem',
		body: redeemShareBody,
		response: shareRedeemResponse,
	},
	shareClassCreate: {
		method: 'POST',
		path: '/api/companies/[id]/share-classes',
		body: shareClassCreateBody,
		response: shareClassCreateResponse,
	},
	// The route's DELETE is session-only; the PATCH admits an API key.
	shareClassUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/share-classes/[classId]',
		body: shareClassPatchBody,
		response: shareClassUpdateResponse,
	},
	// The route also takes a raw file body, which no contract states: the file bytes carry no JSON.
	documentCreate: {
		method: 'POST',
		path: '/api/companies/[id]/documents',
		body: documentCreateBody,
		response: documentCreateResponse,
	},
	// An API key with `documents:write` may record a document as `signed`; the route has no session gate.
	documentUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/documents/[docId]',
		body: documentPatchBody,
		response: documentUpdateResponse,
	},
	documentTagAssign: {
		method: 'POST',
		path: '/api/companies/[id]/documents/[docId]/tags',
		body: documentTagAssignBody,
		response: documentTagAssignResponse,
	},
	tagCreate: {
		method: 'POST',
		path: '/api/companies/[id]/tags',
		body: tagCreateBody,
		response: tagCreateResponse,
	},
	// The route's DELETE is session-only; the PATCH admits an API key.
	tagUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/tags/[tagId]',
		body: tagPatchBody,
		response: tagUpdateResponse,
	},
	// The route's DELETE is session-only; the POST admits an API key with the `governance` scope.
	recordApprovalLink: {
		method: 'POST',
		path: '/api/companies/[id]/record-approvals',
		capturable: true,
		body: recordApprovalLinkBody,
		response: recordApprovalLinkResponse,
	},
	// The data-room routes need the `data_room` scope and a plan of standard or higher, which the registry has no field for.
	dataRoomPackageCreate: {
		method: 'POST',
		path: '/api/companies/[id]/data-room/packages',
		capturable: true,
		body: dataRoomPackageCreateBody,
		response: dataRoomPackageCreateResponse,
	},
	// The route's DELETE is session-only; the POST admits an API key.
	dataRoomDocumentAdd: {
		method: 'POST',
		path: '/api/companies/[id]/data-room/packages/[packageId]/documents',
		capturable: true,
		body: dataRoomDocumentAddBody,
		response: dataRoomDocumentAddResponse,
	},
	dataRoomExportAdd: {
		method: 'POST',
		path: '/api/companies/[id]/data-room/packages/[packageId]/exports',
		capturable: true,
		body: dataRoomExportAddBody,
		response: dataRoomExportAddResponse,
	},
	dataRoomRecordViewAdd: {
		method: 'POST',
		path: '/api/companies/[id]/data-room/packages/[packageId]/record-views',
		capturable: true,
		body: dataRoomRecordViewAddBody,
		response: dataRoomRecordViewAddResponse,
	},
	// A `record_flow: reconstructed` body is an ordinary meeting write: an API key with `write` creates one (owner decision, 2026-10-02). The route has no session gate, so the contract states no policy fact.
	meetingCreate: {
		method: 'POST',
		path: '/api/companies/[id]/meetings',
		capturable: true,
		body: meetingCreateBody,
		response: meetingCreateResponse,
	},
	// The route's DELETE is session-only; the PATCH admits an API key, for a reconstructed meeting as for any other (owner decision, 2026-10-02).
	meetingUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/meetings/[meetingId]',
		capturable: true,
		body: meetingUpdateBody,
		response: meetingUpdateResponse,
	},
	meetingAgendaSave: {
		method: 'PUT',
		path: '/api/companies/[id]/meetings/[meetingId]/agenda',
		capturable: true,
		body: meetingAgendaSaveBody,
		response: meetingAgendaSaveResponse,
	},
	// The body is a batch or one attendee; both clients send one.
	meetingAttendeeAdd: {
		method: 'POST',
		path: '/api/companies/[id]/meetings/[meetingId]/attendees',
		capturable: true,
		body: attendeeAddBody,
		response: meetingAttendeeAddResponse,
	},
	// The route's DELETE is session-only; the PATCH admits an API key. No CLI command sends it.
	meetingAttendeeUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/meetings/[meetingId]/attendees/[attendeeId]',
		capturable: true,
		body: attendeeUpdateBody,
		response: meetingAttendeeUpdateResponse,
	},
	// Sending a notice reaches a real recipient, so an API key needs the send grant (owner decision, 2026-09-25).
	meetingNoticeSend: {
		method: 'POST',
		path: '/api/companies/[id]/meetings/[meetingId]/notices',
		body: noticeSendBody,
		response: meetingNoticeSendResponse,
		grant: 'send',
	},
	governanceActionCreate: {
		method: 'POST',
		path: '/api/companies/[id]/governance-actions',
		capturable: true,
		body: governanceActionCreateBody,
		response: governanceActionCreateResponse,
	},
	// The route's DELETE is session-only; the PATCH admits an API key. No CLI command sends it.
	governanceActionUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/governance-actions/[actionId]',
		capturable: true,
		body: governanceActionPatchBody,
		response: governanceActionUpdateResponse,
	},
	// No CLI command sends it.
	resolutionTemplateCreate: {
		method: 'POST',
		path: '/api/companies/[id]/resolution-templates',
		body: resolutionTemplateCreateBody,
		response: resolutionTemplateCreateResponse,
	},
	// The route's DELETE is session-only; the PATCH admits an API key. No CLI command sends it.
	resolutionTemplateUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/resolution-templates/[templateId]',
		body: resolutionTemplatePatchBody,
		response: resolutionTemplateUpdateResponse,
	},
	agendaTemplateCreate: {
		method: 'POST',
		path: '/api/companies/[id]/agenda-templates',
		capturable: true,
		body: agendaTemplateCreateBody,
		response: agendaTemplateCreateResponse,
	},
	// The route's DELETE is session-only; the PATCH admits an API key. No CLI command sends it.
	agendaTemplateUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/agenda-templates/[templateId]',
		capturable: true,
		body: agendaTemplatePatchBody,
		response: agendaTemplateUpdateResponse,
	},
	// No CLI command sends it.
	proceduralItemCreate: {
		method: 'POST',
		path: '/api/companies/[id]/procedural-items',
		capturable: true,
		body: proceduralItemCreateBody,
		response: proceduralItemCreateResponse,
	},
	// The route's DELETE is session-only; the PATCH admits an API key. No CLI command sends it.
	proceduralItemUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/procedural-items/[itemId]',
		capturable: true,
		body: proceduralItemPatchBody,
		response: proceduralItemUpdateResponse,
	},
	transparencyEntryCreate: {
		method: 'POST',
		path: '/api/companies/[id]/transparency',
		body: transparencyEntryCreateBody,
		response: transparencyEntryCreateResponse,
	},
	// The body with `date_ceased_significant` records cessation; the route admits an API key for it.
	transparencyEntryUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/transparency/[entryId]',
		body: transparencyEntryPatchBody,
		response: transparencyEntryUpdateResponse,
	},
	// The questionnaire reaches a real recipient, so an API key needs the send grant (owner decision, 2026-09-25).
	// The resend (`.../questionnaire/[questionnaireId]/resend`) takes no body, so it has no contract.
	transparencyQuestionnaireSend: {
		method: 'POST',
		path: '/api/companies/[id]/transparency/questionnaire',
		body: questionnaireSendBody,
		response: transparencyQuestionnaireSendResponse,
		grant: 'send',
	},
	// The route queues a notice to the contact, so the route declares `compliance.send`, which only the key's `send` scope gives.
	complianceContactCreate: {
		method: 'POST',
		path: '/api/companies/[id]/compliance-contacts',
		body: complianceContactCreateBody,
		response: complianceContactCreateResponse,
		grant: 'send',
	},
	// The route's DELETE is session-only, and so is the PATCH branch that deactivates a contact.
	// A body that changes the address reads `compliance.send`: reminders go to the new address.
	complianceContactUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/compliance-contacts/[contactId]',
		body: complianceContactUpdateBody,
		response: complianceContactUpdateResponse,
		grant: 'send',
		sessionGatedBranchNotTaken: 'a patch with is_active false (the soft delete) calls requireUserSession',
	},
	agmHistoryCreate: {
		method: 'POST',
		path: '/api/companies/[id]/agm-history',
		capturable: true,
		body: agmHistoryCreateBody,
		response: agmHistoryCreateResponse,
	},
	// The route's DELETE is session-only; the PATCH admits an API key. No CLI command sends it.
	agmHistoryUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/agm-history/[entryId]',
		capturable: true,
		body: agmHistoryUpdateBody,
		response: agmHistoryUpdateResponse,
	},
	reminderComplete: {
		method: 'POST',
		path: '/api/companies/[id]/reminders/[code]/complete',
		body: reminderCompletionCreateBody,
		response: reminderCompleteResponse,
	},
	reminderCompletionUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/reminders/[code]/complete',
		body: reminderCompletionUpdateBody,
		response: reminderCompletionUpdateResponse,
	},
	// The route's DELETE is session-only; the POST admits an API key. The dismiss route takes no body, so it is in `BODYLESS_WRITES`.
	reminderSnooze: {
		method: 'POST',
		path: '/api/companies/[id]/reminders/[code]/snooze',
		body: reminderSnoozeBody,
		response: reminderSnoozeResponse,
	},
	reminderPreferencesUpdate: {
		method: 'PATCH',
		path: '/api/companies/[id]/reminder-preferences',
		body: reminderPreferencesUpdateBody,
		response: reminderPreferencesUpdateResponse,
	},
	// An account route: any API key may report, whatever its level, and the route has no session gate. It declares no policy fact.
	feedbackCreate: {
		method: 'POST',
		path: '/api/account/feedback',
		body: feedbackCreateBody,
		response: feedbackCreateResponse,
	},
	// The same policy as the report: any API key may comment, on a report the key reaches.
	feedbackCommentCreate: {
		method: 'POST',
		path: '/api/account/feedback/[reportId]/comments',
		body: feedbackCommentCreateBody,
		response: feedbackCommentRow,
	},
} as const satisfies Record<string, WriteContract>;

export type WriteContractName = keyof typeof WRITE_CONTRACTS;

/**
 * Every client write that sends no JSON body. A CLI command or an MCP tool
 * that sends one of these names its entry, and the app holds each entry
 * against the route as it holds `WRITE_CONTRACTS`. The questionnaire resend
 * emails a real recipient, so it needs the send grant. The attendee removal is
 * the one DELETE an API key reaches; each other route admits an API key on
 * the method here.
 */
export const BODYLESS_WRITES = {
	transparencyQuestionnaireResend: {
		method: 'POST',
		path: '/api/companies/[id]/transparency/questionnaire/[questionnaireId]/resend',
		sends: 'empty-object',
		response: transparencyQuestionnaireResendResponse,
		grant: 'send',
	},
	reminderDismiss: {
		method: 'POST',
		path: '/api/companies/[id]/reminders/[code]/dismiss',
		sends: 'empty-object',
		response: reminderDismissResponse,
	},
	meetingAttendeeRemove: {
		method: 'DELETE',
		path: '/api/companies/[id]/meetings/[meetingId]/attendees/[attendeeId]',
		sends: 'no-body',
		response: meetingAttendeeRemoveResponse,
	},
	// The route reads the title, the document type and the event date from the query string.
	documentUpload: {
		method: 'POST',
		path: '/api/companies/[id]/documents',
		sends: 'file-bytes',
		query: documentUploadQuery,
		response: documentUploadResponse,
	},
	documentFileAttach: {
		method: 'POST',
		path: '/api/companies/[id]/documents/[docId]/files',
		sends: 'file-bytes',
		query: documentFileAttachQuery,
		response: documentFileAttachResponse,
	},
} as const satisfies Record<string, BodylessWrite>;

export type BodylessWriteName = keyof typeof BODYLESS_WRITES;
