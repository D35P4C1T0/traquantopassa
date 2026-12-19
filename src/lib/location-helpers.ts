import type { Coordinates } from '#lib/Coordinates.js';
export function distance(userCoordinates: Coordinates, stopCoordinates: Coordinates) {
	const radians = (degrees: number) => (degrees * Math.PI) / 180;
	const latitude = radians(stopCoordinates.latitude - userCoordinates.latitude);
	const longitude = radians(stopCoordinates.longitude - userCoordinates.longitude);
	const a =
		Math.sin(latitude / 2) ** 2 +
		Math.cos(radians(userCoordinates.latitude)) *
			Math.cos(radians(stopCoordinates.latitude)) *
			Math.sin(longitude / 2) ** 2;
	return 6_371_000 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function getCurrentPosition(): Promise<GeolocationPosition> {
	return new Promise((resolve, reject) => {
		if (!navigator.geolocation) {
			reject(new Error('Geolocation unavailable'));
			return;
		}
		navigator.geolocation.getCurrentPosition(resolve, reject, {
			timeout: 10_000,
			maximumAge: 60_000,
		});
	});
}

export async function isGeolocationGranted() {
	// Safari doesn't support permissions API, so we can't check if the permission was granted
	if (!navigator.permissions) {
		return false;
	}

	try {
		const permission = await navigator.permissions.query({ name: 'geolocation' });
		return permission.state === 'granted';
	} catch {
		return false;
	}
}
