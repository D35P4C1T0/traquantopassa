import { onMount } from 'svelte';
import { readIds, writeStored } from './safe-storage.js';

export class Favorites {
	value = $state<string[]>([]);
	constructor(private key: string) {
		onMount(() => {
			this.value = readIds(key);
		});
	}
	toggle(id: string) {
		this.value = this.value.includes(id)
			? this.value.filter((item) => item !== id)
			: [...this.value, id];
		writeStored(this.key, this.value);
	}
}
