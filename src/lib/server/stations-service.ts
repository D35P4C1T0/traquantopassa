import stationsList from '#lib/server/stations-list.js';
import type { Station } from '#lib/Station.js';
import { getIdFromSlug, getStations, type RfiStation } from './rfi-api.js';

import { ResourceCache, METADATA_FRESH_MS, METADATA_MAX_AGE_MS } from './resource-cache.js';
const curated = new Map(stationsList.map((station) => [station.slug, station]));
const catalogCache = new ResourceCache<Map<string, RfiStation>>(
	METADATA_FRESH_MS,
	METADATA_MAX_AGE_MS,
	1,
);
const idCache = new ResourceCache<string | null>(60_000, 60_000);

export function getStationList() {
	return stationsList;
}

export async function getStationBySlug(slug: string): Promise<Station | null> {
	const known = curated.get(slug);
	if (known) return known;
	if (!/^[a-zA-Z0-9_-]+$/.test(slug)) return null;
	const catalog = await catalogCache.get(
		'catalog',
		async () => new Map((await getStations()).map((s) => [s.slug, s])),
	);
	const station = catalog.value.get(slug);
	if (!station) return null;
	const result = await idCache.get(slug, () => getIdFromSlug(slug));
	return result.value === null ? null : { ...station, id: result.value, railways: [] };
}
