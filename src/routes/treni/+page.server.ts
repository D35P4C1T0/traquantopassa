import { getStationList } from '#lib/server/stations-service.js';
export function load() {
	const stations = getStationList();
	const lines = [...new Set(stations.flatMap((s) => s.railways))].map((name) => ({
		name,
		label: name,
		id: name,
	}));
	return {
		places: stations.map(({ railways, ...station }) => ({
			...station,
			lines: lines.filter((line) => railways.includes(line.name)),
		})),
		lines,
	};
}
