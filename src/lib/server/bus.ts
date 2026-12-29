import * as env from '$app/env/private';
import { error } from '@sveltejs/kit';
import { distance } from '#lib/location-helpers.js';
import * as logger from '#lib/logger.js';
import type { Coordinates, Route, Stop, StopGroup, StopGroupDetails, Trip } from '#lib/types.js';
import {
	customSlugs,
	customStopNames,
	destinationHubs,
	getStationForStop,
	stopsRankingFallback,
	type DestinationHub,
} from './data.js';
import {
	arrayOf,
	elapsed,
	fetchChecked,
	finite,
	httpOrigin,
	int,
	isRecord,
	LIVE_FRESH_MS,
	LIVE_MAX_AGE_MS,
	METADATA_FRESH_MS,
	METADATA_MAX_AGE_MS,
	ResourceCache,
	text,
	unavailable,
	validDate,
} from './util.js';

type ApiStop = {
	stopId: number;
	stopName: string;
	town: string | null;
	stopCode: string;
	stopLat: number;
	stopLon: number;
	routes: { routeId: number }[];
};
type ApiRoute = {
	routeId: number;
	routeShortName: string;
	routeLongName: string;
	routeColor: string | null;
};
type ApiTrip = {
	tripId: string;
	routeId: number;
	oraArrivoEffettivaAFermataSelezionata: string;
	oraArrivoProgrammataAFermataSelezionata: string;
	stopNext: number | null;
	matricolaBus?: number | null;
	lastSequenceDetection: number;
	delay: number | null;
	lastEventRecivedAt: string;
	tripHeadsign: string;
	stopTimes: { stopId: number; stopSequence: number; arrivalTime: string }[];
};
export interface LiveBus {
	id: string;
	vehicleId: string | null;
	headsign: string;
	delay: number;
	lastUpdatedAt: number;
	stale: boolean;
	fromStop: string;
	toStop: string;
	stopSequence: number;
	totalStops: number;
	lat: number;
	lng: number;
	bearing: number;
}
export interface RouteLive {
	routeId: number;
	paths: [number, number][][];
	vehicles: LiveBus[];
	nextDeparture: string | null;
	updatedAt: number;
	stale: boolean;
}
type RouteTripRaw = {
	tripId: string;
	directionId?: number;
	delay: number | null;
	lastEventRecivedAt: string | null;
	lastSequenceDetection: number;
	matricolaBus?: number | null;
	stopNext?: number | null;
	tripHeadsign: string;
	stopTimes: { stopId: number; stopSequence: number; arrivalTime: string }[];
};

type StoredTrip = Omit<Trip, 'minutes' | 'isOutdated' | 'lastUpdatedTimestamp'> & {
	routeId: number;
	expectedAt: number;
	lastLiveAt: number | null;
	stopIds: number[];
	arrivalSeconds: number[];
};

export interface HubStopRef {
	id: string;
	code: string;
	slug: string;
	name: string;
	lat: number;
	lng: number;
	distanceM: number;
	walkMinutes: number;
}

export interface HubSummary {
	id: string;
	name: string;
	shortName: string;
	subtitle: string;
	kind: 'station' | 'uni';
	lat: number;
	lng: number;
	stopIds: string[];
	stops: HubStopRef[];
}

export interface GoOption {
	id: string;
	routeId: number;
	routeName: string;
	routeColor: string;
	destination: string;
	boardStop: HubStopRef;
	dropStop: HubStopRef;
	departureMinutes: number;
	departureTime: string;
	arrivalAtStopTime: string;
	arrivalTime: string;
	arrivalAtHubMs: number;
	totalMinutes: number;
	rideMinutes: number;
	delay: number | null;
	live: boolean;
	stale: boolean;
	path: [number, number][];
}

export interface GoPlan {
	hub: HubSummary;
	origin: { lat: number; lng: number };
	boardStops: (HubStopRef & {
		rank: number;
		bestArrivalTime: string;
		bestLine: string;
		bestColor: string;
	})[];
	options: GoOption[];
	updatedAt: number;
}

