<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import '@fontsource-variable/inter/index.css';
	import '../app.css';
	import { resolve } from '$app/paths';
	import { ArrowLeft } from '@lucide/svelte';
	import { navigating, page } from '$app/state';
	import { setContext, type Snippet } from 'svelte';

	import { Favorites } from '#lib/storage/favorites.svelte.js';

	interface Props {
		children?: Snippet;
		data: import('./$types.js').LayoutData;
	}

	let { children, data }: Props = $props();

	setContext('favorites', new Favorites('tqp_stops_favorites'));
</script>

<svelte:head>
	{#if data.analyticsUrl}
		<script
			defer
			src="https://gc.zgo.at/count.js"
			data-goatcounter="{data.analyticsUrl}/count"
		></script>
	{/if}
</svelte:head>
{#if navigating.to}
	<div
		class="navigation-progress pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-amber-400"
		role="progressbar"
		aria-label="Caricamento"
	></div>
{/if}

<div
	class="mx-auto max-w-[600px] px-5"
	class:mt-10={page.route.id === '/'}
	class:mt-4={page.route.id !== '/'}
>
	{#if page.route.id !== '/'}
		<Button
			variant="plain"
			href={resolve('/')}
			class="mb-3 inline-flex min-h-11 items-center gap-2 text-sm text-neutral-300 no-underline hover:text-white"
		>
			<ArrowLeft class="size-4 text-amber-400" />Le mie fermate
		</Button>
	{/if}
	{@render children?.()}
</div>
