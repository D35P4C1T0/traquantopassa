import { getRankings, getRoutesResource, getStopGroupsResource } from '#lib/server/bus.js';
import { unavailable } from '#lib/server/util.js';
import type { DirectoryData, Route, StopGroup } from '#lib/types.js';

const round = (n: number) => Math.round(n * 1e5) / 1e5;
let cachedStopsRef: StopGroup[] | null = null;
let cachedRoutesRef: Route[] | null = null;
let cachedProjection: Pick<DirectoryData, 'places' | 'lines'> = { places: [], lines: [] };

export async function load() {
	const [stops, routes] = await Promise.all([getStopGroupsResource(), getRoutesResource()]).catch(
		unavailable('Error while fetching stops/routes'),
	);
	if (stops.value !== cachedStopsRef || routes.value !== cachedRoutesRef) {
		cachedStopsRef = stops.value;
		cachedRoutesRef = routes.value;
		const routeOrder = new Map(routes.value.map((r, i) => [r.id, i]));
		cachedProjection = {
			places: stops.value.map(({ name, code, slugs, coordinates, routeIds }) => ({
				id: code,
				name,
				slug: slugs[0],
				lat: round(coordinates.latitude),
				lng: round(coordinates.longitude),
				lineIds: [...routeIds]
					.filter((id) => routeOrder.has(id))
					.sort((a, b) => routeOrder.get(a)! - routeOrder.get(b)!),
			})),
			lines: routes.value.map((r) => ({
				id: r.id,
				name: r.name,
				label: `${r.name} - ${r.longName}`,
				color: r.color,
			})),
		};
	}
	return {
		...cachedProjection,
		rankings: await getRankings(stops.value),
		metadataStale: stops.stale || routes.stale,
	};
}
