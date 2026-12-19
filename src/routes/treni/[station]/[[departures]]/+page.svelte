<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { createBoardClock, timeAgo } from '#lib/clock.svelte.js';
	import { startRefresh } from '#lib/refresh.js';
	import DataStatus from '#lib/components/DataStatus.svelte';
	import Train from './Train.svelte';
	import FooterNavigation from '#lib/components/FooterNavigation.svelte';
	import { onMount, setContext } from 'svelte';
	import { resolve } from '$app/paths';
	import { fetchBoard } from '#lib/refresh.js';
	import type StationDetails from '#lib/StationDetails.js';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';
	import ModesSwitch from '#lib/components/ModesSwitch.svelte';
	import DepartingTrainAnimation from './DepartingTrainAnimation.svelte';
	import StationFavoriteButton from '#lib/components/StationFavoriteButton.svelte';
	import type { ExpandedTripState } from '#lib/Trip.js';
	import ArrivalsDeparturesSwitch from '#lib/components/ArrivalsDeparturesSwitch.svelte';

	let { data } = $props();

	let live = $state<StationDetails | null>(null);
	let details = $derived(live ?? data.details);
	$effect(() => {
		if (data.details) {
			live = null;
			refreshFailed = false;
		}
	});
	const clock = createBoardClock();
	let showMore = $state(false);
	let showMoreInProgress = $state(false);
	let limit = $derived(showMore ? Infinity : 5);

	let refreshFailed = $state(false);

	const trainState: ExpandedTripState = {
		id: null,
	};
	const expandedTrain = $state(trainState);
	setContext('expandedTrain', expandedTrain);

	onMount(() =>
		startRefresh(
			async () => {
				const source = data.details;
				const next = await fetchBoard<StationDetails>(
					resolve('/api/stations/[station]', { station: source.canonicalSlug }) +
						(source.isDeparture ? '' : '?arrivals=1'),
				);
				if (source === data.details) live = next;
			},
			(failed) => (refreshFailed = failed),
		),
	);
</script>

<svelte:head>
	<title>Stazione di {details.name}</title>
	<link rel="canonical" href="{data.baseUrl}/treni/{details.canonicalSlug}" />
</svelte:head>

<header>
	<h1 class="text-center text-4xl font-semibold">
		Stazione di {details.name}
		<StationFavoriteButton stationId={details.id} className="pl-1" />
	</h1>
	<div class="mt-1 text-center text-sm">
		aggiornato {timeAgo(new Date(details.lastUpdatedAt).getTime(), clock.now)}
	</div>

	{#if details.stopSlug}
		<div class="mt-6 flex justify-center">
			<ModesSwitch isBus={false} stopSlug={details.stopSlug} stationSlug={details.canonicalSlug} />
		</div>
	{/if}

	<div class="mt-6 flex justify-center">
		<ArrivalsDeparturesSwitch
			isDeparture={details.isDeparture}
			stationSlug={details.canonicalSlug}
		/>
	</div>
</header>

<DataStatus
	cachedAt={details.lastUpdatedAt}
	stale={details.stale}
	partial={details.partial}
	metadataStale={details.metadataStale}
	failed={refreshFailed}
>
	<main>
		<div class="mt-10 flex flex-col">
			{#if details.trains.length > 0}
				{#key details.isDeparture}
					<!-- key to prevent the (slow) transition on arrival/departure switch -->
					{#each details.trains.slice(0, limit) as train (train.id)}
						<div
							animate:flip={{ delay: 300 }}
							in:fade={{ delay: showMoreInProgress ? 0 : 800, duration: 300 }}
							out:fade={{ duration: 300 }}
						>
							<Train {train} />
						</div>
					{/each}
				{/key}

				{#if !showMore && details.trains.length > limit}
					<Button
						variant="secondary"
						class="mt-2"
						onclick={() => {
							showMore = true;
							showMoreInProgress = true;
							setTimeout(() => {
								showMoreInProgress = false;
							}, 50);
						}}
					>
						Mostra tutti
					</Button>
				{/if}
			{:else}
				<div class="text-center">Nessun treno previsto</div>
			{/if}
		</div>
	</main>
</DataStatus>

<footer class="my-12">
	<div class="text-sm text-neutral-500">
		<div>
			<a
				href="https://iechub.rfi.it/ArriviPartenze/ArrivalsDepartures/Monitor?placeId={data.details
					.id}&arrivals={!data.details.isDeparture}"
			>
				Dati RFI
			</a>. La granularità dei ritardi è di 5 minuti. I dati sugli autobus sostitutivi non sono
			sempre affidabili, verifica sugli orari.
		</div>

		<div class="mt-2">
			<span class="inline-block w-5">
				<DepartingTrainAnimation />
			</span>
			indica che il treno è in partenza.
		</div>

		<div class="mt-2">
			⚠️ indica che i dettagli sul treno cancellato sono temporaneamente non disponibili (il treno
			potrebbe essere sostituito da bus).
		</div>

		<div class="mt-2">La pagina si aggiorna automaticamente ogni 30 secondi.</div>
	</div>

	<FooterNavigation className="mt-6" isBus={false} />
</footer>
