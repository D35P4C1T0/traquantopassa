<script lang="ts">
	import { getContext, onMount } from 'svelte';
	import { resolve } from '$app/paths';

	import {
		MapPin,
		ChartColumn,
		Search,
		Star,
		Locate,
		LoaderCircle,
		CircleHelp,
		BusFront,
		TrainFront,
		X,
	} from '@lucide/svelte';
	import { distance, getCurrentPosition, isGeolocationGranted } from '#lib/location-helpers.js';
	import type { Coordinates } from '#lib/Coordinates.js';
	import type { Favorites } from '#lib/storage/favorites.svelte.js';
	import { readTab, writeStored } from '#lib/storage/safe-storage.js';
	import Button from './ui/Button.svelte';
	import Input from './ui/Input.svelte';
	import NativeSelect from './ui/NativeSelect.svelte';
	import ModesSwitch from './ModesSwitch.svelte';
	import Notice from './Notice.svelte';
	import FooterNavigation from './FooterNavigation.svelte';
	import PlaceCard from './PlaceCard.svelte';

	const tabs = [
		{ id: 'all', label: 'Più vicine', icon: MapPin },
		{ id: 'ranked', label: 'Più usate', icon: ChartColumn },
		{ id: 'filter', label: 'Cerca', icon: Search },
		{ id: 'favorites', label: 'Preferiti', icon: Star },
	] as const;
	type Tab = (typeof tabs)[number]['id'];
	let {
		data,
		filters = $bindable(),
	}: {
		data:
			| import('../../routes/autobus/$types.js').PageData
			| import('../../routes/treni/$types.js').PageData;
		filters: { query: string; line: string };
	} = $props();
	const bus = $derived('rankings' in data);
	const key = $derived(bus ? 'tqp_stops_default_tab' : 'tqp_stations_default_tab');
	const available = $derived(tabs.filter((tab) => bus || tab.id !== 'ranked'));
	const favorites = getContext<Favorites>('favorites');
	let active = $state<Tab>('all');
	let position = $state<Coordinates | null>(null);
	let locating = $state(false);
	let ask = $state(false);
	let locationError = $state('');
	const places = $derived.by(() => {
		const { places } = data;
		if (active === 'favorites') return places.filter((place) => favorites.value.includes(place.id));
		if (active === 'ranked' && 'rankings' in data) {
			const { rankings } = data;
			return places.filter((p) => rankings[p.id]).sort((a, b) => rankings[b.id] - rankings[a.id]);
		}
		if (active === 'filter') {
			const { query, line } = filters;
			const pattern = new RegExp(
				(bus ? '\\b' : '') + query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
				'i',
			);
			return places.filter(
				(p) =>
					(!line || p.lines.some((l) => String(l.id) === line)) &&
					(pattern.test(p.name) || (bus && (p.id.includes(query) || p.slug.includes(query)))),
			);
		}
		// Piazza Dante is the bus directory's default origin.
		const origin = position ?? (bus ? { latitude: 46.071756, longitude: 11.119511 } : null);
		if (!origin) return places;
		return places
			.map((place) => ({ place, meters: distance(origin, place.coordinates) }))
			.sort((a, b) => a.meters - b.meters)
			.map((item) => item.place);
	});
	onMount(async () => {
		active = readTab(
			key,
			available.map((t) => t.id),
			'all',
		);
		if (await isGeolocationGranted()) await locate();
		else ask = true;
	});
	async function locate() {
		locationError = '';
		ask = false;
		locating = true;
		try {
			position = (await getCurrentPosition()).coords;
		} catch (error) {
			locationError =
				typeof error === 'object' && error !== null && 'code' in error && error.code === 1
					? 'Consenti l’accesso alla posizione nelle impostazioni del browser.'
					: 'Controlla i servizi di localizzazione e riprova.';
			ask = true;
		} finally {
			locating = false;
		}
	}
	function clear() {
		filters = { query: '', line: '' };
	}
	function select(tab: Tab) {
		active = tab;
		clear();
		writeStored(key, tab);
	}
