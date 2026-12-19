import type { StopDirection } from './StopDirection.js';
import type { Train } from './Train.js';
interface Board {
	name: string;
	canonicalSlug: string;
	lastUpdatedAt: Date;
	stale: boolean;
	partial?: boolean;
	metadataStale?: boolean;
}
export interface StationDetails extends Board {
	id: string;
	trains: Train[];
	isDeparture: boolean;
	stopSlug: string | null;
}
export interface StopGroupDetails extends Board {
	code: string;
	directions: StopDirection[];
	trainStationSlug: string | null;
}
