<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import type { StopDirection } from '#lib/StopDirection.js';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';
	import Trip from './Trip.svelte';
	interface Props {
		direction: StopDirection;
		alone?: boolean;
		stale?: boolean;
	}
	let { direction, alone = false, stale = false }: Props = $props();

	const COLLAPSED_LIMIT = 5;

	let expanded = $state(false);
	let limit = $derived(expanded || alone ? direction.trips.length : COLLAPSED_LIMIT);
	let showMoreInProgress = $state(false);
</script>

<div class="mt-10 flex flex-col">
	{#if !alone && direction.name}
		<div class="mx-auto mb-4 w-fit text-center text-lg font-medium uppercase">
			{direction.name}
		</div>
	{/if}
	{#if direction.trips.length > 0}
		{#each direction.trips.slice(0, limit) as trip (trip.id)}
			<div
				animate:flip={{
					delay: 0,
					duration: 300,
				}}
				in:fade={{ delay: showMoreInProgress ? 0 : 800, duration: 300 }}
				out:fade={{ duration: 300 }}
			>
				<Trip {trip} {stale} />
			</div>
		{/each}

		{#if !expanded && !alone && direction.trips.length > COLLAPSED_LIMIT}
			<Button
				type="button"
				variant="secondary"
				class="mt-2"
				onclick={() => {
					expanded = !expanded;
					showMoreInProgress = true;
					setTimeout(() => {
						showMoreInProgress = false;
					}, 50);
				}}
			>
				Mostra altri {direction.trips.length - COLLAPSED_LIMIT}
			</Button>
		{/if}
	{:else}
		<div class="text-center">Nessun autobus previsto per oggi</div>
	{/if}
</div>
