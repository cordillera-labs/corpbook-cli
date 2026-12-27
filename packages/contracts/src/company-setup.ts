/**
 * The company setup body: the onboarding wizard's skip flag.
 *
 * Derived from `app/src/lib/schemas/company-setup.ts` (2026-10-02). The route
 * strips a key it does not read, so the body is not strict.
 */
import { z } from 'zod';

/** `PATCH /api/companies/[id]/setup`. */
export const setupPatchFields = z.object({
	wizard_skipped: z.boolean(),
});

/** The setup patch states no cross-field rule, so the body is the fields object. */
export const setupPatchBody = setupPatchFields;

/**
 * The `company_setup` row, as `GET /api/companies/[id]/setup` and the setup patch answer it.
 * `setup_completed_at` is null until the wizard finishes.
 */
export const companySetupRow = z.object({
	company_id: z.string(),
	wizard_skipped: z.boolean(),
	created_at: z.string(),
	updated_at: z.string(),
	setup_completed_at: z.string().nullable(),
});

/** `GET /api/companies/[id]/setup`. */
export const companySetupResponse = companySetupRow;

/** `PATCH /api/companies/[id]/setup`: the row after the upsert. */
export const companySetupUpdateResponse = companySetupRow;
