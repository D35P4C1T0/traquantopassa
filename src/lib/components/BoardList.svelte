<script lang="ts">
	import { getContext } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { Flag, MapPin, TriangleAlert } from '@lucide/svelte';
	import { timeAgo, type TimeState } from '#lib/clock.svelte.js';
	import type { Train, Trip } from '#lib/types.js';
	import Button from './Button.svelte';

	const trainIcons = Object.fromEntries(
		Object.entries(
			import.meta.glob<string>('#lib/assets/*.svg', { eager: true, import: 'default' }),
		).map(([path, url]) => [path.split('/').pop()!.slice(0, -4), url]),
	);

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

	const clock = getContext<TimeState>('timeState');
	const selected = new SvelteSet<string>();
	let expanded = $state(false);
	const limit = $derived(expanded || alone ? items.length : 5);
	const fmtMin = (m: number) =>
		m < 60 ? `${m}′` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;

	function busStatus(t: Trip) {
		const seq = t.currentStopSequenceNumber;
		const dist = t.userStopSequenceNumber - seq;
		if (seq === -1) return 'sulla corsa precedente';
		if (seq === 0) return 'non ancora partito';
		if (seq === t.stopTimes.length) return 'corsa terminata';
		if (dist < 0) return 'oltre la tua fermata';
		return dist === 0 ? 'in fermata' : dist === 1 ? 'a 1 fermata' : `a ${dist} fermate`;
	}

	function scrollFocus(node: HTMLElement, active: boolean) {
		if (!active) return;
		const list = node.parentElement!;
		list.scrollTop = node.offsetTop - (list.clientHeight - node.offsetHeight) / 2;
	}
</script>

