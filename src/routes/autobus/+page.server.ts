import { getStopGroupsResource } from '#lib/server/stops-service.js';
import { getRoutesResource } from '#lib/server/routes-service.js';
import { getRankings } from '#lib/server/stops-ranking-service.js';
import { error } from '@sveltejs/kit';
import * as logger from '#lib/logger.js';

export async function load() {
	try {
		const [stops, routes] = await Promise.all([getStopGroupsResource(), getRoutesResource()]);
		return {
			places: stops.value.map(({ name, code, slugs, coordinates, routeIds }) => ({
				id: code,
				name,
				slug: slugs[0],
				coordinates,
				lines: routes.value.filter((r) => routeIds.has(r.id)),
			})),
			lines: routes.value.map((r) => ({
				id: r.id,
				name: r.name,
				label: r.name + ' - ' + r.longName,
			})),
			rankings: await getRankings(stops.value),
			metadataStale: stops.stale || routes.stale,
		};
	} catch (e) {
		logger.error('Error while fetching stops/routes', e);
		error(503);
	}
}
