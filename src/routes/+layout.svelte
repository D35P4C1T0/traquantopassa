<script lang="ts">
	import '../app.css';
	import interFont from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
	import { setContext, type Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import {
		ArrowDownLeft,
		ArrowLeft,
		ArrowUpRight,
		BusFront,
		ChartColumn,
		MapPin,
		Search,
		Star,
		TrainFront,
	} from '@lucide/svelte';
	import { Favorites } from '#lib/storage.svelte.js';
	import Button from '#lib/components/Button.svelte';
	import ModesSwitch from '#lib/components/ModesSwitch.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';

	let { children, data }: { children?: Snippet; data: import('./$types.js').LayoutData } = $props();
	setContext('favorites', new Favorites('tqp_stops_favorites'));

	type LoadingKind = 'home' | 'directory' | 'bus' | 'train';
	type SkeletonSnap = { kind: LoadingKind; title: string; paired: boolean; departure: boolean };

	let navHint = $state({ title: '', paired: false });
	let fromMap = $state(false);
	let pageEnter = $state(false);
	const isBoardRoute = (id: string | null | undefined) =>
		id === '/[stop]' || id === '/treni/[station]/[[departures]]';

	afterNavigate(({ from, to }) => {
		if (from?.route.id === '/mappa' && isBoardRoute(to?.route.id)) fromMap = true;
		else if (!isBoardRoute(to?.route.id)) fromMap = false;
		if (
			from &&
			to &&
			to.route.id !== '/mappa' &&
			!reveal &&
			!(
				from.route.id === '/treni/[station]/[[departures]]' &&
				to.route.id === '/treni/[station]/[[departures]]' &&
				from.params?.station === to.params?.station
			)
		) {
			pageEnter = true;
			setTimeout(() => (pageEnter = false), 190);
		}
	});

	const sameStationTab = $derived(
		navigating.from?.route.id === '/treni/[station]/[[departures]]' &&
			navigating.to?.route.id === '/treni/[station]/[[departures]]' &&
			navigating.from.params?.station === navigating.to.params?.station,
	);
	const loadingKind = $derived.by((): LoadingKind | null => {
		if (sameStationTab) return null;
		const id = navigating.to?.route.id;
		if (id === '/[stop]') return 'bus';
		if (id === '/treni/[station]/[[departures]]') return 'train';
		if (id === '/autobus') return 'directory';
		if (id === '/') return 'home';
		return null;
	});
	let showSkeleton = $state(false);
	let fading = $state<SkeletonSnap | null>(null);
	let reveal = $state<{ title: boolean } | null>(null);
	let lastShown: SkeletonSnap | null = null;
	$effect(() => {
		if (!loadingKind) {
			showSkeleton = false;
			return;
		}
		const timer = setTimeout(() => (showSkeleton = true), 120);
		return () => clearTimeout(timer);
	});
	$effect(() => {
		if (showSkeleton && loadingKind) {
			lastShown = {
				kind: loadingKind,
				title: navHint.title,
				paired: navHint.paired,
				departure: navigating.to?.params?.departures !== 'arrivi',
			};
			fading = null;
			reveal = null;
			return;
		}
		if (!lastShown) return;
		const prev = lastShown;
		lastShown = null;
		if (prev.kind === 'directory') return;
		fading = prev;
		reveal = { title: !prev.title && prev.kind !== 'home' };
		const fadeTimer = setTimeout(() => (fading = null), 430);
		const revealTimer = setTimeout(() => (reveal = null), 650);
		return () => {
			clearTimeout(fadeTimer);
			clearTimeout(revealTimer);
		};
	});
	const activeRoute = $derived(
		showSkeleton && navigating.to ? navigating.to.route.id : page.route.id,
	);
	const backToMap = $derived(
		isBoardRoute(activeRoute) &&
			(fromMap ||
				(navigating.from?.route.id === '/mappa' && isBoardRoute(navigating.to?.route.id))),
	);

	function captureHint(event: Event) {
		const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
		if (!link) return;
		navHint = { title: link.dataset.navTitle ?? '', paired: link.dataset.navPaired === '1' };
	}
</script>

<svelte:head>
	<link rel="preload" as="font" type="font/woff2" href={interFont} crossorigin="anonymous" />
	{#if data.analyticsUrl}
		<script
			defer
			src="https://gc.zgo.at/count.js"
			data-goatcounter="{data.analyticsUrl}/count"
		></script>
	{/if}
</svelte:head>

{#if navigating.to}
	<div
		class="navigation-progress pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-amber-400"
		role="progressbar"
		aria-label="Caricamento"
	></div>
{/if}

<svelte:document onpointerdown={captureHint} onclick={captureHint} />

{#snippet skeletonShell(
	kind: LoadingKind,
	title: string,
	paired: boolean,
	isDeparture: boolean,
	exiting: boolean,
)}
	{#if kind === 'home'}
		<svelte:element this={exiting ? 'div' : 'header'} class:invisible={exiting}>
			<svelte:element
				this={exiting ? 'div' : 'h1'}
				class="page-title text-[clamp(2.25rem,10.5vw,3.35rem)]!"
			>
				Tra quanto passa<span class="text-amber-400">?</span>
			</svelte:element>
		</svelte:element>
		<svelte:element this={exiting ? 'div' : 'main'} class="mt-4">
			<div
				class="flex min-h-11 items-center justify-between border-b border-neutral-600"
				class:invisible={exiting}
			>
				<svelte:element
					this={exiting ? 'div' : 'h2'}
					class="text-base font-medium text-neutral-400"
				>
					Le mie fermate
				</svelte:element>
			</div>
			<Skeleton kind="home" {exiting} />
		</svelte:element>
	{:else if kind === 'directory'}
		<header>
			<h1 class="page-title">Fermate autobus</h1>
			<div class="mt-1 mb-5 text-sm text-neutral-400">Città di Trento</div>
			<ModesSwitch isBus />
		</header>
		<main class="space-y-4">
			<div class="switch-tabs text-teal-300">
				{#each [{ l: 'Più vicine', i: MapPin }, { l: 'Più usate', i: ChartColumn }, { l: 'Cerca', i: Search }, { l: 'Preferiti', i: Star }] as tab (tab.l)}
					<span
						class="-mb-px flex min-h-12 flex-1 items-center justify-center gap-1.5 text-sm font-medium text-neutral-400 max-xs:flex-col max-xs:gap-1 max-xs:py-2 max-xs:text-xs"
					>
						<tab.i class="size-4" />{tab.l}
					</span>
				{/each}
			</div>
			<Skeleton kind="directory" />
		</main>
	{:else}
		{@const isTrain = kind === 'train'}
		<svelte:element this={exiting ? 'div' : 'header'}>
			<div
				class="mb-0.5 flex items-center gap-1.5 text-xs font-medium tracking-wide {isTrain
					? 'text-amber-400/90'
					: 'text-teal-300/90'}"
				class:invisible={exiting}
			>
				{#if isTrain}
					<TrainFront class="size-3.5 shrink-0" />Stazione ferroviaria
				{:else}
					<BusFront class="size-3.5 shrink-0" />Fermata autobus
				{/if}
			</div>
			<div class="flex items-center justify-between gap-3">
				<svelte:element
					this={exiting ? 'div' : 'h1'}
					class="page-title flex h-[2.5em] min-w-0 grow items-center"
				>
					{#if title}
						<span class="line-clamp-2" class:invisible={exiting}>{title}</span>
					{:else}
						<span
							data-skel-row
							style:--i={0}
							class="block h-[1em] w-[10ch] max-w-full rounded bg-white/10"
							class:motion-safe:animate-pulse={!exiting}
						></span>
					{/if}
				</svelte:element>
				<div
					class="grid size-11 shrink-0 place-items-center text-neutral-500"
					class:invisible={exiting}
				>
					<Star class="size-6" />
				</div>
			</div>
			<div class="mb-2 flex min-h-8 items-center">
				<span
					data-skel-row
					style:--i={0}
					class="h-3.5 w-32 rounded bg-white/10"
					class:motion-safe:animate-pulse={!exiting}
				></span>
			</div>
			{#if paired}
				{#if exiting}
					<div class="h-[52px]"></div>
				{:else}
					<ModesSwitch isBus={!isTrain} />
				{/if}
			{/if}
			{#if isTrain}
				<div class="switch-tabs text-amber-400" class:invisible={exiting}>
					<span
						aria-current={isDeparture ? 'page' : undefined}
						class="-mb-px flex min-h-12 flex-1 items-center justify-center gap-1.5 border-b-2 text-sm font-medium {isDeparture
							? 'border-current text-amber-400'
							: 'border-transparent text-neutral-400'}"
					>
						<ArrowUpRight class="size-4" />Partenze
					</span>
					<span
						aria-current={!isDeparture ? 'page' : undefined}
						class="-mb-px flex min-h-12 flex-1 items-center justify-center gap-1.5 border-b-2 text-sm font-medium {!isDeparture
							? 'border-current text-amber-400'
							: 'border-transparent text-neutral-400'}"
					>
						<ArrowDownLeft class="size-4" />Arrivi
					</span>
				</div>
			{/if}
		</svelte:element>
		<svelte:element this={exiting ? 'div' : 'main'}>
			<Skeleton {kind} {exiting} />
		</svelte:element>
	{/if}
{/snippet}

<div
	class="mx-auto max-w-[600px] px-5"
	class:mt-10={activeRoute === '/'}
	class:mt-4={activeRoute !== '/'}
>
	{#if activeRoute !== '/' && activeRoute !== '/mappa'}
		<Button
			variant="plain"
			href={backToMap ? resolve('/mappa') : resolve('/')}
			class="group mb-3 inline-flex min-h-11 items-center gap-2 text-sm text-neutral-300 no-underline hover:text-white"
		>
			<ArrowLeft
				class="size-4 text-amber-400 transition-transform duration-150 group-hover:-translate-x-0.5"
			/>{backToMap ? 'Mappa' : 'Le mie fermate'}
		</Button>
	{/if}
	{#if showSkeleton && loadingKind}
		{@render skeletonShell(
			loadingKind,
			navHint.title,
			navHint.paired,
			navigating.to?.params?.departures !== 'arrivi',
			false,
		)}
	{:else}
		<div
			class="relative"
			class:page-enter={pageEnter}
			class:stop-reveal={Boolean(reveal)}
			class:stop-reveal-title={Boolean(reveal?.title)}
		>
			{@render children?.()}
			{#if fading}
				<div aria-hidden="true" class="skeleton-out pointer-events-none absolute inset-x-0 top-0">
					{@render skeletonShell(fading.kind, fading.title, fading.paired, fading.departure, true)}
				</div>
			{/if}
		</div>
	{/if}
</div>
