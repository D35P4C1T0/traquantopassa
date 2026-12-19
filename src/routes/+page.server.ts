import { getStopGroupsResource } from '#lib/server/stops-service.js';
import { getStationList } from '#lib/server/stations-service.js';
import * as logger from '#lib/logger.js';

export async function load() {
	const stations = getStationList().map(({ slug, name }) => ({ slug, name }));
	try {
		const { value, stale } = await getStopGroupsResource();
		return {
			stations,
			buses: value.map(({ code, name, slugs }) => ({ code, name, slug: slugs[0] })),
			stale,
		};
	} catch (error) {
		logger.error('Error while fetching bus stops', error);
		return { stations, buses: [], stale: true };
	}
}
