import { getStopBoard } from '#lib/server/bus.js';
export const load = ({ params }: { params: { stop: string } }) => getStopBoard(params.stop);
