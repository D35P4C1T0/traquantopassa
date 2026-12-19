import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../../../tests/fixtures/bus.json';
vi.mock('$app/env/private', () => ({
	API_BASE_URL: 'https://bus.test',
	API_USERNAME: 'fixture',
	API_PASSWORD: 'fixture',
}));
import { getStops, getRoutes, getTrips, isApiTrip } from './trentino-trasporti-api.js';
afterEach(() => vi.unstubAllGlobals());
it('validates metadata shapes and HTTP status', async () => {
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(Response.json(fixture.stops))
		.mockResolvedValueOnce(Response.json({ error: 'bad' }))
		.mockResolvedValueOnce(new Response('error', { status: 401 }));
	vi.stubGlobal('fetch', fetch);
	expect(await getStops()).toEqual(fixture.stops);
	await expect(getRoutes()).rejects.toThrow('Invalid upstream');
	await expect(getTrips(1, 15)).rejects.toThrow('401');
});
it('validates trip dates and live values', () => {
	expect(isApiTrip(fixture.trips[0])).toBe(true);
	expect(isApiTrip({ ...fixture.trips[0], lastEventRecivedAt: 'bad' })).toBe(false);
	expect(isApiTrip({ ...fixture.trips[0], delay: null, lastEventRecivedAt: '' })).toBe(true);
});

it('filters disused stops with null routes and preserves valid stops', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () =>
			Response.json([...fixture.stops, { ...fixture.stops[0], stopId: 2, routes: null }]),
		),
	);
	expect(await getStops()).toEqual(fixture.stops);
});

it('groups platforms by stop code, averaging positions and combining lines', async () => {
	const { getStopGroups, getStopName } = await import('./stops-service.js');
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
