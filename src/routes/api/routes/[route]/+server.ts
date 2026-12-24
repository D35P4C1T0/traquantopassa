import { error, json } from '@sveltejs/kit';
import { getRouteLive } from '#lib/server/bus.js';

export async function GET({ params }) {
	if (!/^\d+$/.test(params.route)) error(404);
	return json(await getRouteLive(Number(params.route)), {
		headers: { 'Cache-Control': 'no-store' },
	});
}