const romeHmFmt = new Intl.DateTimeFormat('it-IT', {
	timeZone: 'Europe/Rome',
	hour: '2-digit',
	minute: '2-digit',
});
const romeHmsFmt = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Europe/Rome',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hour12: false,
});
const numericCollator = new Intl.Collator(undefined, { numeric: true });
const nameCollator = new Intl.Collator();

const routeColors: Record<string, string> = {
	'5/': '#F5C500',
	CM: '#F5C500',
	'18': '#8ea24c',
	G: '#542774',
	M: '#074E3C',
	L1: '#f5c500',
	L2: '#da9694',
	L3: '#92d050',
	L4: '#95b3d7',
};
const directions: Record<string, string> = {
	z: '» Periferia',
	x: '» Centro',
	c: 'Capolinea',
	s: 'Sud',
	n: 'Nord',
	o: 'Ovest',
	e: 'Est',
};

const stopsCache = new ResourceCache<StopGroup[]>(METADATA_FRESH_MS, METADATA_MAX_AGE_MS, 1);
const routesCache = new ResourceCache<Route[]>(METADATA_FRESH_MS, METADATA_MAX_AGE_MS, 1);
const tripsCache = new ResourceCache<{ name: string; trips: StoredTrip[]; partial: boolean }>(
	LIVE_FRESH_MS,
	LIVE_MAX_AGE_MS,
);
const routeLiveCache = new ResourceCache<RouteTripRaw[]>(LIVE_FRESH_MS, LIVE_MAX_AGE_MS);
const routePathsCache = new ResourceCache<[number, number][][]>(
	METADATA_FRESH_MS,
	METADATA_MAX_AGE_MS,
);
const rankingsCache = new ResourceCache<Record<string, number>>(300_000, 300_000, 1);
let stopNames: Record<number, string> = {};
let stopToGroup: Record<number, { code: string; coordinates: Coordinates }> = {};
let slugToGroup = new Map<string, StopGroup>();

const isApiStop = (v: unknown): v is ApiStop =>
	isRecord(v) &&
	finite(v.stopId) &&
	text(v.stopName) &&
	(v.town === null || text(v.town)) &&
	text(v.stopCode) &&
	finite(v.stopLat) &&
	Math.abs(v.stopLat) <= 90 &&
	finite(v.stopLon) &&
	Math.abs(v.stopLon) <= 180 &&
	Array.isArray(v.routes) &&
	v.routes.every((r) => isRecord(r) && finite(r.routeId));

const isApiRoute = (v: unknown): v is ApiRoute =>
	isRecord(v) &&
	finite(v.routeId) &&
	text(v.routeShortName) &&
	text(v.routeLongName) &&
	(v.routeColor === null ||
		v.routeColor === '' ||
		(text(v.routeColor) && /^[a-f0-9]{6}$/i.test(v.routeColor)));

export const isApiTrip = (v: unknown): v is ApiTrip =>
	isRecord(v) &&
	text(v.tripId) &&
	finite(v.routeId) &&
	validDate(v.oraArrivoEffettivaAFermataSelezionata) &&
	validDate(v.oraArrivoProgrammataAFermataSelezionata) &&
	int(v.lastSequenceDetection, 0) &&
	(v.delay === null || (finite(v.delay) && validDate(v.lastEventRecivedAt))) &&
	text(v.tripHeadsign) &&
	Array.isArray(v.stopTimes) &&
	v.stopTimes.length > 0 &&
	v.stopTimes.every(
		(s) =>
			isRecord(s) &&
			finite(s.stopId) &&
			int(s.stopSequence, 1) &&
			text(s.arrivalTime) &&
			/^\d{2}:\d{2}:\d{2}$/.test(s.arrivalTime),
	);

async function request(path: string, label: string, timeout = 10_000): Promise<unknown> {
	const base = httpOrigin(env.API_BASE_URL || 'https://app-tpl.tndigit.it', 'API_BASE_URL');
	const auth =
		'Basic ' +
		Buffer.from(
			(env.API_USERNAME || 'mittmobile') + ':' + (env.API_PASSWORD || 'ecGsp.RHB3'),
		).toString('base64');
	const start = performance.now();
	logger.info('Fetching ' + label);
	const res = await fetchChecked(base + '/gtlservice/' + path, {
		headers: { Authorization: auth },
		signal: AbortSignal.timeout(timeout),
	});
	const data: unknown = await res.json();
	logger.info(`Fetched ${label} in ${elapsed(start)} ms`);
	return data;
}

