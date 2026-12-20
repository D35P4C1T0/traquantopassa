import { afterEach, expect, it, vi } from 'vitest';
import { readIds, writeStored, readTab } from './storage.svelte.js';
afterEach(() => vi.unstubAllGlobals());
it('rejects invalid JSON and unexpected shapes', () => {
	const getItem = vi.fn();
	vi.stubGlobal('localStorage', { getItem });
	for (const value of ['{broken', '{}', '[1]', 'null']) {
		getItem.mockReturnValue(value);
		expect(readIds('x')).toEqual([]);
	}
	getItem.mockReturnValue('["1"]');
	expect(readIds('x')).toEqual(['1']);
	getItem.mockReturnValue('bad');
	expect(readTab('x', ['all', 'favorites'], 'all')).toBe('all');
});
it('storage exceptions preserve fallback and do not throw on writes', () => {
	vi.stubGlobal('localStorage', {
		getItem: () => {
			throw new Error('blocked');
		},
		setItem: () => {
			throw new Error('full');
		},
	});
	expect(readIds('x')).toEqual([]);
	expect(() => writeStored('x', [])).not.toThrow();
});

it('preserves order and distinguishes an empty selection from a missing one', () => {
	const getItem = vi
		.fn()
		.mockReturnValueOnce(null)
		.mockReturnValueOnce('[]')
		.mockReturnValueOnce('["b","a","b"]');
	vi.stubGlobal('localStorage', { getItem });
	expect(readIds('x', ['default'])).toEqual(['default']);
	expect(readIds('x', ['default'])).toEqual([]);
	expect(readIds('x')).toEqual(['b', 'a']);
});
