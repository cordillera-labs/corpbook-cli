/**
 * Zod request schemas for the Corpbook API request bodies the CLI sends.
 *
 * Each schema states exactly what its route accepts, with the route's own
 * validation, so a bad value fails here before the network round-trip rather
 * than as a 400.
 *
 * Every request body the CLI sends is a contract of `@corpbook/contracts`, the
 * definition the app's routes derive from; this file re-exports each under the
 * name the commands use. `write-contracts.test.ts` holds each one to the
 * contract. Three schemas are not request bodies: `noBodySchema`, for a route that
 * reads none, and `reminderCodeSchema` and `recordIdSchema`, for path segments.
 */

import { z } from 'zod';
import {
  addressCreateBody,
  addressPatchBody,
  companyAddressAssignmentsBody,
  personAddressAssignmentsBody,
} from '@corpbook/contracts/address';
import { CORPORATION_TYPES, ENTITY_TERMS, companyCreateBody, companyUpdateBody } from '@corpbook/contracts/company';
import { companySettingsUpdateBody } from '@corpbook/contracts/company-settings';
import { feedbackCommentCreateBody, feedbackCreateBody, feedbackCursorField } from '@corpbook/contracts/feedback';
import {
  checkDirectorCitizenships,
  directorCorrectionBody,
  directorCreateNewFields,
  directorResignBody,
  directorRestoreBody,
  directorRetractionBody,
} from '@corpbook/contracts/directors';
import {
  memberRegisterEntryPatchBody,
  memberRegisterExistingPersonFields,
} from '@corpbook/contracts/member-register';
import { membershipClassCreateBody, membershipClassPatchBody } from '@corpbook/contracts/membership-classes';
import {
  OFFICER_TITLES,
  officerCorrectionBody,
  officerCreateExistingFields,
  officerCreateNewFields,
  officerResignBody,
} from '@corpbook/contracts/officers';
import { SHARE_TYPES, shareClassCreateBody, shareClassPatchBody } from '@corpbook/contracts/share-classes';
import {
  DATA_ROOM_EXPORT_TYPES,
  DATA_ROOM_RECORD_SCOPES,
  dataRoomDocumentAddBody,
  dataRoomExportAddBody,
  dataRoomPackageCreateBody,
  dataRoomRecordViewAddBody,
} from '@corpbook/contracts/data-room';
import { DOCUMENT_STATUSES, documentCreateBody, documentPatchBody, documentTagAssignBody } from '@corpbook/contracts/documents';
import { APPROVABLE_RESOURCE_TYPES, recordApprovalLinkBody } from '@corpbook/contracts/record-approvals';
import { tagCreateBody, tagPatchBody } from '@corpbook/contracts/tags';
import {
  agmHistoryCreateBody,
  complianceContactCreateBody,
  complianceContactUpdateBody,
  reminderCompletionCreateBody,
  reminderCompletionUpdateBody,
  reminderPreferencesUpdateBody,
  reminderSnoozeBody,
} from '@corpbook/contracts/compliance';
import {
  SIGNIFICANCE_REASONS,
  questionnaireSendBody,
  transparencyEntryCreateBody,
  transparencyEntryPatchBody,
} from '@corpbook/contracts/transparency';
import {
  ATTENDEE_ROLES,
  MEETING_ATTENDANCE_MODES,
  MEETING_PLACEHOLDER_ARTIFACTS,
  MEETING_RECORD_FLOWS,
  MEETING_STATUSES,
  attendeeAddSingleFields,
  meetingAgendaSaveBody,
  meetingCreateBody,
  meetingUpdateBody,
  noticeSendBody,
} from '@corpbook/contracts/meetings';
import {
  LANGUAGE_CODES,
  THRESHOLD_KEYS,
  agendaTemplateCreateBody,
  governanceActionCreateBody,
} from '@corpbook/contracts/governance-templates';
import { GOVERNING_BODIES, MEETING_FORMATS, TEMPLATE_JURISDICTION_CODES } from '@corpbook/contracts/vocabularies/governance';
import {
  CONSIDERATION_TYPES,
  issueShareBody,
  redeemShareBody,
  transferShareBody,
} from '@corpbook/contracts/share-transactions';
import { shareholderCreateBody } from '@corpbook/contracts/shareholders';
import {
  INCORPORATION_COUNTRY_CODES,
  INCORPORATION_SUBDIVISION_CODES,
} from '@corpbook/contracts/vocabularies/incorporation';
import {
  PERSON_EMAIL_MAX_LENGTH,
  PERSON_FULL_NAME_MAX_LENGTH,
  RESERVED_PICKER_PERSON_PREFIX,
  personEmailSchema,
  personFullNameSchema,
  personPatchBody,
} from '@corpbook/contracts/people';