export async function fetchStops() {
	const raw = await request('stops?type=U', 'stops');
	if (!Array.isArray(raw)) throw new Error('Invalid stops payload');
	// Disused stops may omit routes; normalize before validating.
	const list = arrayOf(
		raw.map((s: unknown) => (isRecord(s) && s.routes == null ? { ...s, routes: [] } : s)),
		isApiStop,
	);
	return list.filter(
		(s) =>
			/^\d+[a-z-]*$/.test(s.stopCode) &&
			s.routes.length > 0 &&
			(s.town === 'Trento' ||
				s.town === 'Lavis' ||
				(s.town === null &&
					s.stopLat > 46 &&
					s.stopLat < 46.1815 &&
					s.stopLon > 11.04 &&
					s.stopLon < 11.2)),
	);
}

export const fetchRoutes = async () =>
	arrayOf(await request('routes?areas=23', 'routes'), isApiRoute);

export async function fetchTrips(stopId: number, limit: number) {
	const data = await request(
		`trips_new?limit=${limit}&stopId=${stopId}&type=U`,
		`trips for ${stopId}`,
		6_000,
	);
	if (!Array.isArray(data)) throw new Error('Invalid trips payload');
	return data;
}

export const getStopName = (id: number) => stopNames[id] || '';
export const getStopGroups = async () => (await getStopGroupsResource()).value;

export function getStopGroupsResource() {
	return stopsCache.get('stops', async () => {
		const groups = new Map<string, StopGroup>();
		const names: Record<number, string> = {};
		for (const { stopId, stopCode, stopName, stopLat, stopLon, routes } of await fetchStops()) {
			const code = stopCode.replace(/\D/g, '');
			const name = customStopNames[code] ?? stopName;
			names[stopId] = name;
			let g = groups.get(code);
			if (!g) {
				const slug = customSlugs[code];
				g = {
					code,
					name,
					slugs: slug ? [slug, code] : [code],
					stops: [],
					routeIds: new Set(),
					coordinates: { latitude: 0, longitude: 0 },
				};
				groups.set(code, g);
			}
			g.stops.push({
				id: stopId,
				code: stopCode,
				coordinates: { latitude: stopLat, longitude: stopLon },
			});
			for (const r of routes) g.routeIds.add(r.routeId);
			g.coordinates.latitude += stopLat;
			g.coordinates.longitude += stopLon;
		}
		const byStopId: Record<number, { code: string; coordinates: Coordinates }> = {};
		const bySlug = new Map<string, StopGroup>();
		for (const g of groups.values()) {
			g.coordinates.latitude /= g.stops.length;
			g.coordinates.longitude /= g.stops.length;
			for (const s of g.stops) byStopId[s.id] = { code: g.code, coordinates: g.coordinates };
			for (const slug of g.slugs) bySlug.set(slug, g);
		}
		stopNames = names;
		stopToGroup = byStopId;
		slugToGroup = bySlug;
		return [...groups.values()].sort((a, b) => nameCollator.compare(a.name, b.name));
	});
}

export const getRoutesResource = () =>
	routesCache.get('routes', async () =>
		(await fetchRoutes())
			.map(({ routeId: id, routeShortName: name, routeLongName: longName, routeColor }) => ({
				id,
				name,
				longName,
				color: routeColors[name] ?? '#' + (routeColor || '1f1a17'),
			}))
			.sort((a, b) => numericCollator.compare(a.name, b.name)),
	);

