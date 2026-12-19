import { deployment } from '#lib/server/deployment.js';

export function load({ url }) {
	return deployment(url);
}
