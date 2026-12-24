<script lang="ts">
	import { onMount, setContext } from 'svelte';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import {
		ArrowDownLeft,
		ArrowUpRight,
		BusFront,
		ChevronDown,
		CircleAlert,
		Flag,
		TrainFront,
		WifiOff,
	} from '@lucide/svelte';
	import { createBoardClock, timeAgo } from '#lib/clock.svelte.js';
	import { fetchBoard, startRefresh } from '#lib/refresh.js';
	import type { StationDetails, StopGroupDetails } from '#lib/types.js';
	import BoardList from './BoardList.svelte';
	import FavoriteButton from './FavoriteButton.svelte';
	import FooterNavigation from './FooterNavigation.svelte';
	import ModesSwitch from './ModesSwitch.svelte';
	import Skeleton from './Skeleton.svelte';

	type Details = StationDetails | StopGroupDetails;
	let { initial, baseUrl }: { initial: Details; baseUrl: string } = $props();
	let details = $derived(initial);
	let failed = $state(false);
	let online = $state(true);
	const clock = createBoardClock();
	setContext('timeState', clock);

	const station = $derived('trains' in details ? details : null);
	const stop = $derived('directions' in details ? details : null);
	let selectedLine = $derived<string | null>(page.url.searchParams.get('linea')?.trim() || null);
	const busLines = $derived.by(() => {
		if (!stop) return [];
		const seen: Record<string, string> = {};
		for (const d of stop.directions) {
			for (const t of d.trips) seen[t.routeName] ??= t.routeColor;
		}
		return Object.entries(seen)
			.map(([name, color]) => ({ name, color }))
			.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
	});
	const filteredDirections = $derived.by(() => {
		if (!stop) return [];
		if (!selectedLine) return stop.directions;
		const filtered = stop.directions
			.map((d) => ({ ...d, trips: d.trips.filter((t) => t.routeName === selectedLine) }))
			.filter((d) => d.trips.length > 0);
		return filtered.length ? filtered : [{ name: '', trips: [] }];
	});
	const switchingTab = $derived(
		Boolean(
			station &&
			navigating.from?.route.id === '/treni/[station]/[[departures]]' &&
			navigating.to?.route.id === '/treni/[station]/[[departures]]' &&
			navigating.from.params?.station === navigating.to.params?.station,
		),
	);
	let showListSkeleton = $state(false);
	let listFading = $state(false);
	let listReveal = $state(false);
	let wasListSkeleton = false;
	$effect(() => {
		if (!switchingTab) {
			showListSkeleton = false;
			return;
		}
		const timer = setTimeout(() => (showListSkeleton = true), 120);
		return () => clearTimeout(timer);
	});
	$effect(() => {
		if (showListSkeleton) {
			wasListSkeleton = true;
			listFading = false;
			listReveal = false;
			return;
		}
		if (!wasListSkeleton) return;
		wasListSkeleton = false;
		listFading = true;
		listReveal = true;
		const fadeTimer = setTimeout(() => (listFading = false), 430);
		const revealTimer = setTimeout(() => (listReveal = false), 650);
		return () => {
			clearTimeout(fadeTimer);
			clearTimeout(revealTimer);
		};
	});
	const activeDeparture = $derived(
		switchingTab ? navigating.to?.params?.departures !== 'arrivi' : (station?.isDeparture ?? true),
	);
	const age = $derived(
		Math.max(0, Math.floor((clock.now - details.lastUpdatedAt.getTime()) / 1000)),
	);
	const stale = $derived(!online || details.stale || failed || age > 45);
	const expired = $derived(age >= 120);
	const warning = $derived(
		!online
			? 'Connessione assente'
			: expired
				? 'Dati troppo vecchi'
				: stale
					? 'Aggiornamento non disponibile'
					: details.partial
						? 'Dati parziali'
						: 'Elenco non aggiornato',
	);

	onMount(() =>
		startRefresh(
			async () => {
				const url =
					'trains' in initial
						? resolve('/api/stations/[station]', { station: initial.canonicalSlug }) +
							(initial.isDeparture ? '' : '?arrivals=1')
						: resolve('/api/stops/[stop]', { stop: initial.canonicalSlug });
				details = await fetchBoard<Details>(url);
			},
			(v) => (failed = v),
		),
	);
</script>

<svelte:window bind:online />
<svelte:head>
	<title>{station ? 'Stazione di ' + station.name : details.name}</title>
	<link rel="canonical" href="{baseUrl}/{station ? 'treni/' : ''}{details.canonicalSlug}" />
</svelte:head>