// ---------------------------------------------------------------------------
// Person rules — `@corpbook/contracts/people`, which every person-writing
// route applies. A body that names a person takes its fields from there.
// ---------------------------------------------------------------------------

export { PERSON_EMAIL_MAX_LENGTH, PERSON_FULL_NAME_MAX_LENGTH, RESERVED_PICKER_PERSON_PREFIX };
export { personEmailSchema, personFullNameSchema };

// ---------------------------------------------------------------------------
// Company and setup
// ---------------------------------------------------------------------------

export { CORPORATION_TYPES, ENTITY_TERMS };

/** The countries and subdivisions the company route accepts. */
export const INCORPORATION_COUNTRIES = INCORPORATION_COUNTRY_CODES;
export const INCORPORATION_SUBDIVISIONS = INCORPORATION_SUBDIVISION_CODES;

/**
 * `PUT /api/companies/[id]`. The statute-driving fields (`corporation_type`,
 * `incorporation_country`, `incorporation_subdivision`) change only in a
 * signed-in session, so `overview update` offers no option for them. The
 * command asks for at least one field first, through `buildPatchBody`.
 */
export const companyUpdateSchema = companyUpdateBody;

/**
 * `PUT /api/companies/[id]/settings`: the settings of a company, which are their own resource apart from its
 * information. `overview update --entity-term` sends it, in its own request: `PUT /api/companies/[id]` answers
 * 400 to a body that names a setting, and its contract omits the setting keys.
 */
export const companySettingsUpdateSchema = companySettingsUpdateBody;

/**
 * `POST /api/companies`. An API key reaches it only when its company scope is
 * account-wide. `companies create` offers no option for the deprecated
 * `jurisdiction`: the server derives it from the country and subdivision.
 */
export const companyCreateSchema = companyCreateBody;

/**
 * `POST /api/account/feedback`. Any API key may report, so the command states no key requirement. `feedback submit` has no option for
 * `page_path`: a terminal has no page.
 */
export const feedbackCreateSchema = feedbackCreateBody;

/** The `before` cursor of `GET /api/account/feedback`: the `created_at` of the last report of the previous page. */
export const feedbackCursorSchema = feedbackCursorField;

/** The `before_id` half of the keyset cursor: the `id` of the last report of the previous page. */
export const feedbackCursorIdSchema = z.uuid();

/** `POST /api/account/feedback/[reportId]/comments`. Any API key may comment on a report it reaches. */
export const feedbackCommentCreateSchema = feedbackCommentCreateBody;

/** The report a comment command names. It becomes a path segment, so it is a UUID before any request is built. */
export const feedbackReportIdSchema = z.uuid();

/** The body a route that reads none takes: an empty object. */
export const noBodySchema = z.object({}).strict();

// ---------------------------------------------------------------------------
// Directors and officers
// ---------------------------------------------------------------------------

/**
 * `POST /api/companies/[id]/directors`, the new-person branch. `people directors add`
 * always creates a new person from `--name`, so it sends `mode: 'new'` itself;
 * no command appoints an existing person.
 */
export const addDirectorSchema = directorCreateNewFields.superRefine(checkDirectorCitizenships);

/**
 * `POST /api/companies/[id]/directors/[directorId]/resignation`: the day the
 * resignation took effect. `people individuals update` changes the person.
 */
export const resignDirectorSchema = directorResignBody;

/**
 * `POST /api/companies/[id]/directors/[directorId]/correction`: the entry of the
 * director's history whose date the correction states again, the new date, and
 * an optional reason.
 */
export const correctDirectorSchema = directorCorrectionBody;

/**
 * `POST /api/companies/[id]/directors/[directorId]/events/[eventId]/retraction`:
 * the undo of one entry, with an optional reason. The path carries the entry.
 */
export const undoDirectorEntrySchema = directorRetractionBody;

/** `POST /api/companies/[id]/directors/[directorId]/restore`: the restore needs a written reason. */
export const restoreDirectorSchema = directorRestoreBody;

export { OFFICER_TITLES };

/** `POST /api/companies/[id]/officers`, the existing-person branch. The command sends `mode: 'existing'`. */
export const officerExistingSchema = officerCreateExistingFields;

/** `POST /api/companies/[id]/officers`, the new-person branch. The command sends `mode: 'new'`. */
export const officerNewSchema = officerCreateNewFields;

/** `PUT /api/companies/[id]/officers/[officerId]`: a resignation, and nothing else. */
export const updateOfficerSchema = officerResignBody;

/**
 * `PATCH /api/companies/[id]/officers/[officerId]`: correct the officer's own
 * fields. Person fields go through `people individuals update`. The command asks for at
 * least one field first, through `buildPatchBody`.
 */
