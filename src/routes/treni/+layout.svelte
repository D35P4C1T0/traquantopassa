<script lang="ts">
	import { setContext, type Snippet } from 'svelte';
	import { Favorites } from '#lib/storage/favorites.svelte.js';

	interface Props {
		children?: Snippet;
	}

	let { children }: Props = $props();

	setContext('favorites', new Favorites('tqp_stations_favorites'));
</script>

{@render children?.()}
