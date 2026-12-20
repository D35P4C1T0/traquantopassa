import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capitalize, fetchTrains, mapTrains, parseTrains } from './rfi.js';

const fixture = readFileSync('tests/fixtures/rfi.html', 'utf8');
const catalogHtml = `<input id="stationsJSON" value='${JSON.stringify([
	{ name: 'Test', loc: { lat: '46', lng: '11' }, pr: 'TN', rg: 'TAA', ct: 'Test', lk: 'test.html' },
])}' />`;
const stationPage = (id: string | null) =>
	id ? `<iframe src="https://iechub.rfi.it/Monitor?placeId=${id}"></iframe>` : '<html></html>';

beforeEach(() => {
	vi.resetModules();
	vi.resetAllMocks();
	vi.useRealTimers();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('parseTrains & fetchTrains', () => {
	it('parses RFI columns, notes and calling points', () => {
		const train = parseTrains(fixture)[0];
		expect(train).toMatchObject({ number: '1234', platform: '2', delay: '5', isBlinking: true });
		expect(train.stopTimes).toEqual([
			{ name: 'LAVIS', time: '12:40' },
			{ name: 'BOLZANO', time: '13:10' },
		]);
	});

	it('distinguishes valid empty board from error or malformed HTML', () => {
		expect(parseTrains(fixture.replace(/<tbody>[\s\S]*?<\/tbody>/, '<tbody></tbody>'))).toEqual([]);
		expect(() => parseTrains('<html>Maintenance</html>')).toThrow('Unrecognized');
		expect(() => parseTrains(fixture.replace('12:30', 'invalid'))).toThrow('Invalid');
	});

	it('ignores RFI padding rows in populated and empty boards', () => {
		const padding = `<tr>${'<td> \n<div> </div></td>'.repeat(9)}</tr>`;
		expect(parseTrains(fixture.replace('</tbody>', padding.repeat(4) + '</tbody>'))).toEqual(
			parseTrains(fixture),
		);
		expect(
			parseTrains(
				fixture.replace(/<tbody>[\s\S]*?<\/tbody>/, `<tbody>${padding.repeat(15)}</tbody>`),
			),
		).toEqual([]);
	});

	it('still rejects populated rows missing a carrier and malformed empty rows', () => {
		expect(() => parseTrains(fixture.replace('<img alt="TRENITALIA" />', ''))).toThrow(
			'Invalid RFI train row',
		);
		expect(() => parseTrains(fixture.replace('</tbody>', '<tr><td></td></tr></tbody>'))).toThrow(
			'Invalid RFI train row',
		);
	});

	it('rejects upstream error status even with otherwise valid HTML', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(fixture, { status: 503 })),
		);
		await expect(fetchTrains('2912')).rejects.toThrow('503');
	});

	it('normalizes cancellations, replacements and incomplete details', () => {
		const train = parseTrains(fixture)[0];
		const replacement = mapTrains([{ ...train, delay: 'Cancellato', notes: 'Bus sostitutivo' }])[0];
		expect(replacement.isReplacedByBus).toBe(true);
		expect(replacement.platform).toBe('');
		const incomplete = mapTrains([{ ...train, delay: 'Cancellato', notes: '', stopTimes: [] }])[0];
		expect(incomplete.isIncomplete).toBe(true);
	});
});

describe('mapTrains & capitalize', () => {
	it('counts occurrences per train and resets the counters for each response', () => {
		const cancelled = {
			carrier: 'TRENITALIA',
			category: 'Categoria REG',
			number: '16124',
			destination: 'TRENTO',
			time: '22:22',
			platform: '',
			delay: 'Cancellato',
			isBlinking: false,
			notes: 'SOPPRESSO -',
			stopTimes: [],
		};
		const running = { ...cancelled, platform: '1', delay: '' };
		const unrelated = { ...running, number: '16126' };
		expect(mapTrains([cancelled, unrelated, running]).map((t) => t.id)).toEqual([
			'Trenitalia-16124-22:22-0',
			'Trenitalia-16126-22:22-0',
			'Trenitalia-16124-22:22-1',
		]);
		expect(mapTrains([unrelated, cancelled, running]).map((t) => t.id)).toEqual([
			'Trenitalia-16126-22:22-0',
			'Trenitalia-16124-22:22-0',
			'Trenitalia-16124-22:22-1',
		]);
	});

	it('formats uppercase, dots, slashes, apostrophes, and hyphens', () => {
		expect(capitalize('BOLOGNA')).toBe('Bologna');
		expect(capitalize('MILANO CENTRALE')).toBe('Milano Centrale');
		expect(capitalize('VENEZIA S.LUCIA')).toBe('Venezia S. Lucia');
		expect(capitalize('MERANO/MERAN')).toBe('Merano / Meran');
		expect(capitalize("PONTE D'ADIGE")).toBe("Ponte d'Adige");
		expect(capitalize("PONTE D''''ADIGE")).toBe("Ponte d'Adige");
		expect(capitalize('REGGIO-EMILIA')).toBe('Reggio-Emilia');
	});
});

describe('getStationBySlug', () => {
	it('curated station does not depend on catalog availability', async () => {
		const fetch = vi.fn();
		vi.stubGlobal('fetch', fetch);
		const { getStationBySlug } = await import('./rfi.js');
		expect((await getStationBySlug('trentofs'))?.id).toBe('2912');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('retries failed catalog initialization and shares concurrent requests', async () => {
		let catalogCalls = 0;
		let idCalls = 0;
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) => {
				if (url.endsWith('/stazioni.html')) {
					if (++catalogCalls === 1) throw new Error('offline');
					return new Response(catalogHtml);
				}
				idCalls++;
				return new Response(stationPage('123'));
			}),
		);
		const { getStationBySlug } = await import('./rfi.js');
		await expect(getStationBySlug('test')).rejects.toThrow('offline');
		const results = await Promise.all([getStationBySlug('test'), getStationBySlug('test')]);
		expect(results.map((item) => item?.id)).toEqual(['123', '123']);
		expect(catalogCalls).toBe(2);
		expect(idCalls).toBe(1);
	});

	it('missing ID is retried after bounded negative caching', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(1000);
		let idCalls = 0;
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) =>
				url.endsWith('/stazioni.html')
					? new Response(catalogHtml)
					: new Response(stationPage(++idCalls === 1 ? null : '123')),
			),
		);
		const { getStationBySlug } = await import('./rfi.js');
		expect(await getStationBySlug('test')).toBeNull();
		expect(await getStationBySlug('test')).toBeNull();
		vi.setSystemTime(61_001);
		expect((await getStationBySlug('test'))?.id).toBe('123');
	});
});
