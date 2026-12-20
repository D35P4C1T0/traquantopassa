import { onMount } from 'svelte';

export function readRaw(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

export function readIds(key: string, defaults: string[] = []): string[] {
	try {
		const v: unknown = JSON.parse(readRaw(key) ?? 'null');
		if (Array.isArray(v) && v.every((x) => typeof x === 'string'))
			return v.filter((x, i) => v.indexOf(x) === i);
	} catch {
		/* Invalid JSON. */
	}
	return defaults;
}

export function readTab<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
	const v = readRaw(key);
	return allowed.find((t) => t === v) ?? fallback;
}

export function writeStored(key: string, value: string | string[]) {
	try {
		localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
	} catch {
		/* Preferences remain in memory. */
	}
}

export class Favorites {
	value = $state<string[]>([]);
	constructor(private key: string) {
		onMount(() => (this.value = readIds(key)));
	}
	toggle(id: string) {
		this.value = this.value.includes(id) ? this.value.filter((x) => x !== id) : [...this.value, id];
		writeStored(this.key, this.value);
	}
}
