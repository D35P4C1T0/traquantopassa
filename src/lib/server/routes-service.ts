import { ResourceCache, METADATA_FRESH_MS, METADATA_MAX_AGE_MS } from './resource-cache.js';
import type { Route } from '#lib/Route.js';
import * as api from '#lib/server/trentino-trasporti-api.js';

const cache = new ResourceCache<Route[]>(METADATA_FRESH_MS, METADATA_MAX_AGE_MS, 1);

const colors = new Map([
	['5/', '#F5C500'],
	['CM', '#F5C500'],
	['18', '#8ea24c'],
	['G', '#542774'],
	['M', '#074E3C'],
	['L1', '#f5c500'],
	['L2', '#da9694'],
	['L3', '#92d050'],
	['L4', '#95b3d7'],
]);
export function getRoutesResource() {
	return cache.get('routes', async () => {
		const routes = await api.getRoutes();
		return routes
			.map(({ routeId: id, routeShortName: name, routeLongName: longName, routeColor }) => ({
				id,
				name,
				longName,
				color: colors.get(name) ?? '#' + (routeColor || '1f1a17'),
			}))
			.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
	});
}
