import { getRoutesResource, getStopGroupsResource } from '#lib/server/bus.js';
import { getStationList } from '#lib/server/rfi.js';
import * as logger from '#lib/logger.js';

const round = (n: number) => Math.round(n * 1e5) / 1e5;

export async function load() {
	const stations = getStationList().map(({ slug, name, coordinates }) => ({
		id: 'train:' + slug,
		train: true,
		slug,
		name,
		detail: 'Stazione ferroviaria',
		lat: round(coordinates.latitude),
		lng: round(coordinates.longitude),
		routes: [] as number[],
	}));
	try {
		const [stops, routes] = await Promise.all([getStopGroupsResource(), getRoutesResource()]);
		const buses = stops.value.map(({ code, name, slugs, coordinates, routeIds }) => ({
			id: 'bus:' + code,
			train: false,
			slug: slugs[0],
			name,
			detail: `Bus · ${code}`,
			lat: round(coordinates.latitude),
			lng: round(coordinates.longitude),
			routes: [...routeIds],
		}));
		const lines = routes.value.map(({ id, name, longName, color }) => ({
			id,
			name,
			longName,
			color,
		}));
		return { stops: [...buses, ...stations], lines, stale: stops.stale || routes.stale };
	} catch (err) {
		logger.error('Error while fetching bus stops for map', err);
		return { stops: stations, lines: [], stale: true };
	}
}