<header>
	<div
		class="mb-0.5 flex items-center gap-1.5 text-xs font-medium tracking-wide {station
			? 'text-amber-400/90'
			: 'text-teal-300/90'}"
	>
		{#if station}
			<TrainFront class="size-3.5 shrink-0" />Stazione ferroviaria
		{:else}
			<BusFront class="size-3.5 shrink-0" />Fermata autobus
		{/if}
	</div>
	<div class="flex items-center justify-between gap-3">
		<h1 class="page-title flex h-[2.5em] min-w-0 items-center">
			<span class="line-clamp-2">{details.name}</span>
		</h1>
		<FavoriteButton
			id={station ? station.id : stop!.code}
			className="grid size-11 shrink-0 place-items-center text-neutral-400 hover:text-white"
		/>
	</div>
	<div class="mb-2 text-sm text-neutral-400">
		{#if stale || details.partial || details.metadataStale}
			<details class="group">
				<summary
					class="flex min-h-8 w-fit cursor-pointer items-center gap-2 rounded-md bg-amber-400/10 px-2 font-medium text-amber-200"
				>
					{#if !online}<WifiOff class="size-4" />{:else}<CircleAlert class="size-4" />{/if}
					<span role="status">{warning}</span><ChevronDown
						class="size-4 transition-transform duration-200 group-open:rotate-180"
					/>
				</summary>
				<div class="py-2">
					Aggiornato {timeAgo(details.lastUpdatedAt.getTime(), clock.now)}.
					{#if expired}Gli orari torneranno al prossimo aggiornamento.
					{:else if stale}Orari da verificare. Riproviamo in automatico.{/if}
					{#if details.partial}Alcune corse non sono disponibili.{/if}
					{#if details.metadataStale}Fermate e linee potrebbero essere cambiate.{/if}
				</div>
			</details>
		{:else}
			<div class="flex min-h-8 items-center">
				aggiornato {timeAgo(details.lastUpdatedAt.getTime(), clock.now)}
			</div>
		{/if}
	</div>
	{#if station}
		{#if station.stopSlug}
			<ModesSwitch stopSlug={station.stopSlug} stationSlug={station.canonicalSlug} />
		{/if}
		<nav class="switch-tabs text-amber-400" aria-label="Orari dei treni">
			<a
				href={resolve('/treni/[station]/[[departures]]', { station: station.canonicalSlug })}
				aria-current={activeDeparture ? 'page' : undefined}
			>
				<ArrowUpRight class="size-4" />Partenze
			</a>
			<a
				href={resolve('/treni/[station]/[[departures]]', {
					station: station.canonicalSlug,
					departures: 'arrivi',
				})}
				aria-current={!activeDeparture ? 'page' : undefined}
			>
				<ArrowDownLeft class="size-4" />Arrivi
			</a>
		</nav>
	{:else if stop?.trainStationSlug}
		<ModesSwitch isBus stopSlug={stop.canonicalSlug} stationSlug={stop.trainStationSlug} />
	{/if}
</header>

{#if !expired}
	<main class="relative" class:stop-reveal={listReveal}>
		{#if showListSkeleton}
			<Skeleton kind="train" />
		{:else if station}
			<BoardList rail={station.isDeparture ? 'departures' : 'arrivals'} items={station.trains} />
		{:else if stop}
			{#if busLines.length > 1 || selectedLine}
				<div
					role="group"
					aria-label="Filtra per linea autobus"
					class="mt-3 flex flex-wrap items-center gap-1.5"
				>
					{#each busLines as line (line.name)}
						{@const active = selectedLine === line.name}
						<button
							type="button"
							aria-pressed={active}
							style:background-color={line.color}
							class="grid h-8 min-w-8 cursor-pointer place-items-center rounded-lg px-2 text-sm font-bold text-white transition-all duration-150 active:scale-95 {active
								? 'scale-105 ring-2 ring-white'
								: selectedLine
									? 'opacity-40 hover:opacity-85'
									: 'opacity-90 hover:opacity-100'}"
							onclick={() => (selectedLine = active ? null : line.name)}
						>
							{line.name}
						</button>
					{/each}
					{#if selectedLine && !busLines.some((l) => l.name === selectedLine)}
						<button
							type="button"
							aria-pressed="true"
							class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-secondary px-2.5 text-xs font-semibold text-white ring-2 ring-white"
							onclick={() => (selectedLine = null)}
						>
							Linea {selectedLine} ×
						</button>
					{/if}
				</div>
			{/if}
			{#each filteredDirections as direction, i (i)}
				<BoardList
					items={direction.trips}
					heading={direction.name}
					alone={filteredDirections.length < 2}
					{stale}
				/>
			{/each}
		{/if}
		{#if listFading}
			<div aria-hidden="true" class="skeleton-out pointer-events-none absolute inset-x-0 top-0">
				<Skeleton kind="train" exiting />
			</div>
		{/if}
	</main>
{:else}
	<div aria-hidden="true" class="mt-2 divide-y divide-white/10 opacity-45 select-none">
		{#each [0, 1, 2] as i (i)}
			<div class="flex min-h-16 items-center gap-x-3 py-3">
				<div class="size-10 shrink-0 rounded-md bg-white/10 motion-safe:animate-pulse"></div>
				<div class="grow space-y-2">
					<div class="h-5 w-40 rounded bg-white/10 motion-safe:animate-pulse"></div>
					<div class="h-3.5 w-24 rounded bg-white/10 motion-safe:animate-pulse"></div>
				</div>
			</div>
		{/each}
	</div>
{/if}

<footer class="my-5 text-sm text-neutral-400">
	<details class="space-y-2">
		<summary class="cursor-pointer py-3">Legenda e aggiornamenti</summary>
		{#if station}
			<div>
				<a
					href="https://iechub.rfi.it/ArriviPartenze/ArrivalsDepartures/Monitor?placeId={station.id}&arrivals={!station.isDeparture}"
				>
					RFI
				</a> · Dati ogni 30 s · Ritardi a intervalli di 5 min
			</div>
			{#if station.trains.some((t) => t.isIncomplete || t.isReplacedByBus)}
				<div>Verifica i bus sostitutivi sull’orario ufficiale.</div>
			{/if}
		{:else}
			<div>
				<span
					role="img"
					aria-label="Dati in tempo reale"
					class="live-signal mr-1 inline-block size-2 rounded-full bg-sky-400"
				></span> In tempo reale · Aggiornamento ogni 30 s
			</div>
			<div>
				<span
					role="img"
					aria-label="Dati non aggiornati"
					class="mr-1 inline-block size-2 rounded-full bg-amber-400"
				></span> Posizione di oltre 5 min fa o aggiornamento fallito
			</div>
			<div><Flag class="inline size-4" /> Fine corsa a questa fermata</div>
		{/if}
	</details>
	<FooterNavigation className="mt-1" isBus={!station} />
</footer>
