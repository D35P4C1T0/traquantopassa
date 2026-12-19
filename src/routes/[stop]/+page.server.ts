import { getStopBoard } from '#lib/server/stop-board-service.js';
export function load({ params }) {
	return getStopBoard(params.stop);
}
