<script lang="ts">
	import { getContext } from 'svelte';
	import { Star } from '@lucide/svelte';
	import type { Favorites } from '#lib/storage.svelte.js';
	import Button from './Button.svelte';

	let { id, className = '' }: { id: string; className?: string } = $props();
	const favorites = getContext<Favorites>('favorites');
	const saved = $derived(favorites.value.includes(id));
</script>

<Button
	variant="plain"
	class={className}
	onclick={() => favorites.toggle(id)}
	aria-pressed={saved}
	aria-label={saved ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
>
	<Star
		class={[
			'size-6 transition-colors duration-150',
			saved && 'star-pop fill-amber-400 text-amber-400',
		]}
	/>
</Button>