export function mapApiTrips(rawTrips: unknown[], routes: Route[], userStopId: number) {
	const trips: StoredTrip[] = [];
	const byId = new Map(routes.map((r) => [r.id, r]));
	const seen = new Set<string>();
	for (const raw of rawTrips) {
		if (!isApiTrip(raw)) continue;
		const route = byId.get(raw.routeId);
		const userStop = raw.stopTimes.find((s) => s.stopId === userStopId);
		if (!route || !userStop) continue;
		const expectedAt = Date.parse(raw.oraArrivoEffettivaAFermataSelezionata);
		const end = raw.stopTimes.at(-1)!;
		let isEnd = end.stopId === userStopId;
		if (isEnd && raw.stopTimes[0].stopId === end.stopId)
			isEnd = raw.lastSequenceDetection > 1 || romeHmsFmt.format(expectedAt) === end.arrivalTime;
		const id = raw.tripId + '-' + Date.parse(raw.oraArrivoProgrammataAFermataSelezionata);
		if (seen.has(id)) continue;
		seen.add(id);
		trips.push({
			id,
			routeId: route.id,
			routeName: route.name,
			routeColor: route.color,
			destination: raw.tripHeadsign,
			expectedAt,
			expectedTime: romeHmFmt.format(expectedAt),
			lastLiveAt: raw.delay === null ? null : Date.parse(raw.lastEventRecivedAt),
			delay: raw.delay,
			// A live bus with no next stop is still completing its previous trip.
			currentStopSequenceNumber:
				raw.stopNext === 0 && raw.delay !== null ? -1 : raw.lastSequenceDetection,
			vehicleId: int(raw.matricolaBus, 0) ? String(raw.matricolaBus) : null,
			userStopSequenceNumber: isEnd ? end.stopSequence : userStop.stopSequence,
			isEndOfRouteForUser: isEnd,
			stopIds: raw.stopTimes.map((s) => s.stopId),
			arrivalSeconds: raw.stopTimes.map((s) => hmsToSeconds(s.arrivalTime)),
			stopTimes: raw.stopTimes.map((s) => ({
				name: getStopName(s.stopId) || `Fermata ${s.stopId}`,
				time: s.arrivalTime.slice(0, 5),
			})),
		});
	}
	if (rawTrips.length && !trips.length) throw new Error('No valid bus trips in upstream response');
	const partial = trips.length !== rawTrips.length;
	if (partial) logger.warn('Skipped invalid or duplicate bus trips');
	const visible = trips.filter(
		(t) =>
			!(
				t.delay !== null &&
				t.delay < -5 &&
				(t.userStopSequenceNumber - t.currentStopSequenceNumber < -2 ||
					t.currentStopSequenceNumber === t.stopTimes.length)
			),
	);
	return { trips: visible, partial };
}

async function getStoredTrips(stop: Stop, routes: Route[]) {
	return tripsCache.get(String(stop.id), async () => ({
		name: directions[stop.code.slice(-1)] ?? '',
		...mapApiTrips(await fetchTrips(stop.id, 16), routes, stop.id),
	}));
}

export async function getTrips(stop: Stop) {
	const metadata = await getRoutesResource();
	const res = await getStoredTrips(stop, metadata.value);
	const now = Date.now();
	return {
		...res,
		value: {
			name: res.value.name,
			trips: res.value.trips.map((stored) => {
				const { expectedAt, lastLiveAt, ...rest } = stored;
				// Strip internal routing arrays from the public Trip payload.
				const t: Omit<Trip, 'minutes' | 'isOutdated' | 'lastUpdatedTimestamp'> = {
					id: rest.id,
					routeName: rest.routeName,
					routeColor: rest.routeColor,
					destination: rest.destination,
					expectedTime: rest.expectedTime,
					vehicleId: rest.vehicleId,
					delay: rest.delay,
					currentStopSequenceNumber: rest.currentStopSequenceNumber,
					userStopSequenceNumber: rest.userStopSequenceNumber,
					isEndOfRouteForUser: rest.isEndOfRouteForUser,
					stopTimes: rest.stopTimes,
				};
				return {
					...t,
					minutes: Math.max(0, Math.ceil((expectedAt - now) / 60_000)),
					lastUpdatedTimestamp: lastLiveAt,
					isOutdated: lastLiveAt !== null && now - lastLiveAt > 300_000,
				};
			}),
		},
		partial: res.value.partial,
		metadataStale: metadata.stale,
	};
}