export const officerCorrectionSchema = officerCorrectionBody;

// ---------------------------------------------------------------------------
// Equity
// ---------------------------------------------------------------------------

/** `POST /api/companies/[id]/shareholders`. */
export const createShareholderSchema = shareholderCreateBody;

export { CONSIDERATION_TYPES, SHARE_TYPES };

/** `POST /api/companies/[id]/shares/issue`. */
export const issueShareSchema = issueShareBody;

/** `POST /api/companies/[id]/shares/transfer`. */
export const transferShareSchema = transferShareBody;

/** `POST /api/companies/[id]/shares/redeem`. */
export const redeemShareSchema = redeemShareBody;

/** `POST /api/companies/[id]/share-classes`. */
export const shareClassCreateSchema = shareClassCreateBody;

/**
 * `PATCH /api/companies/[id]/share-classes/[classId]`. The command asks for at
 * least one field first, through `buildPatchBody`.
 */
export const shareClassUpdateSchema = shareClassPatchBody;

// ---------------------------------------------------------------------------
// Addresses and people
// ---------------------------------------------------------------------------

/** `POST /api/companies/[id]/addresses`. The route defaults an absent `country` to `CA`. */
export const addressCreateSchema = addressCreateBody;

/** `PUT /api/companies/[id]/addresses/[addressId]`. The command asks for at least one field first, through `buildPatchBody`. */
export const addressUpdateSchema = addressPatchBody;

/** `PUT /api/companies/[id]/people/[personId]/address-assignments`: one row per purpose. */
export const personAddressAssignmentsSchema = personAddressAssignmentsBody;

/** `PUT /api/companies/[id]/address-assignments`: one row per office purpose. */
export const companyAddressAssignmentsSchema = companyAddressAssignmentsBody;

/** `PATCH /api/companies/[id]/people/[personId]`. */
export const personUpdateSchema = personPatchBody;

// ---------------------------------------------------------------------------
// Members register
// ---------------------------------------------------------------------------

/**
 * `POST /api/companies/[id]/members`, admitting a person already on the list.
 * The command sends no `mode`: the route reads an absent mode as an existing
 * person. No command admits a new person.
 */
export const memberCreateSchema = memberRegisterExistingPersonFields;

/**
 * `PATCH /api/companies/[id]/members/[entryId]`. The command asks for at least
 * one field first, through `buildPatchBody`.
 */
export const memberUpdateSchema = memberRegisterEntryPatchBody;

/** `POST /api/companies/[id]/membership-classes`. */
export const membershipClassCreateSchema = membershipClassCreateBody;

/**
 * `PATCH /api/companies/[id]/membership-classes/[classId]`. The command asks for
 * at least one field first, through `buildPatchBody`.
 */
export const membershipClassUpdateSchema = membershipClassPatchBody;

// ---------------------------------------------------------------------------
// Documents and tags
// ---------------------------------------------------------------------------

export { DOCUMENT_STATUSES };

/** `POST /api/companies/[id]/documents` with a JSON body. The command has no option for `origin`. */
export const createAuthoredDocumentSchema = documentCreateBody;

/** `PATCH /api/companies/[id]/documents/[docId]`. The command asks for at least one field first, through `buildPatchBody`. */
export const patchDocumentSchema = documentPatchBody;

/** `POST /api/companies/[id]/documents/[docId]/tags`. */
export const assignDocumentTagSchema = documentTagAssignBody;

/** `POST /api/companies/[id]/tags`. */
export const tagCreateSchema = tagCreateBody;

/** `PATCH /api/companies/[id]/tags/[tagId]`. The command asks for at least one field first, through `buildPatchBody`. */
export const tagUpdateSchema = tagPatchBody;

// ---------------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------------

export { ATTENDEE_ROLES, GOVERNING_BODIES, MEETING_ATTENDANCE_MODES, MEETING_FORMATS, MEETING_RECORD_FLOWS, MEETING_STATUSES, TEMPLATE_JURISDICTION_CODES };
export const MEETING_PLACEHOLDERS = MEETING_PLACEHOLDER_ARTIFACTS;

/**
 * `POST /api/companies/[id]/meetings`. The app defaults `record_flow` and
 * `has_recording`; the command sends only what its options name.
 */
export const meetingCreateSchema = meetingCreateBody;

/** `PATCH /api/companies/[id]/meetings/[meetingId]`. The command asks for at least one field first, through `buildPatchBody`. */
export const meetingUpdateSchema = meetingUpdateBody;

/** `PUT /api/companies/[id]/meetings/[meetingId]/agenda`: the items and the agenda document. */
export const saveAgendaSchema = meetingAgendaSaveBody;

