/**
 * The vocabularies the meeting and governance template bodies share. Values
 * only, in the order the app lists them. The app derives its `GoverningBody`
 * and `MeetingFormat` schemas from these lists.
 */
import { JURISDICTION_CODES } from './incorporation.js';

/** The bodies that hold a meeting or own a governance template. */
export const GOVERNING_BODIES = ['directors', 'shareholders', 'members', 'cooperative_members'] as const;

export type GoverningBody = (typeof GOVERNING_BODIES)[number];

/** The formats a meeting takes. */
export const MEETING_FORMATS = ['regular', 'annual', 'special'] as const;

export type MeetingFormat = (typeof MEETING_FORMATS)[number];

/**
 * The jurisdictions a template names. `public.jurisdictions` holds the company
 * codes and `generic`, the fallback a template row names when no statute
 * applies. The foreign keys of `governance_actions`, `procedural_items`,
 * `resolution_templates` and `agenda_templates` reference that table, and an
 * insert that names another code faults at the key. `JURISDICTION_CODES` stays
 * the company codes alone, so a company create denies `generic`. The app's
 * integration test holds this list equal to the table.
 */
export const TEMPLATE_JURISDICTION_CODES = [...JURISDICTION_CODES, 'generic'] as const;

export type TemplateJurisdictionCode = (typeof TEMPLATE_JURISDICTION_CODES)[number];