export async function getRankings(stops: StopGroup[]) {
	if (!env.GOATCOUNTER_API_KEY || !env.GOATCOUNTER_URL) return stopsRankingFallback;
	return (
		await rankingsCache.get('rankings', async () => {
			try {
				const start = new Date(Date.now() - 30 * 86_400_000).toISOString();
				const url = `${httpOrigin(env.GOATCOUNTER_URL!, 'GOATCOUNTER_URL')}/api/v0/stats/hits?start=${encodeURIComponent(start)}`;
				const ts = performance.now();
				logger.info('Fetching stops ranking from API');
				const data: unknown = await (
					await fetchChecked(url, {
						headers: { Authorization: 'Bearer ' + env.GOATCOUNTER_API_KEY },
						signal: AbortSignal.timeout(3_000),
					})
				).json();
				if (!isRecord(data) || !Array.isArray(data.hits)) throw new Error('Invalid rankings');
				logger.info(`Fetched stops ranking in ${elapsed(ts)} ms`);
				const codes = new Map<string, string>();
				for (const s of stops) for (const slug of s.slugs) codes.set(slug, s.code);
				const rankings: Record<string, number> = {};
				for (const hit of data.hits) {
					if (!isRecord(hit) || !text(hit.path) || !finite(hit.count))
						throw new Error('Invalid ranking entry');
					const code = codes.get(/^\/(\w+)/.exec(hit.path)?.[1] ?? '');
					if (code) rankings[code] = (rankings[code] ?? 0) + hit.count;
				}
				return rankings;
			} catch (err) {
				logger.error('Error while fetching most visited stops', err);
				return stopsRankingFallback;
			}
		})
	).value;
}

export async function getStopBoard(slug: string): Promise<{ details: StopGroupDetails }> {
	if (!/^[a-z0-9]+$/i.test(slug)) error(404);
	const groups = await getStopGroupsResource().catch(unavailable('Error fetching stop metadata'));
	const group = slugToGroup.get(slug);
	if (!group) error(404);
	const results = await Promise.all(group.stops.map(getTrips)).catch(
		unavailable('Error fetching trips for ' + slug),
	);
	return {
		details: {
			name: group.name,
			code: group.code,
			canonicalSlug: group.slugs[0],
			lastUpdatedAt: new Date(Math.min(...results.map((r) => r.cachedAt.getTime()))),
			stale: results.some((r) => r.stale),
			partial: results.some((r) => r.partial),
			metadataStale: groups.stale || results.some((r) => r.metadataStale),
			directions: results.map((r) => r.value).sort((a, b) => a.name.localeCompare(b.name)),
			trainStationSlug: getStationForStop(group.slugs[0]),
		},
	};
}

const isRouteTripRaw = (v: unknown): v is RouteTripRaw =>
	isRecord(v) &&
	text(v.tripId) &&
	int(v.lastSequenceDetection, 0) &&
	text(v.tripHeadsign) &&
	Array.isArray(v.stopTimes) &&
	v.stopTimes.length > 1 &&
	v.stopTimes.every(
		(s) =>
			isRecord(s) &&
			finite(s.stopId) &&
			int(s.stopSequence, 1) &&
			text(s.arrivalTime) &&
			/^\d{2}:\d{2}:\d{2}$/.test(s.arrivalTime),
	);

function hmsToSeconds(hms: string) {
	const [h, m, s] = hms.split(':').map(Number);
	return h * 3600 + m * 60 + s;
}

const romeSeconds = (now: number) => hmsToSeconds(romeHmsFmt.format(now));

function extractRouteEdges(trips: RouteTripRaw[]): [number, number][][] {
	const edges = new Map<string, [number, number][]>();
	for (const trip of trips) {
		for (let i = 0; i < trip.stopTimes.length - 1; i++) {
			const a = stopToGroup[trip.stopTimes[i].stopId];
			const b = stopToGroup[trip.stopTimes[i + 1].stopId];
			if (!a || !b || a.code === b.code) continue;
			const key = a.code < b.code ? `${a.code}:${b.code}` : `${b.code}:${a.code}`;
			if (edges.has(key)) continue;
			edges.set(key, [
				[a.coordinates.longitude, a.coordinates.latitude],
				[b.coordinates.longitude, b.coordinates.latitude],
			]);
		}
	}
	return [...edges.values()];
}

