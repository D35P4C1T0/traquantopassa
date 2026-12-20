import { getRankings, getRoutesResource, getStopGroupsResource } from '#lib/server/bus.js';
import { unavailable } from '#lib/server/util.js';

export async function load() {
	const [stops, routes] = await Promise.all([getStopGroupsResource(), getRoutesResource()]).catch(
		unavailable('Error while fetching stops/routes'),
	);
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
			label: `${r.name} - ${r.longName}`,
		})),
		rankings: await getRankings(stops.value),
		metadataStale: stops.stale || routes.stale,
	};
}
