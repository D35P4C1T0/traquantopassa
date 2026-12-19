<script lang="ts">
	import type { Trip } from '#lib/Trip.js';
	import type { Train } from '#lib/Train.js';
	import Button from '../ui/Button.svelte';
	import BusRow from './Trip.svelte';
	import TrainRow from './Train.svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import BusTripDetail from './BusTripDetail.svelte';
	import TrainDetail from './TrainDetail.svelte';
	const selected = new SvelteSet<string>();
	let {
		items,
		heading = '',
		alone = false,
		stale = false,
		rail,
	}: {
		items: Trip[] | Train[];
		heading?: string;
		alone?: boolean;
		stale?: boolean;
		rail?: 'departures' | 'arrivals';
	} = $props();
	let expanded = $state(false);

	const limit = $derived(expanded || alone ? items.length : 5);
</script>

<div class="mt-2 flex flex-col">
	{#if heading && !alone}<div
			class="mt-4 border-b border-white/15 pb-2 text-sm font-semibold text-teal-300"
		>
			{heading}
		</div>{/if}
	{#each items.slice(0, limit) as item (item.id)}
		{@const open = selected.has(item.id)}
		<div class="border-b border-white/15">
			<Button
				variant="plain"
				class="flex min-h-16 w-full items-center gap-x-3 py-3 text-left hover:bg-white/5"
				aria-expanded={open}
				onclick={() => (open ? selected.delete(item.id) : selected.add(item.id))}
			>
				{#if 'routeName' in item}<BusRow trip={item} {stale} />{:else}<TrainRow
						train={item}
						arriving={rail === 'arrivals'}
					/>{/if}
			</Button>
			{#if open}
				{#if 'routeName' in item}<BusTripDetail trip={item} />{:else}<TrainDetail
						train={item}
					/>{/if}
			{/if}
		</div>
	{:else}
		<div class="py-6 text-muted-foreground">
			{rail ? 'Nessun treno previsto' : 'Nessun autobus previsto per oggi'}
		</div>
	{/each}
	{#if items.length > limit}
		<Button variant="secondary" class="mt-2" onclick={() => (expanded = true)}>
			{rail ? 'Mostra tutti' : 'Mostra altri ' + (items.length - limit)}
		</Button>
	{/if}
</div>
