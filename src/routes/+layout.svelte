<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import '#lib/polyfills.js';
	import '@fontsource-variable/inter/index.css';
	import '../app.css';
	import { resolve } from '$app/paths';
	import { ArrowLeft } from '@lucide/svelte';
	import { navigating, page } from '$app/state';
	import { onMount, setContext, type Snippet } from 'svelte';
	import type { Topbar } from 'topbar';
	import { favoriteStopsStore } from '#lib/storage/favorites.svelte.js';

	interface Props {
		children?: Snippet;
		data: import('./$types.js').LayoutData;
	}

	let { children, data }: Props = $props();

	let topbar: Topbar | undefined = $state();

	onMount(async () => {
		topbar = (await import('topbar')) as unknown as Topbar;
		topbar.config({
			barColors: {
				'0': '#ffffff',
			},
		});
	});

	$effect(() => {
		if (navigating.to) {
			topbar?.show(150);
		} else {
			topbar?.hide();
		}
	});

	setContext('favorites', favoriteStopsStore());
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

<div class="mx-auto mt-10 max-w-[600px] px-5">
	{#if page.route.id !== '/'}
		<Button variant="ghost" href={resolve('/')} class="mb-4 text-primary">
			<ArrowLeft class="size-4" />Le mie fermate
		</Button>
	{/if}
	{@render children?.()}
</div>
