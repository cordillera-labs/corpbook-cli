/** The response samples of every domain, merged by `../samples.ts`. */
import { BENEFICIAL_OWNERSHIP_READ_SAMPLES, BENEFICIAL_OWNERSHIP_WRITE_SAMPLES } from './response-samples-beneficial-ownership.js';
import { COMPLIANCE_READ_SAMPLES, COMPLIANCE_WRITE_SAMPLES } from './response-samples-compliance.js';
import { DATA_ROOM_READ_SAMPLES, DATA_ROOM_WRITE_SAMPLES } from './response-samples-data-room.js';
import { DOCUMENTS_READ_SAMPLES, DOCUMENTS_WRITE_SAMPLES } from './response-samples-documents.js';
import { GOVERNANCE_READ_SAMPLES, GOVERNANCE_WRITE_SAMPLES } from './response-samples-governance.js';
import { OVERVIEW_SETTINGS_READ_SAMPLES, OVERVIEW_SETTINGS_WRITE_SAMPLES } from './response-samples-overview-settings.js';
import { PEOPLE_READ_SAMPLES, PEOPLE_WRITE_SAMPLES } from './response-samples-people.js';
import { ROOT_READ_SAMPLES, ROOT_WRITE_SAMPLES } from './response-samples-root.js';
import { SHARES_READ_SAMPLES, SHARES_WRITE_SAMPLES } from './response-samples-shares.js';

export const MERGED_READ_SAMPLES = {
	...ROOT_READ_SAMPLES,
	...OVERVIEW_SETTINGS_READ_SAMPLES,
	...PEOPLE_READ_SAMPLES,
	...SHARES_READ_SAMPLES,
	...GOVERNANCE_READ_SAMPLES,
	...DOCUMENTS_READ_SAMPLES,
	...BENEFICIAL_OWNERSHIP_READ_SAMPLES,
	...COMPLIANCE_READ_SAMPLES,
	...DATA_ROOM_READ_SAMPLES,
};

export const MERGED_WRITE_SAMPLES = {
	...ROOT_WRITE_SAMPLES,
	...OVERVIEW_SETTINGS_WRITE_SAMPLES,
	...PEOPLE_WRITE_SAMPLES,
	...SHARES_WRITE_SAMPLES,
	...GOVERNANCE_WRITE_SAMPLES,
	...DOCUMENTS_WRITE_SAMPLES,
	...BENEFICIAL_OWNERSHIP_WRITE_SAMPLES,
	...COMPLIANCE_WRITE_SAMPLES,
	...DATA_ROOM_WRITE_SAMPLES,
};
