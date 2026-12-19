import { ResourceCache, LIVE_FRESH_MS, LIVE_MAX_AGE_MS } from './resource-cache.js';
import * as api from './rfi-api.js';
import type { Train } from '#lib/Train.js';
const cache = new ResourceCache<Train[]>(LIVE_FRESH_MS, LIVE_MAX_AGE_MS);

export function getTrains(stationId: string, isDeparture = true) {
	return cache.get(`${stationId}-${isDeparture}`, async () =>
		mapTrains(await api.getTrains(stationId, !isDeparture)),
	);
}

export function mapTrains(apiTrains: api.ApiTrain[]): Train[] {
	const occurrences = new Map<string, number>();
	return apiTrains.map((train) => {
		const isDelayed = /^\d+$/.test(train.delay);
		const delay = isDelayed ? '+' + train.delay + '′' : train.delay;
		const carrier = fixCarrier(train.carrier);
		const baseId = `${carrier}-${train.number}-${train.time}`;
		const occurrence = occurrences.get(baseId) ?? 0;
		occurrences.set(baseId, occurrence + 1);
		const key = train.category.replace('Categoria ', '').toLowerCase();
		const [category, icon] = categories.get(key) ?? [key.toUpperCase(), null];
		// Replacement notes can refer to an earlier station. Require a cancellation here.
		const isReplacedByBus =
			icon !== 'bus' &&
			delay === 'Cancellato' &&
			/autosostituito|bus sostitutivo/i.test(train.notes);
		// Train is cancelled, but sometimes notes are missing for a while,
		// so we do not know whether it is replaced by a bus or something else.
		const isIncomplete = delay == 'Cancellato' && train.notes == '' && train.stopTimes.length == 0;

		// Hide the platform if it is "punto fermata" (bus) or if the train is replaced by a bus.
		const platform = train.platform == 'PF' || isReplacedByBus ? '' : train.platform;

		return {
			...train,
			id: `${baseId}-${occurrence}`,
			carrier,
			category,
			icon,
			platform,
			delay,
			isDelayed,
			isReplacedByBus,
			isIncomplete,
			destination: capitalize(train.destination),
			stopTimes: train.stopTimes.map((stop) => ({ ...stop, name: capitalize(stop.name) })),
		};
	});
}
export function capitalize(str: string): string {
	return (
		str
			.toLowerCase()
			.replaceAll(/\.(\w)/g, '. $1') // e.g. "VENEZIA S.LUCIA" -> "VENEZIA S. LUCIA"
			.replaceAll(/(\w)\/(\w)/g, '$1 / $2') // e.g. "MERANO/MERAN" -> "MERANO / MERAN"
			// For some reason apostrophes are repeated 4 times in the RFI monitor.
			// Split along spaces, dashes and apostrophes before re-capitalizing,
			// and ignore the / \w'/ case to properly format names with apostrophes
			//  e.g. "PONTE D'ADIGE" -> "Ponte d'Adige"
			.replaceAll(/'+/g, "'")
			.split(/(?!\w')(?<=[ \-'])/g)
			.map((word) => word.charAt(0).toUpperCase() + word.substring(1))
			.join('')
	);
}

function fixCarrier(carrier: string): string {
	if (carrier.toLowerCase() === 'tt') {
		return 'Trentino Trasporti';
	}

	if (carrier.length <= 3) {
		return carrier.toUpperCase();
	}

	return capitalize(carrier);
}

const categories = new Map<string, [string, string]>([
	['bus', ['Bus', 'bus']],
	['rv', ['Regionale Veloce', 'rv']],
	['reg', ['Regionale', 'r']],
	['ec', ['Eurocity', 'ec']],
	["alta velocita'", ['Alta Velocità', 'av']],
	['italo', ['Alta Velocità Italo', 'av']],
	['intercity', ['Intercity', 'ic']],
	['intercity notte', ['Intercity Notte', 'icn']],
	['rj', ['Railjet', 'rj']],
	['re', ['RegioExpress', 're']],
	['nj', ['Nightjet', 'nj']],
	['en', ['Euronight', 'en']],
]);
