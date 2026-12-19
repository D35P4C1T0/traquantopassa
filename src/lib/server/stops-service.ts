import * as api from '#lib/server/trentino-trasporti-api.js';
import { ResourceCache, METADATA_FRESH_MS, METADATA_MAX_AGE_MS } from './resource-cache.js';
import type { StopGroup } from '#lib/StopGroup.js';
import customSlugs from '#lib/server/custom-slugs.js';
import customStopNames from '#lib/server/custom-stop-names.js';

const cache = new ResourceCache<StopGroup[]>(METADATA_FRESH_MS, METADATA_MAX_AGE_MS, 1);

// Gets auto-updated whenever the stopGroups cache expires
let stopNamesCache: Record<number, string> = {};

export function getStopName(id: number) {
	return stopNamesCache[id] || '';
}

export async function getStopGroups() {
	return (await getStopGroupsResource()).value;
}

export function getStopGroupsResource() {
	return cache.get('stops', loadStopGroups);
}

async function loadStopGroups() {
	const groups = new Map<string, StopGroup>();
	const names: Record<number, string> = {};
	for (const { stopId, stopCode, stopName, stopLat, stopLon, routes } of await api.getStops()) {
		const code = stopCode.replace(/\D/g, '');
		const name = customStopNames[code] ?? stopName;
		names[stopId] = name;
		let group = groups.get(code);
		if (!group) {
			const slug = customSlugs[code];
			group = {
				code,
				name,
				slugs: slug ? [slug, code] : [code],
				stops: [],
				routeIds: new Set(),
				coordinates: { latitude: 0, longitude: 0 },
			};
			groups.set(code, group);
		}
		group.stops.push({
			id: stopId,
			code: stopCode,
			coordinates: { latitude: stopLat, longitude: stopLon },
		});
		for (const route of routes) group.routeIds.add(route.routeId);
		group.coordinates.latitude += stopLat;
		group.coordinates.longitude += stopLon;
	}
	for (const { coordinates, stops } of groups.values()) {
		coordinates.latitude /= stops.length;
		coordinates.longitude /= stops.length;
	}
	stopNamesCache = names;
	return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}
