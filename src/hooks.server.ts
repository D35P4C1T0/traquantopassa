import type { Handle } from '@sveltejs/kit/hooks';
import * as logger from '#lib/logger.js';

export const handle: Handle = async ({ event, resolve }) => {
	// Container/proxy probes do not carry forwarded client headers.
	if (event.url.pathname === '/healthz' || event.url.pathname === '/health') return resolve(event);

	const ip = event.getClientAddress();
	logger.info(`${ip} - ${event.request.method} ${event.url.pathname + event.url.search}`);

	const response = await resolve(event);

	// Disable HTTP caching on all HTML pages.
	// HTML pages embed references to hashed, immutable JS chunks that change on
	// every deploy, so they must never be served stale or they'll point at chunks that no longer exist.
	if (response.headers.get('content-type')?.startsWith('text/html')) {
		response.headers.set('Cache-Control', 'no-cache');
	}

	// Static files are precompressed by adapter-node. Compress dynamic pages and board updates here.
	const { headers, body } = response;
	if (
		body &&
		response.ok &&
		event.request.method === 'GET' &&
		!headers.has('content-encoding') &&
		/^(text\/html|application\/json)/.test(headers.get('content-type') ?? '')
	) {
		headers.append('Vary', 'Accept-Encoding');
		const encodings = event.request.headers.get('accept-encoding') ?? '';
		if (encodings.split(',').some((value) => value.trim().toLowerCase() === 'gzip')) {
			headers.delete('content-length');
			headers.set('content-encoding', 'gzip');
			const tag = headers.get('etag');
			if (tag?.startsWith('"')) headers.set('etag', 'W/' + tag);
			return new Response(body.pipeThrough(new CompressionStream('gzip')), {
				status: response.status,
				headers,
			});
		}
	}
	return response;
};
