import { error, json } from '@sveltejs/kit';
import { planTripsToHub } from '#lib/server/bus.js';

export async function GET({ params, url }) {
	const lat = Number(url.searchParams.get('lat'));
	const lng = Number(url.searchParams.get('lng'));
	if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
		error(400, 'Invalid coordinates');
	}
	return json(await planTripsToHub(params.hub, { latitude: lat, longitude: lng }), {
		headers: { 'Cache-Control': 'no-store' },
	});
}
