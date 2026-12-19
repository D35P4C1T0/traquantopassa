import { getStopBoard } from '#lib/server/boards.js';
export function load({ params }) {
	return getStopBoard(params.stop);
}
