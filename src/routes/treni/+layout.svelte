<script lang="ts">
	import { setContext, type Snippet } from 'svelte';
	import { Favorites } from '#lib/storage.svelte.js';
	let { children }: { children?: Snippet } = $props();
	setContext('favorites', new Favorites('tqp_stations_favorites'));
</script>

{@render children?.()}