</script>

<svelte:head>
	<title>{bus ? 'Fermate autobus' : 'Stazioni ferroviarie'} · Tra quanto passa</title>
</svelte:head>
<header>
	<h1 class="page-title">{bus ? 'Fermate autobus' : 'Stazioni ferroviarie'}</h1>
	<div class="mt-1 mb-5 text-sm text-neutral-400">
		{bus ? 'Città di Trento' : 'Brennero e Valsugana'}
	</div>
	<ModesSwitch isBus={bus} />
</header>
<main class="space-y-4">
	<div class={['switch-tabs', bus ? 'text-teal-300' : 'text-amber-400']}>
		{#each available as tab (tab.id)}
			<Button
				class="max-xs:flex-col max-xs:gap-1 max-xs:py-2 max-xs:text-xs"
				aria-pressed={active === tab.id}
				variant="plain"
				onclick={() => select(tab.id)}
			>
				<tab.icon class="size-4" />{tab.label}
			</Button>
		{/each}
	</div>
	{#if 'metadataStale' in data && data.metadataStale}
		<Notice title="Elenco non aggiornato">Fermate e linee potrebbero essere cambiate.</Notice>
	{/if}
	{#if active === 'all' && ask}
		{#if locationError}<Notice title="Posizione non disponibile">{locationError}</Notice>{/if}
		<div>
			<Button variant="secondary" onclick={locate} class="w-full">
				<Locate class="size-4" />Consenti accesso alla posizione
			</Button>
		</div>
	{:else if active === 'all' && locating}
		<div role="status" class="grid min-h-11 grid-flow-col place-content-center items-center gap-2">
			<LoaderCircle class="inline size-4 animate-spin" /> Caricamento posizione...
		</div>
	{:else if active === 'filter'}
		<div class="grid gap-3 sm:grid-cols-2">
			<div class="flex gap-2">
				<label class="relative min-w-0 grow">
					<Search class="absolute top-3 left-3 size-5" /><Input
						class="pl-10!"
						type="search"
						aria-label="Cerca per nome o codice"
						placeholder={bus ? 'Cerca fermata...' : 'Cerca stazione...'}
						bind:value={filters.query}
					/>
				</label>
				{#if bus}<Button
						href={resolve('/aiuto')}
						aria-label="Istruzioni"
						variant="secondary"
						size="icon"
					>
						<CircleHelp class="size-5" />
					</Button>{/if}
			</div>
			<div class="flex min-w-0 gap-2">
				<div class="relative min-w-0 grow">
					<span class="pointer-events-none absolute top-3 left-3 z-10">
						{#if bus}<BusFront class="size-5" />{:else}<TrainFront class="size-5" />{/if}
					</span>
					<NativeSelect
						aria-label="Filtra per linea o ferrovia"
						bind:value={filters.line}
						class="[&_select]:pl-10"
					>
						<option value="">{bus ? 'Filtra per linea' : 'Filtra per ferrovia'}</option>
						{#each data.lines as line (line.id)}<option value={String(line.id)}>
								{line.label}
							</option>{/each}
					</NativeSelect>
				</div>
				<Button
					variant="secondary"
					size="icon"
					aria-label="Rimuovi filtri"
					title="Rimuovi filtri"
					disabled={!filters.query && !filters.line}
					onclick={clear}
				>
					<X class="size-4" />
				</Button>
			</div>
		</div>
	{:else if active === 'favorites' && !places.length}
		<p class="text-center text-muted-foreground">
			Premi la stella per aggiungere {bus ? 'una fermata' : 'una stazione'} ai preferiti.
		</p>
	{/if}
	<div class="divide-y divide-white/15 border-y border-white/15">
		{#each places as place (place.id)}
			<PlaceCard {place} {bus} />
		{/each}
	</div>
</main>
<FooterNavigation className="my-8" isBus={bus} />
