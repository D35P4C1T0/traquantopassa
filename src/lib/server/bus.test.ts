import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../tests/fixtures/bus.json';

const config = vi.hoisted(() => ({
	API_BASE_URL: 'https://bus.test',
	API_USERNAME: 'fixture',
	API_PASSWORD: 'fixture',
	GOATCOUNTER_API_KEY: '',
	GOATCOUNTER_URL: '',
}));
vi.mock('$app/env/private', () => config);

const route = { id: 5, name: '5', longName: 'Centro - Povo', color: '#123456' };

beforeEach(() => {
	vi.resetModules();
	config.GOATCOUNTER_API_KEY = '';
	config.GOATCOUNTER_URL = '';
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('Trentino Trasporti API & stop grouping', () => {
	it('validates metadata shapes and HTTP status', async () => {
		const { fetchRoutes, fetchStops, fetchTrips } = await import('./bus.js');
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValueOnce(Response.json(fixture.stops))
				.mockResolvedValueOnce(Response.json({ error: 'bad' }))
				.mockResolvedValueOnce(new Response('error', { status: 401 })),
		);
		expect(await fetchStops()).toEqual(fixture.stops);
		await expect(fetchRoutes()).rejects.toThrow('Invalid upstream');
		await expect(fetchTrips(1, 15)).rejects.toThrow('401');
	});

	it('validates trip dates and live values', async () => {
		const { isApiTrip } = await import('./bus.js');
		expect(isApiTrip(fixture.trips[0])).toBe(true);
		expect(isApiTrip({ ...fixture.trips[0], lastEventRecivedAt: 'bad' })).toBe(false);
		expect(isApiTrip({ ...fixture.trips[0], delay: null, lastEventRecivedAt: '' })).toBe(true);
	});

	it('filters disused stops with null routes and preserves valid stops', async () => {
		const { fetchStops } = await import('./bus.js');
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				Response.json([...fixture.stops, { ...fixture.stops[0], stopId: 2, routes: null }]),
			),
		);
		expect(await fetchStops()).toEqual(fixture.stops);
	});

	it('groups platforms by stop code, averaging positions and combining lines', async () => {
		const { getStopGroups, getStopName } = await import('./bus.js');
		const stop = fixture.stops[0];
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				Response.json([
					{ ...stop, stopLat: 46, stopLon: 11 },
					{
						...stop,
						stopId: 4,
						stopCode: '20125s',
						stopLat: 48,
						stopLon: 13,
						routes: [{ routeId: 7 }],
					},
				]),
			),
		);
		const groups = await getStopGroups();
		expect(groups).toHaveLength(1);
		expect(groups[0]).toMatchObject({
			slugs: ['stazione', '20125'],
			coordinates: { latitude: 47, longitude: 12 },
			routeIds: new Set([5, 7]),
		});
		expect(getStopName(4)).toBe(stop.stopName);
	});
});

