import * as env from '$app/env/private';
import * as publicEnv from '$app/env/public';
import { error } from '@sveltejs/kit';
import * as logger from '#lib/logger.js';
import type { Freshness } from '#lib/types.js';

export type CachedResource<T> = Freshness & { value: T };

export const METADATA_FRESH_MS = 86_400_000;
export const METADATA_MAX_AGE_MS = 7 * METADATA_FRESH_MS;
export const LIVE_FRESH_MS = 29_000;
export const LIVE_MAX_AGE_MS = 120_000;

/** Bounded process-local cache. Failed refreshes never advance cachedAt. */
export class ResourceCache<T> {
	private entries = new Map<string, CachedResource<T>>();
	private pending = new Map<string, Promise<CachedResource<T>>>();
	private retryAt = new Map<string, number>();
	constructor(
		private freshMs: number,
		private maxAgeMs: number,
		private maxEntries = 500,
	) {}

	get(key: string, load: () => Promise<T>): Promise<CachedResource<T>> {
		const now = Date.now();
		const prev = this.entries.get(key);
		const age = prev ? now - prev.cachedAt.getTime() : Infinity;
		if (prev && age < this.freshMs) return Promise.resolve({ ...prev, stale: false });
		if (prev && age <= this.maxAgeMs && now < (this.retryAt.get(key) ?? 0))
			return Promise.resolve({ ...prev, stale: true });
		const pending = this.pending.get(key);
		if (pending) return pending;
		const drop = (k: string) => {
			this.entries.delete(k);
			this.retryAt.delete(k);
		};
		const promise = Promise.resolve()
			.then(load)
			.then((value) => {
				const result = { value, cachedAt: new Date(), stale: false };
				drop(key);
				this.entries.set(key, result);
				while (this.entries.size > this.maxEntries) drop(this.entries.keys().next().value!);
				return result;
			})
			.catch((err: unknown) => {
				if (prev && Date.now() - prev.cachedAt.getTime() <= this.maxAgeMs) {
					this.retryAt.set(key, Date.now() + 10_000);
					return { ...prev, stale: true };
				}
				drop(key);
				throw err;
			})
			.finally(() => this.pending.delete(key));
		this.pending.set(key, promise);
		return promise;
	}
}

export async function fetchChecked(url: string | URL, init: RequestInit = {}): Promise<Response> {
	const res = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(15_000) });
	if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
	return res;
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
export const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const int = (v: unknown, min = 0): v is number =>
	finite(v) && Number.isInteger(v) && v >= min;
export const text = (v: unknown): v is string => typeof v === 'string';
export const validDate = (v: unknown): v is string => text(v) && Number.isFinite(Date.parse(v));
export function arrayOf<T>(v: unknown, guard: (item: unknown) => item is T): T[] {
	if (!Array.isArray(v) || !v.every(guard)) throw new Error('Invalid upstream payload');
	return v;
}

export function httpOrigin(value: string, name: string): string {
	try {
		const u = new URL(value);
		if (
			(u.protocol === 'http:' || u.protocol === 'https:') &&
			!u.username &&
			!u.password &&
			u.pathname === '/' &&
			!u.search &&
			!u.hash
		)
			return u.origin;
	} catch {
		/* Invalid URL handled below. */
	}
	throw new Error(`Invalid ${name}: expected HTTP(S) origin`);
}

export const deployment = (requestUrl: URL) => ({
	baseUrl: publicEnv.PUBLIC_BASE_URL
		? httpOrigin(publicEnv.PUBLIC_BASE_URL, 'PUBLIC_BASE_URL')
		: requestUrl.origin,
	analyticsUrl: env.GOATCOUNTER_URL ? httpOrigin(env.GOATCOUNTER_URL, 'GOATCOUNTER_URL') : null,
});

export const elapsed = (start: number) => Math.round(performance.now() - start);
export const unavailable =
	(message: string) =>
	(cause: unknown): never => {
		logger.error(message, cause);
		error(503);
	};
