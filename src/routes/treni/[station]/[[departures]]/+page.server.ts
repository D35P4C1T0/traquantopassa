import { getStationBoard } from '#lib/server/boards.js';
export function load({ params }) {
	return getStationBoard(params.station, params.departures);
}