describe('trips mapping & caching', () => {
	it('isolates malformed trips and refuses all-invalid results', async () => {
		const { mapApiTrips } = await import('./bus.js');
		const result = mapApiTrips(
			[...fixture.trips, {}, { ...fixture.trips[0], routeId: 999 }],
			[route],
			1,
		);
		expect(result.trips).toHaveLength(1);
		expect(result.partial).toBe(true);
		for (const invalid of [
			{},
			{ ...fixture.trips[0], stopTimes: [] },
			{ ...fixture.trips[0], oraArrivoEffettivaAFermataSelezionata: 'bad' },
		]) {
			expect(() => mapApiTrips([invalid], [route], 1)).toThrow('No valid');
		}
		expect(() => mapApiTrips(fixture.trips, [route], 999)).toThrow('No valid');
		expect(mapApiTrips([], [route], 1)).toEqual({ trips: [], partial: false });
	});

	it('handles circular departures, terminus arrivals and repeated IDs', async () => {
		const { mapApiTrips } = await import('./bus.js');
		const trip = {
			...fixture.trips[0],
			lastSequenceDetection: 0,
			stopTimes: [
				...fixture.trips[0].stopTimes,
				{ stopId: 1, stopSequence: 3, arrivalTime: '13:00:00' },
			],
		};
		expect(mapApiTrips([trip], [route], 1).trips[0].isEndOfRouteForUser).toBe(false);
		const arriving = { ...trip, lastSequenceDetection: 2 };
		expect(mapApiTrips([arriving], [route], 1).trips[0].userStopSequenceNumber).toBe(3);
		const later = { ...trip, oraArrivoProgrammataAFermataSelezionata: '2026-09-28T13:08:00+02:00' };
		expect(mapApiTrips([trip, later], [route], 1).trips).toHaveLength(2);
		expect(mapApiTrips([trip, trip], [route], 1).partial).toBe(true);
	});

	it('recalculates cached countdown and live age without fetching again', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.parse('2026-09-28T12:00:00+02:00'));
		let failTrips = false;
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) => {
				if (url.includes('/routes')) return Response.json(fixture.routes);
				if (failTrips) throw new Error('offline');
				return Response.json(
					fixture.trips.map((t) => ({ ...t, lastEventRecivedAt: '2026-09-28T11:56:00+02:00' })),
				);
			}),
		);
		const { getTrips } = await import('./bus.js');
		const stop = { id: 1, code: '1n', coordinates: { latitude: 46, longitude: 11 } };
		const first = await getTrips(stop);
		expect(first.value.trips[0].minutes).toBe(10);
		expect(first.value.trips[0].expectedTime).toBe('12:10');
		expect(first.value.trips[0].isOutdated).toBe(false);
		vi.setSystemTime(Date.now() + 70_000);
		failTrips = true;
		const stale = await getTrips(stop);
		expect(stale.value.trips[0].minutes).toBe(9);
		expect(stale.stale).toBe(true);
		expect(stale.value.trips[0].isOutdated).toBe(true);
		expect(stale.cachedAt).toEqual(first.cachedAt);
	});

	it('recognizes previous trips and treats vehicle IDs as optional metadata', async () => {
		const { mapApiTrips } = await import('./bus.js');
		const previous = { ...fixture.trips[0], stopNext: 0, matricolaBus: 1234 };
		const mapped = mapApiTrips([previous], [route], 1).trips[0];
		expect(mapped.currentStopSequenceNumber).toBe(-1);
		expect(mapped.vehicleId).toBe('1234');
		for (const matricolaBus of [null, undefined, 'bad', -1, 1.5]) {
			expect(
				mapApiTrips([{ ...previous, matricolaBus }], [route], 1).trips[0].vehicleId,
			).toBeNull();
		}
		const scheduled = { ...previous, delay: null, lastSequenceDetection: 0 };
		expect(mapApiTrips([scheduled], [route], 1).trips[0].currentStopSequenceNumber).toBe(0);
	});

	it('filters bogus early predictions without marking intentional empty boards as invalid', async () => {
		const { mapApiTrips } = await import('./bus.js');
		const trip = {
			...fixture.trips[0],
			delay: -6,
			lastSequenceDetection: 4,
			stopTimes: Array.from({ length: 5 }, (_, i) => ({
				stopId: i + 1,
				stopSequence: i + 1,
				arrivalTime: '12:08:00',
			})),
		};
		expect(mapApiTrips([trip], [route], 1)).toEqual({ trips: [], partial: false });
		expect(mapApiTrips([{ ...trip, delay: -5 }], [route], 1).trips).toHaveLength(1);
		expect(mapApiTrips([{ ...trip, lastSequenceDetection: 3 }], [route], 1).trips).toHaveLength(1);
		expect(mapApiTrips([{ ...trip, lastSequenceDetection: 5 }], [route], 4).trips).toHaveLength(0);
		expect(mapApiTrips([{ ...trip, stopNext: 0 }], [route], 1).trips).toHaveLength(1);
		expect(mapApiTrips([trip, {}], [route], 1)).toEqual({ trips: [], partial: true });
		expect(() => mapApiTrips([{}], [route], 1)).toThrow('No valid');
	});

	it('names terminal directions and exposes live timestamps without requiring vehicle data', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) =>
				Response.json(url.includes('/routes') ? fixture.routes : fixture.trips),
			),
		);
		const { getTrips } = await import('./bus.js');
		const result = await getTrips({
			id: 1,
			code: '1c',
			coordinates: { latitude: 46, longitude: 11 },
		});
		expect(result.value.name).toBe('Capolinea');
		expect(result.value.trips[0].lastUpdatedTimestamp).toBe(
			Date.parse(fixture.trips[0].lastEventRecivedAt),
		);
		expect(result.value.trips[0].vehicleId).toBeNull();
	});
});

describe('getRankings', () => {
	it('never contacts analytics when unconfigured', async () => {
		const fetch = vi.fn();
		vi.stubGlobal('fetch', fetch);
		const { getRankings } = await import('./bus.js');
		expect(Object.keys(await getRankings([])).length).toBeGreaterThan(0);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('shares and caches fallback after configured analytics fails', async () => {
		config.GOATCOUNTER_API_KEY = 'fixture';
		config.GOATCOUNTER_URL = 'https://analytics.example';
		const fetch = vi.fn(async () => new Response('error', { status: 503 }));
		vi.stubGlobal('fetch', fetch);
		const { getRankings } = await import('./bus.js');
		await Promise.all([getRankings([]), getRankings([])]);
		await getRankings([]);
		expect(fetch).toHaveBeenCalledOnce();
	});

	it('combines visits by numeric code and alias', async () => {
		config.GOATCOUNTER_API_KEY = 'fixture';
		config.GOATCOUNTER_URL = 'https://analytics.example';
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				Response.json({
					hits: [
						{ path: '/20125', count: 3 },
						{ path: '/stazione', count: 5 },
						{ path: '/info', count: 7 },
					],
				}),
			),
		);
		const { getRankings } = await import('./bus.js');
		expect(
			await getRankings([
				{
					code: '20125',
					slugs: ['stazione', '20125'],
					name: 'Stazione',
					coordinates: { latitude: 46, longitude: 11 },
					routeIds: new Set(),
					stops: [],
				},
			]),
		).toEqual({ '20125': 8 });
	});

	it('defaults API_BASE_URL when unset and rejects non-stop slugs with 404 before fetching', async () => {
		config.API_BASE_URL = '';
		const fetch = vi.fn(async () => Response.json(fixture.routes));
		vi.stubGlobal('fetch', fetch);
		const { fetchRoutes, getStopBoard } = await import('./bus.js');
		await expect(getStopBoard('dev-sw.js')).rejects.toMatchObject({ status: 404 });
		expect(fetch).not.toHaveBeenCalled();
		await fetchRoutes();
		expect(fetch).toHaveBeenCalledWith(
			expect.stringMatching(/^https:\/\/app-tpl\.tndigit\.it\/gtlservice\/routes/),
			expect.any(Object),
		);
		config.API_BASE_URL = 'https://bus.test';
	});
});
