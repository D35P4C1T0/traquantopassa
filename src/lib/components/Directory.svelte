<script lang="ts">
	import { getContext, onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		BusFront,
		ChartColumn,
		ChevronDown,
		CircleHelp,
		LoaderCircle,
		Locate,
		MapPin,
		Search,
		Star,
		TrainFront,
		X,
	} from '@lucide/svelte';
	import { distance, getCurrentPosition, isGeolocationGranted } from '#lib/location-helpers.js';
	import { readTab, writeStored, type Favorites } from '#lib/storage.svelte.js';
	import type { Coordinates, DirectoryData } from '#lib/types.js';
	import Button from './Button.svelte';
	import FavoriteButton from './FavoriteButton.svelte';
	import FooterNavigation from './FooterNavigation.svelte';
	import ModesSwitch from './ModesSwitch.svelte';
	import Notice from './Notice.svelte';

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
	}: { data: DirectoryData; filters: { query: string; line: string } } = $props();

	const bus = $derived(Boolean(data.rankings));
	const key = $derived(bus ? 'tqp_stops_default_tab' : 'tqp_stations_default_tab');
	const available = $derived(tabs.filter((t) => bus || t.id !== 'ranked'));
	const favorites = getContext<Favorites>('favorites');
	let active = $state<Tab>('all');
	let position = $state<Coordinates | null>(null);
	let locating = $state(false);
	let ask = $state(false);
	let locationError = $state('');
	const batch = 30;
	let limit = $state(batch);

	const lineById = $derived(new Map(data.lines.map((l) => [l.id, l])));

	const places = $derived.by(() => {
		const { places, rankings } = data;
		if (active === 'favorites') {
			const favSet = new Set(favorites.value);
			return places.filter((p) => favSet.has(p.id));
		}
		if (active === 'ranked' && rankings)
			return places.filter((p) => rankings[p.id]).sort((a, b) => rankings[b.id] - rankings[a.id]);
		if (active === 'filter') {
			const { query, line } = filters;
			const lineId = line ? (bus ? Number(line) : line) : null;
			const re = query
				? new RegExp((bus ? '\\b' : '') + query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
				: null;
			return places.filter(
				(p) =>
					(lineId === null || p.lineIds.includes(lineId)) &&
					(!re || re.test(p.name) || (bus && (p.id.includes(query) || p.slug.includes(query)))),
			);
		}
		// Piazza Dante is the bus directory's default origin.
		const origin = position ?? (bus ? { latitude: 46.071756, longitude: 11.119511 } : null);
		return origin
			? places
					.map((p) => ({ p, d: distance(origin, { latitude: p.lat, longitude: p.lng }) }))
					.sort((a, b) => a.d - b.d)
					.map((x) => x.p)
			: places;
	});

	$effect(() => {
		void [active, filters.query, filters.line];
		limit = batch;
	});

	function loadMore(node: HTMLElement) {
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) limit += batch;
			},
			{ rootMargin: '400px' },
		);
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}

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
		} catch (err) {
			locationError =
				typeof err === 'object' && err !== null && 'code' in err && err.code === 1
					? 'Consenti l’accesso alla posizione nelle impostazioni del browser.'
					: 'Controlla i servizi di localizzazione e riprova.';
			ask = true;
		} finally {
			locating = false;
		}
	}

	const clear = () => (filters = { query: '', line: '' });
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
	{#if data.metadataStale}
		<Notice title="Elenco non aggiornato">Fermate e linee potrebbero essere cambiate.</Notice>
	{/if}
	{#if active === 'all' && ask}
		{#if locationError}<Notice title="Posizione non disponibile">{locationError}</Notice>{/if}
		<Button variant="secondary" onclick={locate} class="w-full">
			<Locate class="size-4" />Consenti accesso alla posizione
		</Button>
	{:else if active === 'all' && locating}
		<div role="status" class="grid min-h-11 grid-flow-col place-content-center items-center gap-2">
			<LoaderCircle class="inline size-4 animate-spin" /> Caricamento posizione...
		</div>
	{:else if active === 'filter'}
		<div class="grid gap-3 sm:grid-cols-2">
			<div class="flex gap-2">
				<label class="relative min-w-0 grow">
					<Search class="absolute top-3 left-3 size-5" />
					<input
						class="field pl-10"
						type="search"
						aria-label="Cerca per nome o codice"
						placeholder={bus ? 'Cerca fermata...' : 'Cerca stazione...'}
						bind:value={filters.query}
					/>
				</label>
				{#if bus}
					<Button href={resolve('/aiuto')} aria-label="Istruzioni" variant="secondary" size="icon">
						<CircleHelp class="size-5" />
					</Button>
				{/if}
			</div>
			<div class="flex min-w-0 gap-2">
				<div class="relative min-w-0 grow">
					<span class="pointer-events-none absolute top-3 left-3 z-10">
						{#if bus}<BusFront class="size-5" />{:else}<TrainFront class="size-5" />{/if}
					</span>
					<select
						aria-label="Filtra per linea o ferrovia"
						bind:value={filters.line}
						class="field appearance-none pe-9 pl-10"
					>
						<option value="">{bus ? 'Filtra per linea' : 'Filtra per ferrovia'}</option>
						{#each data.lines as line (line.id)}
							<option value={String(line.id)}>{line.label}</option>
						{/each}
					</select>
					<ChevronDown
						class="pointer-events-none absolute top-3 right-3 size-5 text-muted-foreground"
					/>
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
		{#each places.slice(0, limit) as place (place.id)}
			<div class="lazy-row relative w-full">
				<a
					data-nav-title={place.name}
					href={bus
						? resolve('/[stop]', { stop: place.slug })
						: resolve('/treni/[station]/[[departures]]', { station: place.slug })}
					class="block py-4 pr-12 text-lg font-medium tracking-tight no-underline hover:bg-white/5"
				>
					{place.name}
					<span class="block text-sm text-muted-foreground">/{place.slug}</span>
					<div
						class={bus
							? 'mt-2 flex flex-wrap gap-1.5'
							: 'mt-1 flex flex-col text-sm text-muted-foreground'}
					>
						{#each place.lineIds as lineId (lineId)}
							{@const line = lineById.get(lineId)}
							{#if line}
								<span
									class={bus
										? 'grid size-7 place-items-center rounded-sm text-base font-semibold'
										: 'font-normal'}
									style:background-color={line.color}
								>
									{line.name}
								</span>
							{/if}
						{/each}
					</div>
				</a>
				<FavoriteButton
					id={place.id}
					className="absolute top-2 right-0 grid size-11 place-items-center text-neutral-400 hover:text-white"
				/>
			</div>
		{/each}
	</div>
	{#if places.length > limit}
		<div use:loadMore>
			<Button variant="secondary" class="w-full" onclick={() => (limit += batch)}>
				Mostra altri {places.length - limit}
			</Button>
		</div>
	{/if}
</main>
<FooterNavigation className="my-8" isBus={bus} />
