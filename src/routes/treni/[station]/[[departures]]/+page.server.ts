import { getStationBoard } from '#lib/server/rfi.js';
export const load = ({ params }: { params: { station: string; departures?: string } }) =>
	getStationBoard(params.station, params.departures);