/**
 * `POST /api/companies/[id]/meetings/[meetingId]/attendees`, one attendee: the
 * single branch of the route's body. The batch branch has no command.
 */
export const attendeeCreateSchema = attendeeAddSingleFields;

/** `POST /api/companies/[id]/meetings/[meetingId]/notices`: the notice to send, and its recipients. */
export const noticeSendSchema = noticeSendBody;

// ---------------------------------------------------------------------------
// Transparency register
// ---------------------------------------------------------------------------

export { SIGNIFICANCE_REASONS };

/** `POST /api/companies/[id]/transparency`. */
export const transparencyCreateSchema = transparencyEntryCreateBody;

/**
 * `PATCH /api/companies/[id]/transparency/[entryId]`: correct an entry, or record
 * the date the individual ceased being significant. The subject person, date of
 * birth and SIN/ITN are not correctable through the API. The command asks for at
 * least one field first, through `buildPatchBody`.
 */
export const transparencyUpdateSchema = transparencyEntryPatchBody;

/** `POST /api/companies/[id]/transparency/questionnaire`. */
export const questionnaireSendSchema = questionnaireSendBody;

// ---------------------------------------------------------------------------
// Governance templates and record approvals
// ---------------------------------------------------------------------------

export const LANGUAGES = LANGUAGE_CODES;
export { THRESHOLD_KEYS };

/** `POST /api/companies/[id]/governance-actions`. */
export const governanceActionCreateSchema = governanceActionCreateBody;

/** `POST /api/companies/[id]/agenda-templates`. */
export const agendaTemplateCreateSchema = agendaTemplateCreateBody;

export { APPROVABLE_RESOURCE_TYPES };

/** `POST /api/companies/[id]/record-approvals`. */
export const recordApprovalLinkSchema = recordApprovalLinkBody;

// ---------------------------------------------------------------------------
// Compliance
// ---------------------------------------------------------------------------

/** `POST /api/companies/[id]/compliance-contacts`. The route defaults the title and the four `receives_*` flags. */
export const complianceContactCreateSchema = complianceContactCreateBody;

/**
 * `PATCH /api/companies/[id]/compliance-contacts/[contactId]`. `is_active` is
 * left out: deactivating a contact is the soft delete, which a session performs.
 */
export const complianceContactUpdateSchema = complianceContactUpdateBody;

/**
 * A record id fills a path segment, so it is a UUID, as the routes take it. A
 * value that is not one never reaches the request path.
 */
export const recordIdSchema = z.uuid();

/**
 * A jurisdiction code fills a path segment, so it carries letters, digits, `_`
 * and `-` only: a slash, a dot segment, `?` or `#` would move the request.
 */
export const jurisdictionCodeSchema = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_-]{0,31}$/, 'A jurisdiction code is letters, digits, _ or -, e.g. BCBCA.');

/** A reminder code fills a path segment, so it carries snake_case characters only. */
export const reminderCodeSchema = z.string().regex(/^[a-z][a-z0-9_]*$/, 'A reminder code is snake_case, e.g. annual_return.');

/** `POST /api/companies/[id]/reminders/[code]/complete`. The route checks the date's shape, YYYY-MM-DD, and not the calendar. */
export const reminderCompleteSchema = reminderCompletionCreateBody;

/** `PATCH /api/companies/[id]/reminders/[code]/complete`: a field left out keeps its value. */
export const reminderCompletionUpdateSchema = reminderCompletionUpdateBody;

/** `POST /api/companies/[id]/reminders/[code]/snooze`. */
export const reminderSnoozeSchema = reminderSnoozeBody;

/** `PATCH /api/companies/[id]/reminder-preferences`. */
export const reminderPreferencesSchema = reminderPreferencesUpdateBody;

/** `POST /api/companies/[id]/agm-history`. The route checks the date's shape, YYYY-MM-DD, and not the calendar. */
export const agmHistoryCreateSchema = agmHistoryCreateBody;

// ---------------------------------------------------------------------------
// Data Room — package create + populate.
// ---------------------------------------------------------------------------

export { DATA_ROOM_EXPORT_TYPES, DATA_ROOM_RECORD_SCOPES };

/** `POST /api/companies/[id]/data-room/packages`. The route checks the preset key against its own registry. */
export const dataRoomPackageCreateSchema = dataRoomPackageCreateBody;

/** `POST .../data-room/packages/[packageId]/documents`. */
export const dataRoomAddDocumentSchema = dataRoomDocumentAddBody;

/** `POST .../data-room/packages/[packageId]/exports`. */
export const dataRoomAddExportSchema = dataRoomExportAddBody;

/** `POST .../data-room/packages/[packageId]/record-views`. */
export const dataRoomAddRecordViewSchema = dataRoomRecordViewAddBody;
