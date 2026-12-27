/**
 * The company access list: the members of a company with their sign-in emails.
 *
 * `GET /api/companies/[id]/access` reads no body, so this module holds the response only.
 */
import { z } from 'zod';

/** One member as the access list answers it. `email` is null when the account lookup finds none. */
export const companyAccessMember = z.object({
	user_id: z.string(),
	role: z.string(),
	created_at: z.string().nullable(),
	email: z.string().nullable(),
	is_owner: z.boolean(),
});

/** `GET /api/companies/[id]/access`. */
export const companyAccessListResponse = z.array(companyAccessMember);
