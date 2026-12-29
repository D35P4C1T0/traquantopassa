import {
	getHubSummaries,
	getRoutesResource,
	getStopGroupsResource,
	type HubSummary,
} from '#lib/server/bus.js';
import { getStationList } from '#lib/server/rfi.js';
import * as logger from '#lib/logger.js';
import type { Route, StopGroup } from '#lib/types.js';

const round = (n: number) => Math.round(n * 1e5) / 1e5;
const stations = getStationList().map(({ slug, name, coordinates }) => ({
	id: 'train:' + slug,
	train: true,
	slug,
	name,
	lat: round(coordinates.latitude),
	lng: round(coordinates.longitude),
	routes: [] as number[],
}));
type MapStop = (typeof stations)[number];
type MapLine = { id: number; name: string; longName: string; color: string };
let cachedStopsRef: StopGroup[] | null = null;
let cachedRoutesRef: Route[] | null = null;
let cachedStops: MapStop[] = stations;
let cachedLines: MapLine[] = [];
let cachedHubs: HubSummary[] = [];

export async function load() {
	try {
		const [stops, routes] = await Promise.all([getStopGroupsResource(), getRoutesResource()]);
		if (stops.value !== cachedStopsRef) {
			cachedStopsRef = stops.value;
			cachedStops = [
				...stops.value.map(({ code, name, slugs, coordinates, routeIds }) => ({
					id: 'bus:' + code,
					train: false,
					slug: slugs[0],
					name,
					lat: round(coordinates.latitude),
					lng: round(coordinates.longitude),
					routes: [...routeIds],
				})),
				...stations,
			];
			cachedHubs = getHubSummaries(stops.value);
		}
		if (routes.value !== cachedRoutesRef) {
			cachedRoutesRef = routes.value;
			cachedLines = routes.value.map(({ id, name, longName, color }) => ({
				id,
				name,
				longName,
				color,
			}));
		}
		return {
			stops: cachedStops,
			lines: cachedLines,
			hubs: cachedHubs,
			stale: stops.stale || routes.stale,
		};
	} catch (err) {
		logger.error('Error while fetching bus stops for map', err);
		return { stops: stations, lines: [], hubs: [], stale: true };
	}
}
