export interface Coordinates {
	latitude: number;
	longitude: number;
}
export interface Freshness {
	cachedAt: Date;
	stale: boolean;
}
export interface Route {
	id: number;
	name: string;
	longName: string;
	color: string;
}
export interface Stop {
	id: number;
	code: string;
	coordinates: Coordinates;
}
export interface StopGroup {
	name: string;
	code: string;
	slugs: string[];
	coordinates: Coordinates;
	stops: Stop[];
	routeIds: Set<number>;
}
export interface Station {
	id: string;
	slug: string;
	name: string;
	coordinates: Coordinates;
	railways: string[];
}
export interface StopTime {
	name: string;
	time: string;
}
export interface Trip {
	id: string;
	routeName: string;
	routeColor: string;
	destination: string;
	minutes: number;
	expectedTime: string;
	vehicleId: string | null;
	lastUpdatedTimestamp: number | null;
	delay: number | null;
	currentStopSequenceNumber: number;
	userStopSequenceNumber: number;
	isOutdated: boolean;
	isEndOfRouteForUser: boolean;
	stopTimes: StopTime[];
}
export interface StopDirection {
	name: string;
	trips: Trip[];
}
export interface Train {
	id: string;
	carrier: string;
	category: string;
	icon: string | null;
	number: string;
	destination: string;
	time: string;
	platform: string;
	delay: string;
	isDelayed: boolean;
	isBlinking: boolean;
	isReplacedByBus: boolean;
	isIncomplete: boolean;
	notes: string;
	stopTimes: StopTime[];
}
interface BoardBase {
	name: string;
	canonicalSlug: string;
	lastUpdatedAt: Date;
	stale: boolean;
	partial?: boolean;
	metadataStale?: boolean;
}
export interface StationDetails extends BoardBase {
	id: string;
	trains: Train[];
	isDeparture: boolean;
	stopSlug: string | null;
}
export interface StopGroupDetails extends BoardBase {
	code: string;
	directions: StopDirection[];
	trainStationSlug: string | null;
}
export interface DirectoryData {
	places: {
		id: string;
		name: string;
		slug: string;
		coordinates: Coordinates;
		lines: { id: number | string; name: string; color?: string }[];
	}[];
	lines: { id: number | string; name: string; label: string }[];
	rankings?: Record<string, number>;
	metadataStale?: boolean;
}
