import * as api from '#lib/server/trentino-trasporti-api.js';
import { ResourceCache, METADATA_FRESH_MS, METADATA_MAX_AGE_MS } from './resource-cache.js';
import type { StopGroup } from '#lib/StopGroup.js';
import type { Stop } from '#lib/Stop.js';
import type { Coordinates } from '#lib/Coordinates.js';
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
	const stopGroups: StopGroup[] = [];

	// Fetch stops from the API
	const apiStops = await api.getStops();

	const newStopNamesCache: Record<number, string> = {};

	// Group stops by name
	for (const apiStop of apiStops) {
		const code = getCode(apiStop);
		const stop = createStop(apiStop);

		// Populate stop names cache
		newStopNamesCache[apiStop.stopId] = customStopNames[code] ?? apiStop.stopName;

		// Find existing stop group with the same stop code
		const existing = stopGroups.find((sg) => sg.code === code);

		if (existing) {
			existing.stops.push(stop);
			apiStop.routes.forEach((r) => existing.routeIds.add(r.routeId));
			existing.coordinates = calculateCoordinates(existing.stops);
		} else {
			const stopGroup = createStopGroup(code, apiStop);
			stopGroup.stops.push(stop);
			apiStop.routes.forEach((r) => stopGroup.routeIds.add(r.routeId));
			stopGroup.coordinates = calculateCoordinates(stopGroup.stops);
			stopGroups.push(stopGroup);
		}
	}

	// Sort by name
	stopGroups.sort((a, b) => a.name.localeCompare(b.name));

	// Save to cache
	stopNamesCache = newStopNamesCache;

	return stopGroups;
}

export async function getStopGroupBySlug(slug: string) {
	const stopGroups = await getStopGroups();
	return stopGroups.find((sg) => sg.slugs.includes(slug));
}

function getCode(apiStop: api.ApiStop) {
	// Keep only digits prefix
	return apiStop.stopCode.replace(/[^0-9]/g, '');
}

function createStop(apiStop: api.ApiStop): Stop {
	return {
		id: apiStop.stopId,
		code: apiStop.stopCode,
		coordinates: {
			latitude: apiStop.stopLat,
			longitude: apiStop.stopLon,
		},
	};
}

function createStopGroup(code: string, apiStop: api.ApiStop): StopGroup {
	// Use slug override as default slug if available
	const slugs = [code];
	const customSlug = customSlugs[code];
	if (customSlug) {
		slugs.splice(0, 0, customSlug);
	}

	let name = apiStop.stopName;
	if (customStopNames[code]) {
		name = customStopNames[code];
	}

	return {
		name,
		code,
		slugs,
		coordinates: null!, // will be filled later
		stops: [],
		routeIds: new Set(),
	};
}

function calculateCoordinates(stops: Stop[]) {
	const lat = stops.reduce((acc, stop) => acc + stop.coordinates.latitude, 0) / stops.length;
	const lon = stops.reduce((acc, stop) => acc + stop.coordinates.longitude, 0) / stops.length;

	return {
		latitude: lat,
		longitude: lon,
	} as Coordinates;
}