export async function getRouteLive(routeId: number): Promise<RouteLive> {
	if (!int(routeId, 1)) error(404);
	const [routes] = await Promise.all([getRoutesResource(), getStopGroupsResource()]).catch(
		unavailable('Error fetching route metadata'),
	);
	if (!routes.value.some((r) => r.id === routeId)) error(404);

	const routeKey = String(routeId);
	const fetchRouteTrips = async (limit: number) => {
		const raw = await request(
			`trips_new?routeId=${routeId}&type=U&limit=${limit}`,
			`route trips for ${routeId}`,
			8_000,
		);
		if (!Array.isArray(raw)) throw new Error('Invalid route trips payload');
		return raw.filter(isRouteTripRaw);
	};

	const [res, pathsRes] = await Promise.all([
		routeLiveCache.get(routeKey, () => fetchRouteTrips(20)),
		routePathsCache.get(routeKey, async () => extractRouteEdges(await fetchRouteTrips(100))),
	]).catch(unavailable('Error fetching route trips'));

	const now = Date.now();
	const nowSec = romeSeconds(now);
	const seen = new Map<string, LiveBus>();
	for (const trip of res.value) {
		if (
			trip.delay === null ||
			!finite(trip.delay) ||
			!validDate(trip.lastEventRecivedAt) ||
			trip.stopNext === 0 ||
			trip.lastSequenceDetection < 1
		) {
			continue;
		}
		const lastUpdatedAt = Date.parse(trip.lastEventRecivedAt);
		if (now - lastUpdatedAt > 15 * 60_000) continue;
		const idx = trip.stopTimes.findIndex((s) => s.stopSequence === trip.lastSequenceDetection);
		if (idx < 0 || idx >= trip.stopTimes.length - 1) continue;
		const from = trip.stopTimes[idx];
		const to = trip.stopTimes[idx + 1];
		const c0 = stopToGroup[from.stopId]?.coordinates;
		const c1 = stopToGroup[to.stopId]?.coordinates;
		if (!c0 || !c1) continue;

		const t0 = hmsToSeconds(from.arrivalTime) + trip.delay * 60;
		const t1 = hmsToSeconds(to.arrivalTime) + trip.delay * 60;
		const rawFrac = t1 > t0 ? (nowSec - t0) / (t1 - t0) : 0.45;
		const frac = Math.max(0.15, Math.min(0.9, rawFrac));
		const lat = c0.latitude + (c1.latitude - c0.latitude) * frac;
		const lng = c0.longitude + (c1.longitude - c0.longitude) * frac;
		const dy = c1.latitude - c0.latitude;
		const dx = (c1.longitude - c0.longitude) * Math.cos((c0.latitude * Math.PI) / 180);
		const bearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
		const vehicleId = int(trip.matricolaBus, 0) ? String(trip.matricolaBus) : null;
		const key = vehicleId ?? trip.tripId;
		const existing = seen.get(key);
		if (existing && existing.lastUpdatedAt >= lastUpdatedAt) continue;
		seen.set(key, {
			id: key,
			vehicleId,
			headsign: trip.tripHeadsign,
			delay: trip.delay,
			lastUpdatedAt,
			stale: now - lastUpdatedAt > 300_000,
			fromStop: getStopName(from.stopId) || `Fermata ${from.stopId}`,
			toStop: getStopName(to.stopId) || `Fermata ${to.stopId}`,
			stopSequence: trip.lastSequenceDetection,
			totalStops: trip.stopTimes.length,
			lat,
			lng,
			bearing,
		});
	}

	const nextDeparture =
		seen.size === 0 && res.value.length > 0
			? res.value[0].stopTimes[0].arrivalTime.slice(0, 5)
			: null;

	return {
		routeId,
		paths: pathsRes.value,
		vehicles: [...seen.values()],
		nextDeparture,
		updatedAt: res.cachedAt.getTime(),
		stale: res.stale,
	};
}

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;
const walkMinutesFor = (meters: number) => (meters < 45 ? 0 : Math.max(1, Math.round(meters / 75)));

