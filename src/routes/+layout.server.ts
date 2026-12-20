import { deployment } from '#lib/server/util.js';
export const load = ({ url }: { url: URL }) => deployment(url);
