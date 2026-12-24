<script lang="ts">
	import { resolve } from '$app/paths';
	import { BusFront, TrainFront } from '@lucide/svelte';
	let {
		isBus = false,
		stopSlug,
		stationSlug,
	}: { isBus?: boolean; stopSlug?: string; stationSlug?: string } = $props();
	const link =
		'flex min-h-11 items-center justify-center gap-2 rounded-lg no-underline transition-colors duration-150 hover:text-white aria-[current=page]:bg-secondary aria-[current=page]:text-white aria-[current=page]:shadow-[0_1px_3px_#0005,inset_0_1px_#ffffff12]';
</script>

<nav
	aria-label="Mezzo di trasporto"
	class="grid grid-cols-2 rounded-xl bg-black/30 p-1 text-sm font-medium text-neutral-400 ring-1 ring-white/10"
>
	<a
		class={link}
		data-nav-paired={stopSlug && stationSlug ? '1' : undefined}
		href={stopSlug ? resolve('/[stop]', { stop: stopSlug }) : resolve('/autobus')}
		aria-current={isBus ? 'page' : undefined}
	>
		<BusFront class="size-4.5 text-teal-300" />Autobus
	</a>
	<a
		class={link}
		data-nav-paired={stopSlug && stationSlug ? '1' : undefined}
		href={stationSlug
			? resolve('/treni/[station]/[[departures]]', { station: stationSlug })
			: resolve('/treni')}
		aria-current={!isBus ? 'page' : undefined}
	>
		<TrainFront class="size-4.5 text-amber-400" />Treni
	</a>
</nav>
