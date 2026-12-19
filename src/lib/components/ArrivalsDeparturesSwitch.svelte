<script lang="ts">
	import { resolve } from '$app/paths';
	import { ArrowUpRight, ArrowDownLeft } from '@lucide/svelte';
	let { isDeparture, stationSlug }: { isDeparture: boolean; stationSlug: string } = $props();
</script>

<nav class="switch-tabs text-amber-400" aria-label="Orari dei treni">
	<a
		href={resolve('/treni/[station]/[[departures]]', { station: stationSlug })}
		aria-current={isDeparture ? 'page' : undefined}
	>
		<ArrowUpRight class="size-4" />Partenze
	</a>
	<a
		href={resolve('/treni/[station]/[[departures]]', {
			station: stationSlug,
			departures: 'arrivi',
		})}
		aria-current={!isDeparture ? 'page' : undefined}
	>
		<ArrowDownLeft class="size-4" />Arrivi
	</a>
</nav>