{#snippet busRow(trip: Trip)}
	{@const outdated =
		trip.lastUpdatedTimestamp !== null && clock.now - trip.lastUpdatedTimestamp > 300_000}
	{@const live =
		trip.delay != null ? (outdated || trip.isOutdated || stale ? 'stale' : 'live') : null}
	<span
		class="flex size-10 shrink-0 items-center justify-center rounded-md text-xl font-bold select-none"
		style:background-color={trip.routeColor}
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
			{#if trip.isEndOfRouteForUser}<Flag class="inline size-4" />
				<span class="text-sm">Capolinea</span>{/if}
		</span>
		<span class="block text-sm text-neutral-300">
			{#if trip.delay != null}
				{busStatus(trip)}
				{#if trip.delay !== 0}· {trip.delay > 0 ? '+' : ''}{trip.delay} min{/if}
			{:else}
				Orario previsto
			{/if}
		</span>
	</span>
	<span class="min-w-12 shrink-0 text-right leading-tight whitespace-nowrap tabular-nums">
		<span
			class="block text-xl"
			class:font-medium={trip.isEndOfRouteForUser}
			class:font-semibold={!trip.isEndOfRouteForUser}
			class:text-neutral-500={trip.isEndOfRouteForUser}
			class:live-signal={trip.minutes === 0}
			class:text-red-600={!trip.isEndOfRouteForUser && trip.minutes === 0}
		>
			{fmtMin(trip.minutes)}
		</span>
		{#if trip.expectedTime}
			<span
				class="block text-sm font-medium"
				class:text-neutral-200={!trip.isEndOfRouteForUser}
				class:text-neutral-500={trip.isEndOfRouteForUser}
			>
				{trip.expectedTime}
			</span>
		{/if}
	</span>
	<span
		role="img"
		aria-label={live === 'live'
			? 'Dati in tempo reale'
			: live === 'stale'
				? 'Dati non aggiornati'
				: 'Orario programmato'}
		class="size-2 shrink-0 rounded-full"
		class:bg-sky-400={live === 'live'}
		class:bg-amber-400={live === 'stale'}
		class:live-signal={live === 'live'}
	></span>
{/snippet}

{#snippet busDetail(trip: Trip)}
	{@const focusIdx =
		(trip.delay === null ? trip.userStopSequenceNumber : trip.currentStopSequenceNumber) - 1}
	<div
		class="flex flex-wrap items-center justify-between gap-x-2 border-b border-neutral-700 px-4 py-1.5"
	>
		{#if trip.delay !== null}
			<span class="text-sm">
				{trip.currentStopSequenceNumber === 1 ? '1ª fermata · ' : ''}{trip.delay === 0
					? 'In orario'
					: trip.delay > 0
						? `Ritardo di ${trip.delay} min`
						: `Anticipo di ${-trip.delay} min`}
			</span>
		{/if}
		{#if trip.vehicleId !== null}<span class="font-semibold">Bus {trip.vehicleId}</span>{/if}
		<span class="text-sm text-neutral-400">
			{trip.lastUpdatedTimestamp !== null
				? `ultima posizione ${timeAgo(trip.lastUpdatedTimestamp, clock.now, 'appena ricevuta')}`
				: 'Dati in tempo reale non disponibili'}
		</span>
	</div>
	<div
		class="relative flex max-h-50 flex-col gap-y-2.5 overflow-y-auto overscroll-contain px-4 py-3"
	>
		<!-- eslint-disable-next-line svelte/require-each-key -->
		{#each trip.stopTimes as s, i}
			{@const passed = i < trip.currentStopSequenceNumber}
			<div use:scrollFocus={i === focusIdx} class="flex items-center gap-x-4">
				<div class="w-10 leading-none font-semibold">{s.time}</div>
				<div class="relative flex flex-col items-center">
					<span
						class="relative z-10 size-4 rounded-full {passed
							? 'border-[1.5px] border-neutral-100'
							: 'bg-neutral-100'}"
						style:background-color={passed ? trip.routeColor : ''}
					></span>
					{#if passed && i < trip.stopTimes.length - 1}
						<div class="absolute top-3 h-4 w-1.5" style:background-color={trip.routeColor}></div>
					{/if}
				</div>
				<div class="leading-none whitespace-nowrap">
					{#if i === trip.userStopSequenceNumber - 1}
						<span class="font-semibold"><MapPin class="inline size-4" /> La tua fermata</span>
					{:else}{s.name}{/if}
				</div>
			</div>
		{/each}
	</div>
{/snippet}

{#snippet trainRow(train: Train)}
	<span class="w-16 shrink-0 font-semibold tabular-nums">
		<span class="block text-xl tracking-tight text-amber-400">{train.time}</span>
		{#if train.isDelayed}<span class="block text-base text-red-400">{train.delay}</span>{/if}
	</span>
	<span class="min-w-0 grow wrap-anywhere">
		<span class="block text-lg leading-tight font-semibold">{train.destination}</span>
		<span class="flex flex-wrap items-center gap-x-2 text-sm text-neutral-300">
			{#if train.icon && trainIcons[train.icon]}
				<img
					class="size-5 shrink-0"
					src={trainIcons[train.icon]}
					width="20"
					height="20"
					decoding="async"
					alt={train.category}
					title={train.category}
				/>
			{:else}{train.category}{/if}
			{train.number}
			{#if train.isBlinking}
				<span class="inline-flex items-center gap-1.5 font-medium text-white">
					<span class="live-signal size-2 rounded-full bg-white"></span>
					{rail === 'arrivals' ? 'In arrivo' : 'In partenza'}
				</span>
			{/if}
		</span>
		{#if train.delay && !train.isDelayed}<span class="block font-semibold text-red-400">
				{train.delay}
			</span>{/if}
		{#if train.isReplacedByBus}
			<span class="block font-semibold text-orange-300">Bus sostitutivo</span>
		{:else if train.isIncomplete}
			<span class="text-sm text-amber-300">
				<TriangleAlert class="inline size-4" /> Dettagli in attesa
			</span>
		{/if}
	</span>
	<span class="min-w-12 shrink-0 text-center leading-tight whitespace-nowrap">
		{#if train.platform}
			<span class="block text-xs text-neutral-400">Binario</span>
			<span class="font-semibold {train.platform.length > 3 ? 'text-base' : 'text-xl'}">
				{train.platform}
			</span>
		{/if}
	</span>
{/snippet}

{#snippet trainDetail(train: Train)}
	<div class="flex max-h-40 flex-col gap-y-2.5 overflow-y-auto px-4 py-3">
		<div class="font-semibold">{train.carrier} {train.category} {train.number}</div>
		{#if train.notes}
			<div class="leading-[1.3]">
				<h3 class="inline font-medium text-neutral-400">Informazioni:</h3>
				<p class="m-0 inline">{train.notes}</p>
			</div>
		{/if}
		{#if train.stopTimes.length}
			<h3 class="mb-1 leading-none font-medium text-neutral-400">Ferma a:</h3>
			<!-- eslint-disable-next-line svelte/require-each-key -->
			{#each train.stopTimes as s}
				<div class="flex items-center gap-x-4">
					<div class="w-10 leading-none font-semibold">{s.time}</div>
					<div class="leading-none whitespace-nowrap">{s.name}</div>
				</div>
			{/each}
		{:else if !train.notes}
			<div class="text-center">
				Nessuna informazione disponibile per questo {train.category === 'Bus' ||
				train.isReplacedByBus
					? 'autobus'
					: 'treno'}
			</div>
		{/if}
	</div>
{/snippet}

<div class="mt-2 flex flex-col">
	{#if heading && !alone}
		<div class="mt-4 border-b border-white/15 pb-2 text-sm font-semibold text-teal-300">
			{heading}
		</div>
	{/if}
	{#each items.slice(0, limit) as item (item.id)}
		{@const open = selected.has(item.id)}
		<div class="lazy-row border-b border-white/15">
			<Button
				variant="plain"
				class="flex min-h-16 w-full items-center gap-x-3 py-3 text-left hover:bg-white/5"
				aria-expanded={open}
				onclick={() => (open ? selected.delete(item.id) : selected.add(item.id))}
			>
				{#if 'routeName' in item}{@render busRow(item)}{:else}{@render trainRow(item)}{/if}
			</Button>
			{#if open}
				<div class="trip-detail pt-1 pb-3">
					<div class="rounded-lg border border-neutral-700 bg-neutral-800">
						{#if 'routeName' in item}{@render busDetail(item)}{:else}{@render trainDetail(
								item,
							)}{/if}
					</div>
				</div>
			{/if}
		</div>
	{:else}
		<div class="py-6 text-muted-foreground">
			{rail ? 'Nessun treno previsto' : 'Nessun autobus previsto per oggi'}
		</div>
	{/each}
	{#if items.length > limit}
		<Button variant="secondary" class="mt-2" onclick={() => (expanded = true)}>
			{rail ? 'Mostra tutti' : `Mostra altri ${items.length - limit}`}
		</Button>
	{/if}
</div>
