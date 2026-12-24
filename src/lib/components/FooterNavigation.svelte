<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { BusFront, CircleHelp, Info, MapPin, TrainFront } from '@lucide/svelte';
	let { className, isBus = true }: { className: string; isBus?: boolean } = $props();
	const item =
		'inline-flex items-center gap-1.5 py-3 no-underline transition-colors hover:text-white';
</script>

<nav
	aria-label="Elenchi e informazioni"
	class="flex flex-wrap gap-x-5 text-sm text-neutral-400 {className}"
>
	{#if page.route.id !== '/' && page.route.id !== '/autobus' && page.route.id !== '/treni'}
		<a class={item} href={resolve('/autobus')}>
			<BusFront class="size-4 text-teal-300" />Autobus
		</a>
		<a class={item} href={resolve('/treni')}>
			<TrainFront class="size-4 text-amber-400" />Treni
		</a>
	{/if}
	{#if page.route.id !== '/' && page.route.id !== '/mappa'}
		<a class={item} href={resolve('/mappa')}>
			<MapPin class="size-4 text-sky-400" />Mappa
		</a>
	{/if}
	{#if isBus && page.route.id !== '/aiuto'}
		<a class={item} href={resolve('/aiuto')}>
			<CircleHelp class="size-4 text-violet-300" />Aiuto
		</a>
	{/if}
	{#if page.route.id !== '/info'}
		<a class={item} href={resolve('/info')}>
			<Info class="size-4 text-neutral-300" />Informazioni
		</a>
	{/if}
</nav>
