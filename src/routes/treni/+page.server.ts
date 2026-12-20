import { getStationList } from '#lib/server/rfi.js';

export function load() {
	const stations = getStationList();
	const lines = [...new Set(stations.flatMap((s) => s.railways))].map((name) => ({
		id: name,
		name,
		label: name,
	}));
	return {
		places: stations.map(({ railways, ...s }) => ({
			...s,
			lines: lines.filter((l) => railways.includes(l.name)),
		})),
		lines,
	};
}
