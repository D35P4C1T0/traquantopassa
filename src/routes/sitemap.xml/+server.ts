import { getStopGroups } from '#lib/server/bus.js';
import { getStationList } from '#lib/server/rfi.js';
import { deployment } from '#lib/server/util.js';

export async function GET({ url }: { url: URL }) {
	const base = deployment(url).baseUrl;
	const paths = [
		'/',
		'/autobus',
		'/treni',
		'/info',
		'/aiuto',
		...(await getStopGroups()).map((s) => '/' + s.slugs[0]),
		...getStationList().map((s) => '/treni/' + s.slug),
	];
	const body = paths.map((p) => `\t<url><loc>${base}${p}</loc></url>`).join('\n');
	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>`,
		{ headers: { 'Content-Type': 'application/xml', 'Cache-Control': 'max-age=3600' } },
	);
}