function resolveHubStops(hub: DestinationHub, groups: StopGroup[]) {
	const ranked = groups
		.map((g) => ({ g, d: Math.round(distance(hub.coordinates, g.coordinates)) }))
		.sort((a, b) => a.d - b.d);
	let picked = ranked.filter((x) => x.d <= hub.radiusM).slice(0, hub.maxStops);
	if (!picked.length) picked = ranked.filter((x) => x.d <= 2_000).slice(0, 2);
	return picked.map(({ g, d }) => ({
		group: g,
		ref: {
			id: 'bus:' + g.code,
			code: g.code,
			slug: g.slugs[0],
			name: g.name,
			lat: round5(g.coordinates.latitude),
			lng: round5(g.coordinates.longitude),
			distanceM: d,
			walkMinutes: walkMinutesFor(d),
		} satisfies HubStopRef,
	}));
}

export function getHubSummaries(groups: StopGroup[]): HubSummary[] {
	return destinationHubs.map((hub) => {
		const resolved = resolveHubStops(hub, groups);
		return {
			id: hub.id,
			name: hub.name,
			shortName: hub.shortName,
			subtitle: hub.subtitle,
			kind: hub.kind,
			lat: round5(hub.coordinates.latitude),
			lng: round5(hub.coordinates.longitude),
			stopIds: resolved.map((x) => x.ref.id),
			stops: resolved.map((x) => x.ref),
		};
	});
}

