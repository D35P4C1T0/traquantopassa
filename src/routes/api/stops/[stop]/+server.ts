import { json } from '@sveltejs/kit';
import { getStopBoard } from '#lib/server/bus.js';
export const GET = async ({ params }: { params: { stop: string } }) =>
	json(await getStopBoard(params.stop), { headers: { 'Cache-Control': 'no-store' } });
