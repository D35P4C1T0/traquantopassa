import { json } from '@sveltejs/kit';
import { getStopBoard } from '#lib/server/boards.js';
export async function GET({ params }) {
	return json(await getStopBoard(params.stop), { headers: { 'Cache-Control': 'no-store' } });
}
