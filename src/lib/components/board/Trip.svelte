<script lang="ts">
	import type { Trip } from '#lib/Trip.js';
	import LiveTripAnimation from './LiveTripAnimation.svelte';
	import PulsingMinutes from './PulsingMinutes.svelte';
	import { Flag } from '@lucide/svelte';
	import { getContext } from 'svelte';
	import type { TimeState } from '#lib/clock.svelte.js';

	interface Props {
		trip: Trip;
		stale?: boolean;
	}

	let { trip, stale = false }: Props = $props();

	const clock = getContext<TimeState>('timeState');
	const outdated = $derived(
		trip.lastUpdatedTimestamp !== null && clock.now - trip.lastUpdatedTimestamp > 300_000,
	);
</script>

<span
	class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-xl font-bold select-none"
	style="background-color: {trip.routeColor}"
>
	{trip.routeName}
</span>
<span class="min-w-0 grow wrap-anywhere">
	<span
		class="block text-lg leading-tight"
		class:text-neutral-500={trip.isEndOfRouteForUser}
		class:font-semibold={!trip.isEndOfRouteForUser}
	>
		{trip.destination}
		{#if trip.isEndOfRouteForUser}
			<Flag class="inline size-4" /> <span class="text-sm">Capolinea</span>
		{/if}
	</span>
	<span class="block text-sm text-neutral-300">
		{#if trip.delay != null}
			{@const distanceInStops = trip.userStopSequenceNumber - trip.currentStopSequenceNumber}

			{#if trip.currentStopSequenceNumber === -1}
				sulla corsa precedente
			{:else if trip.currentStopSequenceNumber === 0}
				non ancora partito
			{:else if trip.currentStopSequenceNumber === trip.stopTimes.length}
				corsa terminata
			{:else if distanceInStops < 0}
				oltre la tua fermata
			{:else if distanceInStops === 0}
				in fermata
			{:else if distanceInStops === 1}
				a 1 fermata
			{:else}
				a {distanceInStops} fermate
			{/if}
			{#if trip.delay !== 0}
				· {trip.delay > 0 ? '+' : ''}{trip.delay} min
			{/if}
		{:else}
			Orario previsto
		{/if}
	</span>
</span>
<PulsingMinutes minutes={trip.minutes} dimmed={trip.isEndOfRouteForUser} />
<LiveTripAnimation
	live={trip.delay != null ? (outdated || trip.isOutdated || stale ? 'yellow' : 'green') : null}
/>
