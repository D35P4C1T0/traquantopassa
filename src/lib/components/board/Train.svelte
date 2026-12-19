<script lang="ts">
	import { TriangleAlert } from '@lucide/svelte';
	import type { Train } from '#lib/Train.js';

	interface Props {
		train: Train;
		arriving: boolean;
	}

	let { train, arriving }: Props = $props();
</script>

<span class="w-16 shrink-0 font-semibold tabular-nums">
	<span class="block text-xl tracking-tight text-amber-400">{train.time}</span>
	{#if train.isDelayed}<span class="block text-base text-red-400">{train.delay}</span>{/if}
</span>
<span class="min-w-0 grow wrap-anywhere">
	<span class="block text-lg leading-tight font-semibold">{train.destination}</span>
	<span class="flex flex-wrap items-center gap-x-2 text-sm text-neutral-300">
		{#if train.icon}
			<span class="size-5 shrink-0">
				{#await import(`#lib/assets/${train.icon}.svg`) then { default: src }}
					<img class="size-5" {src} alt={train.category} title={train.category} />
				{/await}
			</span>
		{:else}
			{train.category}
		{/if}
		{train.number}
		{#if train.isBlinking}<span class="inline-flex items-center gap-1.5 font-medium text-white">
				<span class="live-signal size-2 rounded-full bg-white"></span>{arriving
					? 'In arrivo'
					: 'In partenza'}
			</span>{/if}
	</span>
	{#if train.delay && !train.isDelayed}
		<span class="block font-semibold text-red-400">{train.delay}</span>
	{/if}
	{#if train.isReplacedByBus}
		<span class="block font-semibold text-orange-300">Bus sostitutivo</span>
	{:else if train.isIncomplete}
		<span class="text-sm text-amber-300">
			<TriangleAlert class="inline size-4" /> Dettagli in attesa
		</span>
	{/if}
</span>
<span class="w-12 shrink-0 text-center leading-tight wrap-anywhere">
	{#if train.platform}<span class="block text-xs text-neutral-400">Binario</span>
		<span class="text-xl font-semibold">{train.platform}</span>{/if}
</span>
