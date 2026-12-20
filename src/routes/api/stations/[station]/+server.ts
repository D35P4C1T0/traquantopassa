import { json } from '@sveltejs/kit';
import { getStationBoard } from '#lib/server/rfi.js';
export const GET = async ({ params, url }: { params: { station: string }; url: URL }) =>
	json(
		await getStationBoard(
			params.station,
			url.searchParams.get('arrivals') === '1' ? 'arrivi' : undefined,
		),
		{ headers: { 'Cache-Control': 'no-store' } },
	);
