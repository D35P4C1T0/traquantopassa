<script lang="ts">
	import { getContext, onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		ArrowDown,
		ArrowUp,
		Briefcase,
		BusFront,
		Check,
		ChevronDown,
		ChevronRight,
		Dumbbell,
		GraduationCap,
		GripVertical,
		Heart,
		House,
		MapPin,
		Pencil,
		Plus,
		Search,
		Star,
		TrainFront,
		Trash2,
		X,
	} from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import FooterNavigation from '#lib/components/FooterNavigation.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { distance, getCurrentPosition } from '#lib/location-helpers.js';
	import { readIds, readRaw, readTab, writeStored, type Favorites } from '#lib/storage.svelte.js';
	import type { Coordinates } from '#lib/types.js';

	const key = 'tqp_home_stops';
	const colorKey = 'tqp_home_color_';
	const iconKey = 'tqp_home_icon_';
	const nameKey = 'tqp_home_name_';
	const defaults = ['train:trentofs', 'bus:20125', 'train:mezzocorona'];
	const icons = {
		train: { label: 'Treno', component: TrainFront },
		bus: { label: 'Bus', component: BusFront },
		home: { label: 'Casa', component: House },
		work: { label: 'Lavoro', component: Briefcase },
		uni: { label: 'Università', component: GraduationCap },
		gym: { label: 'Palestra', component: Dumbbell },
		heart: { label: 'Preferito', component: Heart },
		pin: { label: 'Luogo', component: MapPin },
	} as const;
	type IconId = keyof typeof icons;
	const iconIds = Object.keys(icons) as IconId[];
	const palette: Record<string, string> = {
		Ambra: 'var(--color-amber-400)',
		Turchese: 'var(--color-teal-300)',
		Azzurro: '#7dd3fc',
		Verde: '#86efac',
		Arancio: '#fdba74',
		Rosa: '#fda4af',
		Viola: '#c4b5fd',
		Bianco: '#fafafa',
	};
	const hexColor = /^#[0-9a-f]{6}$/i;
	const batch = 24;
	const collator = new Intl.Collator('it', { numeric: true });
	const defaultOrigin: Coordinates = { latitude: 46.071756, longitude: 11.119511 };
	const rowNameClass =
		'min-w-0 text-2xl leading-tight font-medium tracking-tight wrap-anywhere max-xs:text-xl max-[370px]:text-lg';

	const favorites = getContext<Favorites>('favorites');
	let { data } = $props();
	let ids = $state(defaults);
	let colors = $state<Record<string, string>>({});
	let stopIcons = $state<Record<string, IconId | ''>>({});
	let names = $state<Record<string, string>>({});
	let editing = $state(false);
	let modal = $state<'picker' | 'style' | 'rename' | 'delete' | null>(null);
	let query = $state('');
	let modeFilter = $state<'bus' | 'train' | null>(null);
	let sortBy = $state<'name' | 'distance' | 'code'>('name');
	let sortDir = $state<'asc' | 'desc'>('asc');
	let onlyFavorites = $state(false);
	let hideAdded = $state(false);
	let userPos = $state<Coordinates | null>(null);
	let limit = $state(batch);
	let vv = $state<{ height: number; top: number } | null>(null);
	let selected = $state({ id: '', label: '', defaultName: '' });
	let draftName = $state('');
	let picker: HTMLDialogElement;
	let styleDialog: HTMLDialogElement;
	let renameDialog: HTMLDialogElement;
	let deleteDialog: HTMLDialogElement;
	let results = $state<HTMLDivElement>();
	let listEl: HTMLUListElement;
	let dragging = $state<{ id: string; offsetY: number } | null>(null);

	function grad(i: number) {
		const h = Math.sin(i * 127.1) * 43758.5453123;
		return (h - Math.floor(h)) * 2 - 1;
	}
	function perlin1D(x: number) {
		const i = Math.floor(x);
		const f = x - i;
		const u = f * f * f * (f * (f * 6 - 15) + 10);
		return grad(i) * f * (1 - u) + grad(i + 1) * (f - 1) * u;
	}

	let jiggleRows: { id: string; parts: HTMLElement[] }[] = [];
	$effect(() => {
		void ids;
		if (!editing || !listEl) {
			jiggleRows = [];
			return;
		}
		jiggleRows = Array.from(listEl.querySelectorAll<HTMLElement>('[data-jiggle-row]'), (row) => ({
			id: row.dataset.jiggleRow ?? '',
			parts: Array.from(row.querySelectorAll<HTMLElement>('[data-jiggle]')),
		}));
	});

	$effect(() => {
		if (!editing || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		let frame = 0;
		const start = performance.now();
		let lastFrame = -Infinity;
		const step = (now: number) => {
			frame = requestAnimationFrame(step);
			if (now - lastFrame < 25) return;
			lastFrame = now;
			const t = (now - start) / 1000;
			const amp = Math.max(0, Math.min(1, (t - 0.06) / 0.25));
			const draggedId = dragging?.id;
			for (let i = 0; i < jiggleRows.length; i++) {
				const { id, parts } = jiggleRows[i];
				if (draggedId === id || !amp) {
					for (let j = 0; j < parts.length; j++) {
						if (parts[j].style.transform) parts[j].style.transform = '';
					}
					continue;
				}
				const seed = (i + 1) * 19.37;
				const x = perlin1D(t * 2.4 + seed) * 2.8 * amp;
				const y = perlin1D(t * 2.7 + seed + 31.7) * 2.8 * amp;
				const r = perlin1D(t * 3.1 + seed + 67.3) * 0.6 * amp;
				const tf = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${r.toFixed(2)}deg)`;
				for (let j = 0; j < parts.length; j++) parts[j].style.transform = tf;
			}
		};
		frame = requestAnimationFrame(step);
		return () => {
			cancelAnimationFrame(frame);
			for (const row of jiggleRows) {
				for (const el of row.parts) if (el.style.transform) el.style.transform = '';
			}
		};
	});

	$effect(() => {
		if (modal !== 'picker' || !window.visualViewport) return;
		const vp = window.visualViewport;
		const sync = () => {
			vv = window.innerHeight - vp.height > 100 ? { height: vp.height, top: vp.offsetTop } : null;
		};
		sync();
		vp.addEventListener('resize', sync);
		vp.addEventListener('scroll', sync);
		return () => {
			vp.removeEventListener('resize', sync);
			vp.removeEventListener('scroll', sync);
			vv = null;
		};
	});

	const catalog = $derived([
		...data.stations.map(({ id: favId, name, slug, lat, lng }) => {
			const displayName = slug === 'trentofs' ? 'Piazza Dante' : name;
			const detail = slug === 'trentofs' ? 'Trento FS' : name;
			return {
				id: 'train:' + slug,
				favId,
				train: true,
				slug,
				sortCode: slug,
				coords: { latitude: lat, longitude: lng },
				name: displayName,
				boardName: name,
				detail,
				haystack: `${displayName}\0${detail}\0${slug}`.toLowerCase(),
			};
		}),
		...data.buses.map(({ name, code, slug, lat, lng }) => {
			const displayName = code === '20125' ? 'Piazza Dante' : name;
			const detail = code === '20125' ? `${name} · ${code}` : code;
			return {
				id: 'bus:' + code,
				favId: code,
				train: false,
				slug,
				sortCode: code,
				coords: { latitude: lat, longitude: lng },
				name: displayName,
				boardName: name,
				detail,
				haystack: `${displayName}\0${detail}\0${slug}`.toLowerCase(),
			};
		}),
	]);
	const byId = $derived(new Map(catalog.map((s) => [s.id, s])));
	const search = $derived(query.trim().toLowerCase());
	const matches = $derived.by(() => {
		if (modal !== 'picker') return [];
		const favSet = onlyFavorites ? new Set(favorites.value) : null;
		const addedSet = hideAdded ? new Set(ids) : null;
		const list = catalog.filter(
			(s) =>
				(modeFilter === null || (modeFilter === 'train' ? s.train : !s.train)) &&
				(!favSet || favSet.has(s.favId)) &&
				(!addedSet || !addedSet.has(s.id)) &&
				(!search || s.haystack.includes(search)),
		);
		const dir = sortDir === 'asc' ? 1 : -1;
		if (sortBy === 'distance') {
			const origin = userPos ?? defaultOrigin;
			return list
				.map((s) => ({ s, d: distance(origin, s.coords) }))
				.sort((a, b) => (a.d - b.d) * dir)
				.map((x) => x.s);
		}
		if (sortBy === 'code') {
			return [...list].sort((a, b) => collator.compare(a.sortCode, b.sortCode) * dir);
		}
		return [...list].sort((a, b) => collator.compare(a.name, b.name) * dir);
	});

	const accent = (id: string) => {
		const c = colors[id];
		return (
			palette[c] ??
			(hexColor.test(c)
				? c
				: id.startsWith('train:')
					? 'var(--color-amber-400)'
					: 'var(--color-teal-300)')
		);
	};
	const hexAccent = (id: string) => {
		const c = accent(id);
		return c.startsWith('#') ? c : c.includes('amber') ? '#ffb900' : '#46ecd5';
	};
	const iconIdFor = (id: string): IconId =>
		stopIcons[id] || (id.startsWith('train:') ? 'train' : 'bus');
	function restoreColor(id: string) {
		const raw = readRaw(colorKey + id) ?? '';
		colors[id] = raw in palette || hexColor.test(raw) ? raw : '';
	}
	function restoreIcon(id: string) {
		stopIcons[id] = readTab(iconKey + id, [...iconIds, ''] as const, '');
	}
	function restoreName(id: string) {
		names[id] = (readRaw(nameKey + id) ?? '').trim().slice(0, 60);
	}
	function restore() {
		ids = readIds(key, defaults);
		for (const id of ids) {
			restoreColor(id);
			restoreIcon(id);
			restoreName(id);
		}
	}
	onMount(restore);

	function save(next: string[]) {
		ids = next;
		writeStored(key, ids);
	}
	function move(index: number, offset: number) {
		const next = [...ids];
		next.splice(index + offset, 0, ...next.splice(index, 1));
		save(next);
	}
	function startDrag(event: PointerEvent, id: string) {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		event.preventDefault();
		const target = event.currentTarget as HTMLElement;
		target.setPointerCapture(event.pointerId);
		let startY = event.clientY;
		dragging = { id, offsetY: 0 };

		function onMove(e: PointerEvent) {
			if (!dragging) return;
			const idx = ids.indexOf(id);
			const rows = [...listEl.children];
			if (idx > 0) {
				const prev = rows[idx - 1].getBoundingClientRect();
				if (e.clientY < prev.top + prev.height / 2) {
					move(idx, -1);
					startY -= prev.height;
				}
			}
			if (idx < ids.length - 1) {
				const next = rows[idx + 1].getBoundingClientRect();
				if (e.clientY > next.top + next.height / 2) {
					move(idx, 1);
					startY += next.height;
				}
			}
			dragging.offsetY = e.clientY - startY;
		}
		function onEnd() {
			dragging = null;
			target.removeEventListener('pointermove', onMove);
			target.removeEventListener('pointerup', onEnd);
			target.removeEventListener('pointercancel', onEnd);
		}
		target.addEventListener('pointermove', onMove);
		target.addEventListener('pointerup', onEnd);
		target.addEventListener('pointercancel', onEnd);
	}
	function setColor(color: string) {
		colors[selected.id] = color;
		writeStored(colorKey + selected.id, color);
	}
	function setIcon(icon: IconId | '') {
		stopIcons[selected.id] = icon;
		writeStored(iconKey + selected.id, icon);
	}
	function resetStyle() {
		setColor('');
		setIcon('');
		styleDialog.close();
	}
	function setName(value: string) {
		const trimmed = value.trim().slice(0, 60);
		names[selected.id] = trimmed;
		writeStored(nameKey + selected.id, trimmed);
		renameDialog.close();
	}
	async function openModal(
		kind: 'style' | 'rename' | 'delete',
		id: string,
		label: string,
		defaultName: string,
	) {
		selected = { id, label, defaultName };
		if (kind === 'rename') draftName = names[id] || defaultName;
		modal = kind;
		await tick();
		const target = kind === 'style' ? styleDialog : kind === 'rename' ? renameDialog : deleteDialog;
		target.showModal();
		if (kind === 'rename') target.querySelector('input')?.select();
	}
	function resetScroll() {
		limit = batch;
		if (results) results.scrollTop = 0;
	}
	function toggleMode(mode: 'bus' | 'train') {
		modeFilter = modeFilter === mode ? null : mode;
		resetScroll();
	}
	function selectSort(next: 'name' | 'distance' | 'code') {
		sortBy = next;
		resetScroll();
		if (next === 'distance' && !userPos) {
			getCurrentPosition()
				.then((p) => (userPos = p.coords))
				.catch(() => {});
		}
	}
	async function openPicker() {
		modal = 'picker';
		query = '';
		modeFilter = null;
		sortBy = 'name';
		sortDir = 'asc';
		onlyFavorites = false;
		hideAdded = false;
		limit = batch;
		await tick();
		picker.showModal();
		picker.querySelector('input')?.focus();
	}
	function loadMore(node: HTMLElement) {
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) limit += batch;
			},
			{ root: node.parentElement, rootMargin: '400px' },
		);
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}
</script>

{#snippet dialogHeader(id: string, title: string, close: () => void, cls = '')}
	<div class="flex items-center justify-between {cls}">
		<h2 {id} class={cls ? 'text-xl font-semibold' : 'font-semibold'}>{title}</h2>
		<Button variant="ghost" size="icon" aria-label="Chiudi" onclick={close}>
			<X class="size-5" />
		</Button>
	</div>
{/snippet}

<svelte:window
	onstorage={(e) => {
		if (e.key === key || e.key === null) restore();
		else if (e.key.startsWith(colorKey)) restoreColor(e.key.slice(colorKey.length));
		else if (e.key.startsWith(iconKey)) restoreIcon(e.key.slice(iconKey.length));
		else if (e.key.startsWith(nameKey)) restoreName(e.key.slice(nameKey.length));
	}}
/>
<svelte:head><title>Le mie fermate · Tra quanto passa</title></svelte:head>

<header>
	<h1 class="page-title text-[clamp(2.25rem,10.5vw,3.35rem)]!">
		Tra quanto passa<span class="text-amber-400">?</span>
	</h1>
</header>

<main class="mt-4">
	<div class="flex items-center justify-between border-b border-neutral-600">
		<h2 class="text-base font-medium text-neutral-400">Le mie fermate</h2>
		{#if ids.length || editing}
			<Button
				variant="plain"
				class="min-h-11 min-w-20 text-right text-base font-medium hover:underline"
				onclick={() => (editing = !editing)}
			>
				{editing ? 'Fine' : 'Modifica'}
			</Button>
		{/if}
	</div>
	<ul bind:this={listEl} class="overflow-x-clip">
		{#each ids as id, index (id)}
			{@const stop = byId.get(id)}
			{@const train = id.startsWith('train:')}
			{@const defaultName =
				stop?.name ?? (id === 'bus:20125' ? 'Piazza Dante' : 'Fermata ' + id.slice(4))}
			{@const name = names[id] || defaultName}
			{@const mode = train ? 'Treno' : 'Bus'}
			{@const Icon = icons[iconIdFor(id)].component}
			{#snippet transport()}
				<span
					class="flex w-12 shrink-0 flex-col items-center gap-1 text-xs font-semibold tracking-wider uppercase"
					style:color={accent(id)}
				>
					<Icon class="size-6" />
					{mode}
				</span>
			{/snippet}
			<li
				class="relative border-b border-white/15"
				class:z-10={dragging?.id === id}
				class:rounded-lg={dragging?.id === id}
				class:bg-neutral-800={dragging?.id === id}
				class:shadow-lg={dragging?.id === id}
				style:transform={dragging?.id === id ? `translateY(${dragging.offsetY}px)` : undefined}
			>
				<div class:invisible={editing} inert={editing}>
					{#if stop || id === 'bus:20125'}
						<a
							class="group flex items-center gap-3 py-4 no-underline transition-colors duration-150 hover:bg-white/5 focus-visible:outline-offset-[-3px]"
							data-nav-title={stop?.boardName ?? name}
							data-nav-paired={stop?.slug === 'trentofs' || stop?.slug === 'stazione'
								? '1'
								: undefined}
							href={stop?.train
								? resolve('/treni/[station]/[[departures]]', { station: stop.slug })
								: resolve('/[stop]', { stop: stop?.slug ?? 'stazione' })}
						>
							{@render transport()}
							<span class="grow {rowNameClass}">{name}</span>
							<ChevronRight
								class="size-4 shrink-0 text-neutral-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-neutral-300"
							/>
						</a>
					{:else}
						<div class="flex items-center gap-4 p-4">
							{@render transport()}
							<span class="grow {rowNameClass}">{name}</span> Non disponibile
						</div>
					{/if}
				</div>
				{#if editing}
					<div data-jiggle-row={id} class="absolute inset-0 flex items-center">
						<Button
							variant="plain"
							class="relative flex min-h-11 w-12 shrink-0 items-center justify-center rounded-lg hover:bg-white/5"
							aria-label="Icona e colore {name} {mode}"
							aria-haspopup="dialog"
							onclick={() => openModal('style', id, `${name} · ${mode}`, defaultName)}
						>
							<span
								data-jiggle
								class="relative flex items-center justify-center will-change-transform"
							>
								{@render transport()}
								<Pencil
									class="pointer-events-none absolute -top-0.5 right-0.5 size-3 text-neutral-300"
								/>
							</span>
						</Button>
						<Button
							variant="plain"
							class="ml-3 flex min-h-11 min-w-0 grow items-center rounded-lg pr-2 text-left hover:bg-white/5"
							aria-label="Rinomina {name} {mode}"
							aria-haspopup="dialog"
							onclick={() => openModal('rename', id, `${defaultName} · ${mode}`, defaultName)}
						>
							<span data-jiggle class="flex min-w-0 items-center gap-1.5 will-change-transform">
								<span class="line-clamp-2 {rowNameClass}" title={name}>{name}</span>
								<Pencil class="size-3.5 shrink-0 text-neutral-300" />
							</span>
						</Button>
						<div
							class="flex shrink-0 items-center max-xs:[&>button]:w-10 max-[370px]:[&>button]:w-9"
						>
							<Button
								variant="ghost"
								size="icon"
								class="cursor-grab touch-none text-neutral-400 active:cursor-grabbing"
								aria-label="Riordina {name} {mode}"
								aria-roledescription="maniglia di riordino"
								disabled={ids.length < 2}
								onpointerdown={(e) => startDrag(e, id)}
								onkeydown={(e) => {
									if (e.key === 'ArrowUp' && index > 0) {
										e.preventDefault();
										move(index, -1);
									} else if (e.key === 'ArrowDown' && index < ids.length - 1) {
										e.preventDefault();
										move(index, 1);
									}
								}}
							>
								<span data-jiggle class="inline-flex will-change-transform">
									<GripVertical class="size-5" />
								</span>
							</Button>
							<Button
								variant="ghost"
								size="icon"
								class="text-rose-300"
								aria-label="Rimuovi {name} {mode}"
								aria-haspopup="dialog"
								onclick={() => openModal('delete', id, `${name} · ${mode}`, defaultName)}
							>
								<span data-jiggle class="inline-flex will-change-transform">
									<Trash2 class="size-5" />
								</span>
							</Button>
						</div>
					</div>
				{/if}
			</li>
		{:else}
			<li class="py-4 text-neutral-400">Aggiungi una fermata per iniziare.</li>
		{/each}
	</ul>
	<Button
		variant="plain"
		class="flex min-h-14 items-center gap-3 text-lg font-medium hover:underline"
		onclick={openPicker}
	>
		<Plus class="mx-3 size-6 text-amber-400" />Aggiungi fermata
	</Button>
	{#if data.stale}<Notice title="Elenco autobus non aggiornato">Riprova tra poco.</Notice>{/if}
</main>
<nav aria-label="Esplora orari" class="mt-7">
	<h2 class="border-b border-neutral-600 pb-2 text-base font-medium text-neutral-400">
		Tutti gli orari
	</h2>
	<a
		href={resolve('/autobus')}
		class="group flex items-center gap-3 border-b border-white/15 py-4 no-underline transition-colors duration-150 hover:bg-white/5"
	>
		<span class="grid w-12 shrink-0 place-items-center text-teal-300">
			<BusFront class="size-6" />
		</span>
		<span class="min-w-0 grow">
			<span class="block text-xl leading-tight font-medium tracking-tight text-white">Autobus</span>
			<span class="mt-0.5 block text-sm text-neutral-400">Tutte le fermate</span>
		</span>
		<ChevronRight
			class="size-4 shrink-0 text-neutral-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-neutral-300"
		/>
	</a>
	<a
		href={resolve('/treni')}
		class="group flex items-center gap-3 border-b border-white/15 py-4 no-underline transition-colors duration-150 hover:bg-white/5"
	>
		<span class="grid w-12 shrink-0 place-items-center text-amber-400">
			<TrainFront class="size-6" />
		</span>
		<span class="min-w-0 grow">
			<span class="block text-xl leading-tight font-medium tracking-tight text-white">Treni</span>
			<span class="mt-0.5 block text-sm text-neutral-400">Tutte le stazioni</span>
		</span>
		<ChevronRight
			class="size-4 shrink-0 text-neutral-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-neutral-300"
		/>
	</a>
	<a
		href={resolve('/mappa')}
		class="group flex items-center gap-3 border-b border-white/15 py-4 no-underline transition-colors duration-150 hover:bg-white/5"
	>
		<span class="grid w-12 shrink-0 place-items-center text-sky-400">
			<MapPin class="size-6" />
		</span>
		<span class="min-w-0 grow">
			<span class="block text-xl leading-tight font-medium tracking-tight text-white">Mappa</span>
			<span class="mt-0.5 block text-sm text-neutral-400">Fermate e stazioni intorno a te</span>
		</span>
		<ChevronRight
			class="size-4 shrink-0 text-neutral-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-neutral-300"
		/>
	</a>
</nav>
<FooterNavigation className="mt-4 text-base!" isBus={false} />

<dialog
	onclose={() => (modal = null)}
	bind:this={picker}
	aria-labelledby="picker-title"
	style:margin-top={vv ? `${vv.top + 12}px` : undefined}
	style:margin-bottom={vv ? 'auto' : undefined}
	style:max-height={vv ? `${vv.height - 24}px` : undefined}
	class="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-lg border border-neutral-700 bg-neutral-900 text-white backdrop:bg-black/65"
>
	{#if modal === 'picker'}
		<div
			class="flex h-[min(85dvh,40rem)] flex-col p-4"
			style:height={vv ? `${Math.max(200, Math.min(vv.height - 26, 640))}px` : undefined}
		>
			{@render dialogHeader('picker-title', 'Aggiungi fermata', () => picker.close(), 'mb-3')}
			<label class="relative shrink-0">
				<Search class="absolute top-3 left-3 size-5 text-muted-foreground" />
				<input
					type="search"
					class="field rounded-md! pl-10! focus-visible:border-amber-400! focus-visible:ring-0!"
					aria-label="Cerca per nome o codice"
					placeholder="Nome o codice"
					bind:value={query}
					oninput={() => {
						limit = batch;
						if (results) results.scrollTop = 0;
					}}
				/>
			</label>
			<div
				role="group"
				aria-label="Filtra per mezzo di trasporto"
				class="mt-2.5 grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-black/30 p-1 text-sm font-medium ring-1 ring-white/10"
			>
				<button
					type="button"
					aria-pressed={modeFilter === 'bus'}
					class="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-ring {modeFilter ===
					'bus'
						? 'bg-teal-300/15 text-teal-300 ring-1 ring-teal-300/60'
						: 'text-neutral-400 hover:bg-white/5 hover:text-white'}"
					onclick={() => toggleMode('bus')}
				>
					<BusFront class="size-4.5 text-teal-300" />Autobus
				</button>
				<button
					type="button"
					aria-pressed={modeFilter === 'train'}
					class="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-ring {modeFilter ===
					'train'
						? 'bg-amber-400/15 text-amber-400 ring-1 ring-amber-400/60'
						: 'text-neutral-400 hover:bg-white/5 hover:text-white'}"
					onclick={() => toggleMode('train')}
				>
					<TrainFront class="size-4.5 text-amber-400" />Treni
				</button>
			</div>
			<div class="mt-2 flex shrink-0 flex-wrap items-center gap-1.5 text-xs font-medium">
				<div class="relative">
					<select
						aria-label="Ordina per"
						value={sortBy}
						onchange={(e) => selectSort(e.currentTarget.value as 'name' | 'distance' | 'code')}
						class="h-8 cursor-pointer appearance-none rounded-lg border border-white/10 bg-black/30 pr-7 pl-2.5 text-xs font-medium text-neutral-200 outline-none focus-visible:border-amber-400"
					>
						<option value="name">Nome</option>
						<option value="distance">Distanza</option>
						<option value="code">Codice</option>
					</select>
					<ChevronDown class="pointer-events-none absolute top-2 right-2 size-4 text-neutral-400" />
				</div>
				<button
					type="button"
					aria-label="Inverti ordine"
					aria-pressed={sortDir === 'desc'}
					class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2 transition-colors focus-visible:ring-2 focus-visible:ring-ring {sortDir ===
					'desc'
						? 'border-amber-400/50 bg-amber-400/15 text-amber-400'
						: 'border-white/10 bg-black/30 text-neutral-300 hover:bg-white/5 hover:text-white'}"
					onclick={() => {
						sortDir = sortDir === 'asc' ? 'desc' : 'asc';
						resetScroll();
					}}
				>
					{#if sortDir === 'asc'}
						<ArrowDown class="size-3.5" />
					{:else}
						<ArrowUp class="size-3.5" />
					{/if}
					{sortBy === 'name'
						? sortDir === 'asc'
							? 'A–Z'
							: 'Z–A'
						: sortBy === 'distance'
							? sortDir === 'asc'
								? 'Vicine'
								: 'Lontane'
							: sortDir === 'asc'
								? '0–9'
								: '9–0'}
				</button>
				<div class="ml-auto flex items-center gap-1.5">
					<button
						type="button"
						aria-pressed={onlyFavorites}
						class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2 transition-colors focus-visible:ring-2 focus-visible:ring-ring {onlyFavorites
							? 'border-amber-400/50 bg-amber-400/15 text-amber-400'
							: 'border-white/10 bg-black/30 text-neutral-300 hover:bg-white/5 hover:text-white'}"
						onclick={() => {
							onlyFavorites = !onlyFavorites;
							resetScroll();
						}}
					>
						<Star class="size-3.5" />Preferiti
					</button>
					<button
						type="button"
						aria-pressed={hideAdded}
						class="inline-flex h-8 cursor-pointer items-center rounded-lg border px-2 transition-colors focus-visible:ring-2 focus-visible:ring-ring {hideAdded
							? 'border-teal-300/50 bg-teal-300/15 text-teal-300'
							: 'border-white/10 bg-black/30 text-neutral-300 hover:bg-white/5 hover:text-white'}"
						onclick={() => {
							hideAdded = !hideAdded;
							resetScroll();
						}}
					>
						Nuove
					</button>
				</div>
			</div>
			<div
				bind:this={results}
				class="mt-3 min-h-0 flex-1 [scrollbar-gutter:stable] overflow-y-auto overscroll-contain"
			>
				{#each matches.slice(0, limit) as stop (stop.id)}
					{@const added = ids.includes(stop.id)}
					<Button
						variant="plain"
						class="flex w-full items-center gap-3 border-b border-white/10 py-3 text-left hover:bg-white/5"
						disabled={added}
						onclick={() => {
							restoreColor(stop.id);
							restoreIcon(stop.id);
							restoreName(stop.id);
							save([...ids, stop.id]);
							picker.close();
						}}
					>
						{#if stop.train}<TrainFront class="size-5 shrink-0 text-amber-400" />{:else}<BusFront
								class="size-5 shrink-0 text-teal-300"
							/>{/if}
						<span class="grow">
							{stop.name}<span class="block text-sm text-muted-foreground">
								{stop.train ? 'Treno' : 'Bus'}{stop.detail === stop.name ? '' : ' · ' + stop.detail}
							</span>
						</span>
						{#if added}<Check class="size-5 shrink-0" /><span class="sr-only">Già aggiunta</span>
						{:else}<Plus class="size-5 shrink-0" />{/if}
					</Button>
				{:else}
					<p role="status">Nessuna fermata trovata.</p>
				{/each}
				{#if matches.length > limit}
					<button use:loadMore class="min-h-11 w-full text-sm" onclick={() => (limit += batch)}>
						Mostra altre fermate
					</button>
				{/if}
			</div>
		</div>
	{/if}
</dialog>

<dialog
	onclose={() => (modal = null)}
	bind:this={styleDialog}
	aria-labelledby="style-title"
	class="dialog-pop m-auto w-80 max-w-[95vw] rounded-xl border border-white/10 bg-neutral-900 p-4 text-white backdrop:bg-black/65"
>
	{#if modal === 'style'}
		{@render dialogHeader('style-title', 'Icona e colore', () => styleDialog.close())}
		<div class="text-sm text-neutral-300">{selected.label}</div>
		<div class="mt-3 text-xs font-medium text-neutral-400">Icona</div>
		<div class="mt-1.5 grid grid-cols-4 gap-1.5">
			{#each iconIds as iconId (iconId)}
				{@const entry = icons[iconId]}
				{@const active = iconIdFor(selected.id) === iconId}
				<Button
					variant="plain"
					class="grid h-11 place-items-center rounded-xl hover:bg-white/10 {active
						? 'bg-white/10 ring-2 ring-white/75'
						: ''}"
					aria-label={entry.label}
					title={entry.label}
					aria-pressed={active}
					onclick={() => setIcon(iconId)}
				>
					<entry.component class="size-5" style="color: {accent(selected.id)}" />
				</Button>
			{/each}
		</div>
		<div class="mt-3 text-xs font-medium text-neutral-400">Colore</div>
		<div class="my-2 grid grid-cols-4 gap-y-1">
			{#each Object.entries(palette) as [name, color] (name)}
				<Button
					variant="plain"
					class="grid h-11 place-items-center"
					aria-label={name}
					title={name}
					aria-pressed={accent(selected.id) === color}
					onclick={() => setColor(name)}
				>
					<span
						class="grid size-8 place-items-center rounded-full text-black transition-transform duration-150 hover:scale-110 active:scale-95"
						style:background-color={color}
					>
						{#if accent(selected.id) === color}<Check class="size-5" />{/if}
					</span>
				</Button>
			{/each}
		</div>
		<label
			class="mb-2 flex min-h-11 cursor-pointer items-center justify-between rounded-xl bg-secondary px-3 text-sm font-medium hover:bg-accent"
		>
			<span>Colore personalizzato</span>
			<input
				type="color"
				aria-label="Colore personalizzato"
				class="size-7 cursor-pointer rounded border-0 bg-transparent p-0"
				value={hexAccent(selected.id)}
				oninput={(e) => setColor(e.currentTarget.value)}
			/>
		</label>
		<div class="flex gap-2">
			<Button class="flex-1" variant="secondary" onclick={resetStyle}>Ripristina</Button>
			<Button class="flex-1" onclick={() => styleDialog.close()}>Fatto</Button>
		</div>
	{/if}
</dialog>

<dialog
	onclose={() => (modal = null)}
	bind:this={renameDialog}
	aria-labelledby="rename-title"
	class="dialog-pop m-auto w-80 max-w-[95vw] rounded-xl border border-white/10 bg-neutral-900 p-4 text-white backdrop:bg-black/65"
>
	{#if modal === 'rename'}
		{@render dialogHeader('rename-title', 'Rinomina fermata', () => renameDialog.close())}
		<div class="text-sm text-neutral-300">{selected.label}</div>
		<form
			class="mt-3 space-y-2"
			onsubmit={(e) => {
				e.preventDefault();
				setName(draftName);
			}}
		>
			<input
				type="text"
				class="field"
				aria-label="Nuovo nome"
				maxlength="60"
				placeholder={selected.defaultName}
				bind:value={draftName}
			/>
			<Button type="submit" class="w-full">Salva</Button>
			<Button class="w-full" variant="secondary" onclick={() => setName('')}>
				Ripristina nome
			</Button>
		</form>
	{/if}
</dialog>

<dialog
	onclose={() => (modal = null)}
	bind:this={deleteDialog}
	aria-labelledby="delete-title"
	class="dialog-pop m-auto w-80 max-w-[95vw] rounded-xl border border-white/10 bg-neutral-900 p-4 text-white backdrop:bg-black/65"
>
	{#if modal === 'delete'}
		{@render dialogHeader('delete-title', 'Rimuovi fermata', () => deleteDialog.close())}
		<p class="mt-2 text-sm text-neutral-300">
			Vuoi rimuovere <strong class="text-white">{selected.label}</strong> dalle tue fermate?
		</p>
		<div class="mt-4 flex gap-2">
			<Button class="flex-1" variant="secondary" onclick={() => deleteDialog.close()}>
				Annulla
			</Button>
			<Button
				class="flex-1 bg-rose-500! text-white! hover:bg-rose-400!"
				onclick={() => {
					save(ids.filter((x) => x !== selected.id));
					deleteDialog.close();
				}}
			>
				Rimuovi
			</Button>
		</div>
	{/if}
</dialog>
