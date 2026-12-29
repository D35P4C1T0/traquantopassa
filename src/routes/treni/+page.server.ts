import { getStationList } from '#lib/server/rfi.js';

const stations = getStationList();
const lines = [...new Set(stations.flatMap((s) => s.railways))].map((name) => ({
	id: name,
	name,
	label: name,
}));
const directory = {
	places: stations.map(({ id, name, slug, coordinates, railways }) => ({
		id,
		name,
		slug,
		lat: coordinates.latitude,
		lng: coordinates.longitude,
		lineIds: railways,
	})),
	lines,
};

export function load() {
	return directory;
}
