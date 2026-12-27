/**
 * The signed-in user's profile: the display name and the icon a user chose.
 */
import { z } from 'zod';

/**
 * `GET /api/auth/profile`. A user with no profile row, or one that set no value, receives null
 * for the key; the route always sends both keys.
 */
export const profileGetResponse = z.object({
	display_name: z.string().nullable(),
	profile_icon: z.string().nullable(),
});
