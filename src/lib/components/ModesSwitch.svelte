<script lang="ts">
	import { resolve } from '$app/paths';
	import { BusFront, TrainFront } from '@lucide/svelte';
	let {
		isBus = false,
		stopSlug,
		stationSlug,
	}: { isBus?: boolean; stopSlug?: string; stationSlug?: string } = $props();
</script>

<nav
	aria-label="Mezzo di trasporto"
	class="grid grid-cols-2 rounded-xl bg-black/30 p-1 text-sm font-medium text-neutral-400 ring-1 ring-white/10"
>
	<a
		href={stopSlug ? resolve('/[stop]', { stop: stopSlug }) : resolve('/autobus')}
		aria-current={isBus ? 'page' : undefined}
	>
		<BusFront class="size-4.5 text-teal-300" />Autobus
	</a>
	<a
		href={stationSlug
			? resolve('/treni/[station]/[[departures]]', { station: stationSlug })
			: resolve('/treni')}
		aria-current={!isBus ? 'page' : undefined}
	>
		<TrainFront class="size-4.5 text-amber-400" />Treni
	</a>
</nav>

<style>
	a {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		text-decoration: none;
		border-radius: 0.5rem;
	}
	a:hover,
	a[aria-current] {
		color: white;
	}
	a[aria-current] {
		background: var(--color-secondary);
		box-shadow:
			0 1px 3px #0005,
			inset 0 1px #ffffff12;
	}
</style>
