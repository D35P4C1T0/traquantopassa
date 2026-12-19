<script lang="ts">
	import { onMount, setContext } from 'svelte';
	import { resolve } from '$app/paths';
	import { Flag, WifiOff, CircleAlert, ChevronDown } from '@lucide/svelte';
	import { createBoardClock, timeAgo } from '#lib/clock.svelte.js';
	import { startRefresh, fetchBoard } from '#lib/refresh.js';
	import type { StationDetails, StopGroupDetails } from '#lib/Board.js';

	import ModesSwitch from '../ModesSwitch.svelte';
	import ArrivalsDeparturesSwitch from '../ArrivalsDeparturesSwitch.svelte';
	import FooterNavigation from '../FooterNavigation.svelte';
	import FavoriteButton from '../FavoriteButton.svelte';

	import LiveTripAnimation from './LiveTripAnimation.svelte';
	import BoardList from './BoardList.svelte';

	type Details = StationDetails | StopGroupDetails;
	let { initial, baseUrl }: { initial: Details; baseUrl: string } = $props();
	let details = $derived(initial);
	let failed = $state(false);
	const clock = createBoardClock();
	setContext('timeState', clock);
	const station = $derived('trains' in details ? details : null);
	const title = $derived(station ? 'Stazione di ' + station.name : details.name);
	const age = $derived(
		Math.max(0, Math.floor((clock.now - details.lastUpdatedAt.getTime()) / 1000)),
	);
	let online = $state(true);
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
			(value) => (failed = value),
		),
	);
</script>

<svelte:window bind:online />
<svelte:head>
	<title>{title}</title>
	<link rel="canonical" href="{baseUrl}/{station ? 'treni/' : ''}{details.canonicalSlug}" />
</svelte:head>
<header>
	<div class="flex items-center justify-between gap-3">
		<h1 class="page-title">{details.name}</h1>
		<FavoriteButton
			id={'trains' in details ? details.id : details.code}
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
	{#if 'trains' in details}
		{#if details.stopSlug}
			<ModesSwitch stopSlug={details.stopSlug} stationSlug={details.canonicalSlug} />
		{/if}
		<ArrivalsDeparturesSwitch
			isDeparture={details.isDeparture}
			stationSlug={details.canonicalSlug}
		/>
	{:else if details.trainStationSlug}
		<ModesSwitch isBus stopSlug={details.canonicalSlug} stationSlug={details.trainStationSlug} />
	{/if}
</header>
{#if !expired}
	<main>
		{#if 'trains' in details}
			<BoardList rail={details.isDeparture ? 'departures' : 'arrivals'} items={details.trains} />
		{:else}
			{#each details.directions as direction, i (i)}
				<BoardList
					items={direction.trips}
					heading={direction.name}
					alone={details.directions.length < 2}
					{stale}
				/>
			{/each}
		{/if}
	</main>
{/if}
<footer class="my-5 text-sm text-neutral-400">
	<details class="space-y-2">
		<summary class="cursor-pointer py-3">Legenda e aggiornamenti</summary>
		{#if 'trains' in details}
			<div>
				<a
					href="https://iechub.rfi.it/ArriviPartenze/ArrivalsDepartures/Monitor?placeId={details.id}&arrivals={!details.isDeparture}"
				>
					RFI
				</a> · Dati ogni 30 s · Ritardi a intervalli di 5 min
			</div>
			{#if details.trains.some((train) => train.isIncomplete || train.isReplacedByBus)}
				<div>Verifica i bus sostitutivi sull’orario ufficiale.</div>
			{/if}
		{:else}
			<div>
				<LiveTripAnimation className="inline-block mr-1" live="green" /> In tempo reale · Aggiornamento
				ogni 30 s
			</div>
			<div>
				<LiveTripAnimation className="inline-block mr-1" live="yellow" /> Posizione di oltre 5 min fa
				o aggiornamento fallito
			</div>
			<div><Flag class="inline size-4" /> Fine corsa a questa fermata</div>
		{/if}
	</details>
	<FooterNavigation className="mt-1" isBus={!station} />
</footer>
