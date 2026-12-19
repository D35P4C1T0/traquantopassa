import { beforeEach, afterEach, expect, it, vi } from 'vitest';
const config = vi.hoisted(() => ({ GOATCOUNTER_API_KEY: '', GOATCOUNTER_URL: '' }));
vi.mock('$app/env/private', () => config);
beforeEach(() => {
	vi.resetModules();
	config.GOATCOUNTER_API_KEY = '';
	config.GOATCOUNTER_URL = '';
});
afterEach(() => vi.unstubAllGlobals());
it('never contacts analytics when unconfigured', async () => {
	const fetch = vi.fn();
	vi.stubGlobal('fetch', fetch);
	const { getRankings } = await import('./stops-ranking-service.js');
	expect(Object.keys(await getRankings([])).length).toBeGreaterThan(0);
	expect(fetch).not.toHaveBeenCalled();
});
it('shares and caches fallback after configured analytics fails', async () => {
	config.GOATCOUNTER_API_KEY = 'fixture';
	config.GOATCOUNTER_URL = 'https://analytics.example';
	const fetch = vi.fn(async () => new Response('error', { status: 503 }));
	vi.stubGlobal('fetch', fetch);
	const { getRankings } = await import('./stops-ranking-service.js');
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
	const { getRankings } = await import('./stops-ranking-service.js');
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
