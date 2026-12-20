<script lang="ts">
	import { onMount, setContext } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		ArrowDownLeft,
		ArrowUpRight,
		ChevronDown,
		CircleAlert,
		Flag,
		WifiOff,
	} from '@lucide/svelte';
	import { createBoardClock, timeAgo } from '#lib/clock.svelte.js';
	import { fetchBoard, startRefresh } from '#lib/refresh.js';
	import type { StationDetails, StopGroupDetails } from '#lib/types.js';
	import BoardList from './BoardList.svelte';
	import FavoriteButton from './FavoriteButton.svelte';
	import FooterNavigation from './FooterNavigation.svelte';
	import ModesSwitch from './ModesSwitch.svelte';

	type Details = StationDetails | StopGroupDetails;
	let { initial, baseUrl }: { initial: Details; baseUrl: string } = $props();
	let details = $derived(initial);
	let failed = $state(false);
	let online = $state(true);
	const clock = createBoardClock();
	setContext('timeState', clock);

	const station = $derived('trains' in details ? details : null);
	const stop = $derived('directions' in details ? details : null);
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
	<div class="flex items-center justify-between gap-3">
		<h1 class="page-title">{details.name}</h1>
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
					<span role="status">{warning}</span><ChevronDown class="size-4 group-open:rotate-180" />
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
				aria-current={station.isDeparture ? 'page' : undefined}
			>
				<ArrowUpRight class="size-4" />Partenze
			</a>
			<a
				href={resolve('/treni/[station]/[[departures]]', {
					station: station.canonicalSlug,
					departures: 'arrivi',
				})}
				aria-current={!station.isDeparture ? 'page' : undefined}
			>
				<ArrowDownLeft class="size-4" />Arrivi
			</a>
		</nav>
	{:else if stop?.trainStationSlug}
		<ModesSwitch isBus stopSlug={stop.canonicalSlug} stationSlug={stop.trainStationSlug} />
	{/if}
</header>

{#if !expired}
	<main>
		{#if station}
			<BoardList rail={station.isDeparture ? 'departures' : 'arrivals'} items={station.trains} />
		{:else if stop}
			{#each stop.directions as direction, i (i)}
				<BoardList
					items={direction.trips}
					heading={direction.name}
					alone={stop.directions.length < 2}
					{stale}
				/>
			{/each}
		{/if}
	</main>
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
