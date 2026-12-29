import { error } from '@sveltejs/kit';
import * as cheerio from 'cheerio';
import * as logger from '#lib/logger.js';
import type { Coordinates, Station, StationDetails, StopTime, Train } from '#lib/types.js';
import { getStopForStation, stationsList } from './data.js';
import {
	elapsed,
	fetchChecked,
	finite,
	isRecord,
	LIVE_FRESH_MS,
	LIVE_MAX_AGE_MS,
	METADATA_FRESH_MS,
	METADATA_MAX_AGE_MS,
	ResourceCache,
	text,
	unavailable,
} from './util.js';

export interface ApiTrain {
	carrier: string;
	category: string;
	number: string;
	destination: string;
	time: string;
	platform: string;
	delay: string;
	isBlinking: boolean;
	notes: string;
	stopTimes: StopTime[];
}

type RfiStation = { name: string; coordinates: Coordinates; slug: string };

const curated = new Map(stationsList.map((s) => [s.slug, s]));
const catalogCache = new ResourceCache<Map<string, RfiStation>>(
	METADATA_FRESH_MS,
	METADATA_MAX_AGE_MS,
	1,
);
const idCache = new ResourceCache<string | null>(60_000, 60_000);
const trainCache = new ResourceCache<Train[]>(LIVE_FRESH_MS, LIVE_MAX_AGE_MS);
const categories: Record<string, [string, string]> = {
	bus: ['Bus', 'bus'],
	rv: ['Regionale Veloce', 'rv'],
	reg: ['Regionale', 'r'],
	ec: ['Eurocity', 'ec'],
	"alta velocita'": ['Alta Velocità', 'av'],
	italo: ['Alta Velocità Italo', 'av'],
	intercity: ['Intercity', 'ic'],
	'intercity notte': ['Intercity Notte', 'icn'],
	rj: ['Railjet', 'rj'],
	re: ['RegioExpress', 're'],
	nj: ['Nightjet', 'nj'],
	en: ['Euronight', 'en'],
};

const coord = (v: unknown, max: number) =>
	text(v) && v.trim() !== '' && finite(+v) && Math.abs(+v) <= max;

const isRfiStation = (
	v: unknown,
): v is { name: string; loc: { lat: string; lng: string }; lk: string } =>
	isRecord(v) &&
	isRecord(v.loc) &&
	coord(v.loc.lat, 90) &&
	coord(v.loc.lng, 180) &&
	[v.name, v.pr, v.rg, v.ct, v.lk].every(text) &&
	/^[a-zA-Z0-9_-]+\.html$/.test(v.lk as string);

async function fetchStations(): Promise<RfiStation[]> {
	const start = performance.now();
	logger.info('Fetching stations from RFI map page');
	const $ = cheerio.load(await (await fetchChecked('https://www.rfi.it/it/stazioni.html')).text());
	const parsed: unknown = JSON.parse($('input#stationsJSON').prop('value') ?? 'null');
	if (!Array.isArray(parsed) || !parsed.length || !parsed.every(isRfiStation))
		throw new Error('Invalid stations JSON format, array expected');
	logger.info(`Fetched ${parsed.length} stations in ${elapsed(start)} ms`);
	return parsed.map((s) => ({
		name: s.name,
		coordinates: { latitude: +s.loc.lat, longitude: +s.loc.lng },
		slug: s.lk.replace('.html', ''),
	}));
}

export async function fetchTrains(stationId: string, arrivals = false): Promise<ApiTrain[]> {
	const start = performance.now();
	logger.info(`Fetching trains for station ${stationId}`);
	const html = await (
		await fetchChecked(
			`https://iechub.rfi.it/ArriviPartenze/ArrivalsDepartures/Monitor?placeId=${encodeURIComponent(stationId)}&arrivals=${arrivals}`,
		)
	).text();
	logger.info(`Fetched trains for station ${stationId} in ${elapsed(start)} ms`);
	return parseTrains(html);
}

const TIME_RE = /^\d{1,2}:\d{2}$/;
const STOP_TIME_RE = /^(.+?)\s*\((\d{1,2}[.:]\d{1,2})\)?$/;
const DOT_RE = /\.(\w)/g;
const SLASH_RE = /(\w)\/(\w)/g;
const APOS_RE = /'+/g;
const WORD_SPLIT_RE = /(?!\w')(?<=[ \-'])/g;

