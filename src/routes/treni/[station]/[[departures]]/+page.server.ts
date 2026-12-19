import { getStationBoard } from '#lib/server/station-board-service.js';
export function load({ params }) {
	return getStationBoard(params.station, params.departures);
}