export async function planTripsToHub(hubId: string, origin: Coordinates): Promise<GoPlan> {
	const hub = destinationHubs.find((h) => h.id === hubId);
	if (!hub) error(404);
	const [groupsRes, routesRes] = await Promise.all([
		getStopGroupsResource(),
		getRoutesResource(),
	]).catch(unavailable('Error fetching transit metadata for destination'));

	const groups = groupsRes.value;
	const routes = routesRes.value;
	const destEntries = resolveHubStops(hub, groups);
	const hubSummary: HubSummary = {
		id: hub.id,
		name: hub.name,
		shortName: hub.shortName,
		subtitle: hub.subtitle,
		kind: hub.kind,
		lat: round5(hub.coordinates.latitude),
		lng: round5(hub.coordinates.longitude),
		stopIds: destEntries.map((x) => x.ref.id),
		stops: destEntries.map((x) => x.ref),
	};

	const destCodes = new Set(destEntries.map((x) => x.group.code));
	const destRoutes = new Set<number>();
	const destByStopId = new Map<number, HubStopRef>();
	for (const { group, ref } of destEntries) {
		for (const rid of group.routeIds) destRoutes.add(rid);
		for (const s of group.stops) destByStopId.set(s.id, ref);
	}

	const originCandidates = groups
		.filter((g) => {
			if (destCodes.has(g.code)) return false;
			for (const rid of g.routeIds) if (destRoutes.has(rid)) return true;
			return false;
		})
		.map((g) => {
			const d = Math.round(distance(origin, g.coordinates));
			return {
				group: g,
				ref: {
					id: 'bus:' + g.code,
					code: g.code,
					slug: g.slugs[0],
					name: g.name,
					lat: round5(g.coordinates.latitude),
					lng: round5(g.coordinates.longitude),
					distanceM: d,
					walkMinutes: walkMinutesFor(d),
				} satisfies HubStopRef,
			};
		})
		.filter((x) => x.ref.distanceM <= 1_400)
		.sort((a, b) => a.ref.distanceM - b.ref.distanceM)
		.slice(0, 8);

	const platformTasks: { boardRef: HubStopRef; stop: Stop }[] = [];
	for (const { group, ref } of originCandidates) {
		for (const stop of group.stops) {
			if (platformTasks.length < 16) platformTasks.push({ boardRef: ref, stop });
		}
	}

	const fetched = await Promise.allSettled(
		platformTasks.map(async ({ boardRef, stop }) => ({
			boardRef,
			stop,
			res: await getStoredTrips(stop, routes),
		})),
	);

	const now = Date.now();
	const rawOptions: GoOption[] = [];
	for (const item of fetched) {
		if (item.status !== 'fulfilled') continue;
		const { boardRef, stop, res } = item.value;
		for (const trip of res.value.trips) {
			if (!destRoutes.has(trip.routeId)) continue;
			const waitMs = trip.expectedAt - now;
			// Require the user to be able to reach the boarding stop before departure (45s brisk-walk margin).
			if (waitMs < boardRef.walkMinutes * 60_000 - 45_000) continue;

			const boardIdx =
				trip.stopIds[trip.userStopSequenceNumber - 1] === stop.id
					? trip.userStopSequenceNumber - 1
					: trip.stopIds.indexOf(stop.id);
			if (boardIdx < 0) continue;

			let bestDestIdx = -1;
			let bestDrop: HubStopRef | null = null;
			let bestArrivalStopMs = Infinity;
			let bestArrivalHubMs = Infinity;

			for (let j = boardIdx + 1; j < trip.stopIds.length; j++) {
				const dropRef = destByStopId.get(trip.stopIds[j]);
				if (!dropRef) continue;
				let rideSec = trip.arrivalSeconds[j] - trip.arrivalSeconds[boardIdx];
				if (rideSec < 0) rideSec += 86_400;
				// Ignore anomalous >2h urban wraparound.
				if (rideSec > 7_200) continue;
				const arrivalStopMs = trip.expectedAt + rideSec * 1_000;
				const arrivalHubMs = arrivalStopMs + dropRef.walkMinutes * 60_000;
				if (arrivalHubMs < bestArrivalHubMs) {
					bestDestIdx = j;
					bestDrop = dropRef;
					bestArrivalStopMs = arrivalStopMs;
					bestArrivalHubMs = arrivalHubMs;
				}
			}
			if (!bestDrop || bestDestIdx < 0) continue;

			const path: [number, number][] = [];
			for (let k = boardIdx; k <= bestDestIdx; k++) {
				const coord = stopToGroup[trip.stopIds[k]]?.coordinates;
				if (!coord) continue;
				const pt: [number, number] = [round5(coord.longitude), round5(coord.latitude)];
				const prev = path.at(-1);
				if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) path.push(pt);
			}

			const live = trip.delay !== null;
			const stale = res.stale || (trip.lastLiveAt !== null && now - trip.lastLiveAt > 300_000);
			rawOptions.push({
				id: `${trip.id}:${boardRef.code}:${bestDrop.code}`,
				routeId: trip.routeId,
				routeName: trip.routeName,
				routeColor: trip.routeColor,
				destination: trip.destination,
				boardStop: boardRef,
				dropStop: bestDrop,
				departureMinutes: Math.max(0, Math.ceil(waitMs / 60_000)),
				departureTime: trip.expectedTime,
				arrivalAtStopTime: romeHmFmt.format(bestArrivalStopMs),
				arrivalTime: romeHmFmt.format(bestArrivalHubMs),
				arrivalAtHubMs: bestArrivalHubMs,
				totalMinutes: Math.max(1, Math.ceil((bestArrivalHubMs - now) / 60_000)),
				rideMinutes: Math.max(1, Math.round((bestArrivalStopMs - trip.expectedAt) / 60_000)),
				delay: trip.delay,
				live,
				stale,
				path,
			});
		}
	}

	rawOptions.sort(
		(a, b) =>
			a.arrivalAtHubMs - b.arrivalAtHubMs ||
			a.totalMinutes - b.totalMinutes ||
			a.boardStop.walkMinutes - b.boardStop.walkMinutes,
	);

	const dedup = new Map<string, GoOption>();
	for (const opt of rawOptions) {
		// One entry per physical bus arrival (sort order keeps the earliest arrival / shortest walk).
		const tripKey = `${opt.routeName}:${opt.dropStop.code}:${opt.arrivalAtStopTime}`;
		if (!dedup.has(tripKey)) dedup.set(tripKey, opt);
	}
	const options = [...dedup.values()].slice(0, 8);

	const boardByCode = new Map<
		string,
		HubStopRef & { rank: number; bestArrivalTime: string; bestLine: string; bestColor: string }
	>();
	for (const opt of options) {
		if (!boardByCode.has(opt.boardStop.code)) {
			boardByCode.set(opt.boardStop.code, {
				...opt.boardStop,
				rank: boardByCode.size + 1,
				bestArrivalTime: opt.arrivalTime,
				bestLine: opt.routeName,
				bestColor: opt.routeColor,
			});
		}
	}

	return {
		hub: hubSummary,
		origin: { lat: round5(origin.latitude), lng: round5(origin.longitude) },
		boardStops: [...boardByCode.values()],
		options,
		updatedAt: now,
	};
}
