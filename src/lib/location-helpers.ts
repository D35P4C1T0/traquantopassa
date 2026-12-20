import type { Coordinates } from '#lib/types.js';

const rad = (deg: number) => (deg * Math.PI) / 180;

export function distance(a: Coordinates, b: Coordinates) {
	const h =
		Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
		Math.cos(rad(a.latitude)) *
			Math.cos(rad(b.latitude)) *
			Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
	return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function getCurrentPosition(): Promise<GeolocationPosition> {
	return new Promise((resolve, reject) =>
		navigator.geolocation
			? navigator.geolocation.getCurrentPosition(resolve, reject, {
					timeout: 10_000,
					maximumAge: 60_000,
				})
			: reject(new Error('Geolocation unavailable')),
	);
}

export async function isGeolocationGranted() {
	try {
		return (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted';
	} catch {
		return false;
	}
}
