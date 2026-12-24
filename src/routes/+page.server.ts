import { getStopGroupsResource } from '#lib/server/bus.js';
import { getStationList } from '#lib/server/rfi.js';
import * as logger from '#lib/logger.js';

const round = (n: number) => Math.round(n * 1e4) / 1e4;

export async function load() {
	const stations = getStationList().map(({ id, slug, name, coordinates }) => ({
		id,
		slug,
		name,
		lat: round(coordinates.latitude),
		lng: round(coordinates.longitude),
	}));
	try {
		const { value, stale } = await getStopGroupsResource();
		return {
			stations,
			buses: value.map(({ code, name, slugs, coordinates }) => ({
				code,
				name,
				slug: slugs[0],
				lat: round(coordinates.latitude),
				lng: round(coordinates.longitude),
			})),
			stale,
		};
	} catch (err) {
		logger.error('Error while fetching bus stops', err);
		return { stations, buses: [], stale: true };
	}
}
