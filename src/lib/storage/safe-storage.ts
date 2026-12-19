export function readIds(key: string, defaults: string[] = []): string[] {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
		if (Array.isArray(value) && value.every((item) => typeof item === 'string'))
			return [...new Set(value)];
	} catch {
		/* Storage unavailable or invalid JSON. */
	}
	return defaults;
}

export function readTab<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
	try {
		const value = localStorage.getItem(key);
		return allowed.find((tab) => tab === value) ?? fallback;
	} catch {
		return fallback;
	}
}

export function writeStored(key: string, value: string | string[]) {
	try {
		localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
	} catch {
		/* Preferences remain in memory. */
	}
}
