import { error } from '@sveltejs/kit';
import * as logger from '#lib/logger.js';
import { getStationBySlug } from './stations-service.js';
import { getTrains } from './trains-service.js';
import { getStopGroupsResource } from './stops-service.js';
import { getTrips } from './trips-service.js';
import { getStationForStop, getStopForStation } from './stops-stations-mapping.js';
import type { StationDetails, StopGroupDetails } from '#lib/Board.js';

function unavailable(message: string) {
	return (cause: unknown): never => {
		logger.error(message, cause);
		error(503);
	};
}

export async function getStationBoard(
	slug: string,
	departures?: string,
): Promise<{ details: StationDetails }> {
	if (departures && departures !== 'arrivi') error(404);
	const station = await getStationBySlug(slug).catch(unavailable('Error fetching station ' + slug));
	if (!station) error(404);
	const isDeparture = departures !== 'arrivi';
	const trains = await getTrains(station.id, isDeparture).catch(
		unavailable('Error fetching trains for ' + slug),
	);
	return {
		details: {
			id: station.id,
			name: station.name,
			canonicalSlug: station.slug,
			lastUpdatedAt: trains.cachedAt,
			stale: trains.stale,
			trains: trains.value,
			isDeparture,
			stopSlug: getStopForStation(station.slug),
		},
	};
}
export async function getStopBoard(slug: string): Promise<{ details: StopGroupDetails }> {
	const groups = await getStopGroupsResource().catch(unavailable('Error fetching stop metadata'));
	const group = groups.value.find((g) => g.slugs.includes(slug));
	if (!group) error(404);
	const results = await Promise.all(group.stops.map(getTrips)).catch(
		unavailable('Error fetching trips for ' + slug),
	);
	return {
		details: {
			name: group.name,
			code: group.code,
			canonicalSlug: group.slugs[0],
			lastUpdatedAt: new Date(Math.min(...results.map((r) => r.cachedAt.getTime()))),
			stale: results.some((r) => r.stale),
			partial: results.some((r) => r.partial),
			metadataStale: groups.stale || results.some((r) => r.metadataStale),
			directions: results.map((r) => r.value).sort((a, b) => a.name.localeCompare(b.name)),
			trainStationSlug: getStationForStop(group.slugs[0]),
		},
	};
}
