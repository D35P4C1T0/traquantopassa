import { getStopGroupsResource } from '#lib/server/bus.js';
import { getStationList } from '#lib/server/rfi.js';
import * as logger from '#lib/logger.js';
import type { StopGroup } from '#lib/types.js';

const round = (n: number) => Math.round(n * 1e4) / 1e4;
const stations = getStationList().map(({ id, slug, name, coordinates }) => ({
	id,
	slug,
	name,
	lat: round(coordinates.latitude),
	lng: round(coordinates.longitude),
}));
let cachedStopsRef: StopGroup[] | null = null;
let cachedBuses: { code: string; name: string; slug: string; lat: number; lng: number }[] = [];

export async function load() {
	try {
		const { value, stale } = await getStopGroupsResource();
		if (value !== cachedStopsRef) {
			cachedStopsRef = value;
			cachedBuses = value.map(({ code, name, slugs, coordinates }) => ({
				code,
				name,
				slug: slugs[0],
				lat: round(coordinates.latitude),
				lng: round(coordinates.longitude),
			}));
		}
		return { stations, buses: cachedBuses, stale };
	} catch (err) {
		logger.error('Error while fetching bus stops', err);
		return { stations, buses: [], stale: true };
	}
}
