import type { Handle } from '@sveltejs/kit/hooks';
import * as logger from '#lib/logger.js';

export const handle: Handle = async ({ event, resolve }) => {
	// Container/proxy probes do not carry forwarded client headers.
	if (event.url.pathname === '/healthz' || event.url.pathname === '/health') return resolve(event);
	logger.info(
		`${event.getClientAddress()} - ${event.request.method} ${event.url.pathname + event.url.search}`,
	);
	const res = await resolve(event);
	const { headers, body } = res;
	const type = headers.get('content-type') ?? '';
	// Never serve HTML stale so hashed JS chunks stay in sync across deploys.
	if (type.startsWith('text/html')) headers.set('Cache-Control', 'no-cache');
	// Compress dynamic HTML/JSON; static assets are precompressed by adapter-node.
	if (
		body &&
		res.ok &&
		event.request.method === 'GET' &&
		!headers.has('content-encoding') &&
		/^(text\/html|application\/json)/.test(type)
	) {
		headers.append('Vary', 'Accept-Encoding');
		if (
			(event.request.headers.get('accept-encoding') ?? '')
				.split(',')
				.some((v) => v.trim().toLowerCase() === 'gzip')
		) {
			headers.delete('content-length');
			headers.set('content-encoding', 'gzip');
			const tag = headers.get('etag');
			if (tag?.startsWith('"')) headers.set('etag', 'W/' + tag);
			return new Response(body.pipeThrough(new CompressionStream('gzip')), {
				status: res.status,
				headers,
			});
		}
	}
	return res;
};