export function parseTrains(html: string): ApiTrain[] {
	const $ = cheerio.load(html);
	let tbody: ReturnType<typeof $> | null = null;
	for (const el of $('table').toArray()) {
		const $el = $(el);
		const h = $el.find('th').text().toLowerCase();
		if (h.includes('treno') && h.includes('ritardo') && h.includes('binario')) {
			const tb = $el.find('tbody');
			if (tb.length) {
				tbody = tb.first();
				break;
			}
		}
	}
	if (!tbody) throw new Error('Unrecognized RFI board');
	const trains: ApiTrain[] = [];
	for (const elem of tbody.children('tr').toArray()) {
		const c = $(elem).children('td');
		if (c.length === 9 && !c.text().trim() && !c.find('img').length) continue;
		const carrier = c.eq(0).find('img').attr('alt');
		if (!carrier || c.length < 9) throw new Error('Invalid RFI train row');
		const number = c.eq(2).text().trim();
		const destination = c.eq(3).text().trim();
		const time = c.eq(4).text().trim();
		const delay = c.eq(5).text().trim();
		const platform = c.eq(6).text().trim();
		if (!number || !destination || !TIME_RE.test(time)) throw new Error('Invalid RFI train fields');
		let callingAt = '';
		let notes = '';
		for (const el of c.eq(8).find('div').toArray()) {
			if (el.children.some((ch) => ch.type === 'tag' && ch.name === 'div')) continue;
			const txt = $(el).text();
			if (!callingAt && txt.includes('Fermate successive')) {
				callingAt = $(el)
					.next('div')
					.text()
					.trim()
					.replace(/^FERMA A: ?/, '');
			} else if (!notes && txt.includes('Informazioni')) {
				notes = $(el).next('div').text().trim();
			}
		}
		trains.push({
			carrier,
			category: c.eq(1).find('img').attr('alt') ?? '',
			number,
			destination,
			time,
			platform,
			delay,
			isBlinking: c.eq(7).find('img').length > 0,
			notes,
			stopTimes: callingAt
				? callingAt.split(') - ').map((s) => {
						const m = STOP_TIME_RE.exec(s);
						return m ? { name: m[1].trim(), time: m[2].replace('.', ':') } : { name: s, time: '' };
					})
				: [],
		});
	}
	return trains;
}

export const capitalize = (str: string) =>
	str
		.toLowerCase()
		.replaceAll(DOT_RE, '. $1')
		.replaceAll(SLASH_RE, '$1 / $2')
		.replaceAll(APOS_RE, "'")
		.split(WORD_SPLIT_RE)
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join('');

export function mapTrains(apiTrains: ApiTrain[]): Train[] {
	const counts = new Map<string, number>();
	return apiTrains.map((t) => {
		const isDelayed = /^\d+$/.test(t.delay);
		const delay = isDelayed ? '+' + t.delay + '′' : t.delay;
		const carrier =
			t.carrier.toLowerCase() === 'tt'
				? 'Trentino Trasporti'
				: t.carrier.length <= 3
					? t.carrier.toUpperCase()
					: capitalize(t.carrier);
		const baseId = `${carrier}-${t.number}-${t.time}`;
		const n = counts.get(baseId) ?? 0;
		counts.set(baseId, n + 1);
		const key = t.category.replace('Categoria ', '').toLowerCase();
		const [category, icon] = categories[key] ?? [key.toUpperCase(), null];
		// Replacement notes can refer to an earlier station; require a cancellation here.
		const isReplacedByBus =
			icon !== 'bus' && delay === 'Cancellato' && /autosostituito|bus sostitutivo/i.test(t.notes);
		return {
			...t,
			id: `${baseId}-${n}`,
			carrier,
			category,
			icon,
			platform: t.platform === 'PF' || isReplacedByBus ? '' : t.platform,
			delay,
			isDelayed,
			isReplacedByBus,
			isIncomplete: delay === 'Cancellato' && !t.notes && !t.stopTimes.length,
			destination: capitalize(t.destination),
			stopTimes: t.stopTimes.map((s) => ({ ...s, name: capitalize(s.name) })),
		};
	});
}

export const getStationList = () => stationsList;

export async function getStationBySlug(slug: string): Promise<Station | null> {
	const known = curated.get(slug);
	if (known) return known;
	if (!/^[a-zA-Z0-9_-]+$/.test(slug)) return null;
	const catalog = await catalogCache.get(
		'catalog',
		async () => new Map((await fetchStations()).map((s) => [s.slug, s])),
	);
	const station = catalog.value.get(slug);
	if (!station) return null;
	const res = await idCache.get(slug, async () => {
		logger.info(`Fetching station ID from RFI for "${slug}"`);
		const $ = cheerio.load(
			await (await fetchChecked(`https://www.rfi.it/it/stazioni/${slug}.html`)).text(),
		);
		return /\?.*placeId=(\d+)/.exec($('iframe').prop('src') ?? '')?.[1] ?? null;
	});
	return res.value === null ? null : { ...station, id: res.value, railways: [] };
}

export const getTrains = (stationId: string, isDeparture = true) =>
	trainCache.get(`${stationId}-${isDeparture}`, async () =>
		mapTrains(await fetchTrains(stationId, !isDeparture)),
	);

export async function getStationBoard(
	slug: string,
	departures?: string,
): Promise<{ details: StationDetails }> {
	if (departures && departures !== 'arrivi') error(404);
	const station = await getStationBySlug(slug).catch(unavailable('Error fetching station ' + slug));
	if (!station) error(404);
	const isDeparture = departures !== 'arrivi';
	const trains = await getTrains(station.id, isDeparture).catch(
		unavailable('Error fetching trains for ' + slug),
	);
	return {
		details: {
			id: station.id,
			name: station.name,
			canonicalSlug: station.slug,
			lastUpdatedAt: trains.cachedAt,
			stale: trains.stale,
			trains: trains.value,
			isDeparture,
			stopSlug: getStopForStation(station.slug),
		},
	};
}
