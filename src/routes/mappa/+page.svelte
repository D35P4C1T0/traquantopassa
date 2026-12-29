<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { ArrowLeft, BusFront, ChevronRight, Locate, TrainFront, X } from '@lucide/svelte';
	import type { GeoJSONSource, GeolocateControl, Map as MapLibreMap, Marker } from 'maplibre-gl';
	import Button from '#lib/components/Button.svelte';
	import { timeAgo } from '#lib/clock.svelte.js';
	import { fetchBoard } from '#lib/refresh.js';
	import { isGeolocationGranted } from '#lib/location-helpers.js';
	import type { LiveBus, RouteLive } from '#lib/server/bus.js';
	import type { StationDetails, StopGroupDetails, Train, Trip } from '#lib/types.js';

	type MapStop = (typeof data.stops)[number];
	type PreviewBoard = { kind: 'train'; items: Train[] } | { kind: 'bus'; items: Trip[] };

	let { data } = $props();
	let container: HTMLDivElement;
	let modeFilter = $state<'bus' | 'train' | null>(null);
	let selectedLineId = $state<number | null>(null);
	let selectedId = $state<string | null>(null);
	let selectedBus = $state<LiveBus | null>(null);
	let selectedTripId = $state<string | null>(null);
	let routeLive = $state<RouteLive | null>(null);
	let loadingRoute = $state(false);
	let preview = $state<PreviewBoard | null>(null);
	let loadingPreview = $state(false);
	let locationError = $state('');

	let maplibregl: typeof import('maplibre-gl') | null = null;
	let map: MapLibreMap | null = null;
	let geolocate: GeolocateControl | null = null;
	type BusMarkerItem = {
		marker: Marker;
		el: HTMLButtonElement;
		arrow: HTMLSpanElement;
		badge: HTMLSpanElement;
		dot: HTMLSpanElement;
		id: string;
		bus: LiveBus;
		lastDeg: number;
	};
	let busMarkers: Record<string, BusMarkerItem> = {};
	let ready = false;

	const stopById = $derived(new Map(data.stops.map((s) => [s.id, s])));
	const lineById = $derived(new Map(data.lines.map((l) => [l.id, l])));
	const activeLine = $derived(
		selectedLineId === null ? null : (lineById.get(selectedLineId) ?? null),
	);
	const visibleStops = $derived(
		data.stops.filter((s) => {
			if (activeLine) return !s.train && s.routes.includes(activeLine.id);
			if (modeFilter === 'train') return s.train;
			if (modeFilter === 'bus') return !s.train;
			return true;
		}),
	);
	const selected = $derived(selectedId ? (stopById.get(selectedId) ?? null) : null);
	const selectedLines = $derived(
		selected ? selected.routes.map((id) => lineById.get(id)).filter((l) => l !== undefined) : [],
	);

	const geojson = $derived({
		type: 'FeatureCollection' as const,
		features: visibleStops.map((s) => ({
			type: 'Feature' as const,
			geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] },
			properties: {
				id: s.id,
				name: s.name,
				train: s.train,
				color: activeLine ? activeLine.color : s.train ? '#ffb900' : '#46ecd5',
				stroke: activeLine ? '#f8fafc' : '#182030',
			},
		})),
	});

	const traceGeojson = $derived({
		type: 'FeatureCollection' as const,
		features:
			activeLine && routeLive?.routeId === activeLine.id
				? routeLive.paths.map((coordinates) => ({
						type: 'Feature' as const,
						geometry: { type: 'LineString' as const, coordinates },
						properties: { color: activeLine.color },
					}))
				: [],
	});

	function toggleMode(mode: 'bus' | 'train') {
		modeFilter = modeFilter === mode ? null : mode;
		if (modeFilter === 'train') {
			selectedLineId = null;
			selectedBus = null;
		}
	}

	function toggleLine(id: number) {
		selectedBus = null;
		if (selectedLineId === id) {
			selectedLineId = null;
		} else {
			selectedLineId = id;
			if (modeFilter === 'train') modeFilter = 'bus';
		}
	}

	function syncSource() {
		const source = map && ready ? (map.getSource('stops') as GeoJSONSource | undefined) : undefined;
		source?.setData(geojson);
		if (selectedId && !visibleStops.some((s) => s.id === selectedId)) selectedId = null;
	}

	function syncTrace() {
		const source =
			map && ready ? (map.getSource('route-trace') as GeoJSONSource | undefined) : undefined;
		source?.setData(traceGeojson);
	}

	function syncBusArrows() {
		const mapBearing = map?.getBearing() ?? 0;
		for (const id in busMarkers) {
			const item = busMarkers[id];
			const deg = Math.round(item.bus.bearing - mapBearing);
			if (deg !== item.lastDeg) {
				item.lastDeg = deg;
				item.arrow.style.transform = `rotate(${deg}deg)`;
			}
		}
	}

	function syncSelectedBusMarker() {
		const activeId = selectedBus?.id ?? null;
		for (const id in busMarkers) {
			busMarkers[id].el.dataset.selected = id === activeId ? '1' : '';
		}
	}

	function clearBusMarkers() {
		for (const id in busMarkers) busMarkers[id].marker.remove();
		busMarkers = {};
	}

	function syncBusMarkers() {
		if (!maplibregl || !map || !ready || !activeLine || routeLive?.routeId !== activeLine.id) {
			clearBusMarkers();
			return;
		}
		const mapBearing = map.getBearing();
		const activeIds: Record<string, true> = {};
		for (const bus of routeLive.vehicles) {
			activeIds[bus.id] = true;
			const deg = Math.round(bus.bearing - mapBearing);
			const existing = busMarkers[bus.id];
			if (existing) {
				existing.bus = bus;
				existing.marker.setLngLat([bus.lng, bus.lat]);
				existing.el.dataset.selected = selectedBus?.id === bus.id ? '1' : '';
				existing.el.style.setProperty('--bus-color', activeLine.color);
				existing.badge.textContent = activeLine.name;
				existing.dot.className = `tqp-bus-dot ${bus.stale ? 'bg-amber-400' : 'bg-sky-400'}`;
				if (deg !== existing.lastDeg) {
					existing.lastDeg = deg;
					existing.arrow.style.transform = `rotate(${deg}deg)`;
				}
				continue;
			}
			const el = document.createElement('button');
			el.type = 'button';
			el.className = 'tqp-bus-marker';
			el.dataset.selected = selectedBus?.id === bus.id ? '1' : '';
			el.setAttribute(
				'aria-label',
				`Bus ${bus.vehicleId ?? activeLine.name} verso ${bus.headsign}`,
			);
			el.style.setProperty('--bus-color', activeLine.color);

			const arrow = document.createElement('span');
			arrow.className = 'tqp-bus-arrow';
			arrow.style.transform = `rotate(${deg}deg)`;

			const badge = document.createElement('span');
			badge.className = 'tqp-bus-pill';
			badge.textContent = activeLine.name;

			const dot = document.createElement('span');
			dot.className = `tqp-bus-dot ${bus.stale ? 'bg-amber-400' : 'bg-sky-400'}`;

			el.append(arrow, badge, dot);
			const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
				.setLngLat([bus.lng, bus.lat])
				.addTo(map);
			const item: BusMarkerItem = { marker, el, arrow, badge, dot, id: bus.id, bus, lastDeg: deg };
			el.addEventListener('click', (e) => {
				e.stopPropagation();
				selectedId = null;
				selectedBus = item.bus;
				map?.easeTo({ center: [item.bus.lng, item.bus.lat], offset: [0, -70], duration: 260 });
			});
			busMarkers[bus.id] = item;
		}
		for (const id in busMarkers) {
			if (!activeIds[id]) {
				busMarkers[id].marker.remove();
				delete busMarkers[id];
			}
		}
	}

	function syncSelected() {
		if (!map || !ready) return;
		map.setFilter('stops-selected', ['==', ['get', 'id'], selectedId ?? '']);
	}

	$effect(() => {
		void geojson;
		syncSource();
	});

	$effect(() => {
		void traceGeojson;
		syncTrace();
	});

	$effect(() => {
		void [activeLine, routeLive];
		syncBusMarkers();
	});

	$effect(() => {
		void selectedId;
		syncSelected();
	});

	$effect(() => {
		void selectedBus;
		syncSelectedBusMarker();
	});

	const fmtMin = (m: number) =>
		m < 60 ? `${m}′` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;

	const progressBar = $derived.by(() => {
		const fmtDelay = (d: number) => (d === 0 ? 'In orario' : d > 0 ? `+${d}′` : `${d}′`);
		const bus =
			selectedBus ??
			(activeLine && !selected && routeLive?.routeId === activeLine.id
				? (routeLive.vehicles[0] ?? null)
				: null);
		if (bus && activeLine) {
			const remaining = Math.max(0, bus.totalStops - bus.stopSequence);
			const pct = Math.max(
				5,
				Math.min(100, Math.round((bus.stopSequence / Math.max(1, bus.totalStops)) * 100)),
			);
			return {
				tripId: null as string | null,
				color: activeLine.color,
				routeName: activeLine.name,
				live: true,
				late: bus.delay,
				delayLabel: fmtDelay(bus.delay),
				pct,
				stopsLabel:
					remaining === 0
						? 'Al capolinea'
						: remaining === 1
							? '1 fermata al capolinea'
							: `${remaining} fermate al capolinea`,
			};
		}
		if (preview?.kind === 'bus' && preview.items.length) {
			const trip =
				(selectedTripId ? preview.items.find((t) => t.id === selectedTripId) : undefined) ??
				(activeLine ? preview.items.find((t) => t.routeName === activeLine.name) : undefined) ??
				preview.items.find((t) => t.delay !== null) ??
				preview.items[0];
			const live = trip.delay !== null;
			const seq = trip.currentStopSequenceNumber;
			const target = Math.max(1, trip.userStopSequenceNumber);
			const away = Math.max(0, target - Math.max(0, seq));
			const pct =
				!live || seq <= 0 ? 0 : Math.max(6, Math.min(100, Math.round((seq / target) * 100)));
			const stopsLabel = !live
				? `Da partire · ${Math.max(0, target - 1)} fermate`
				: seq === -1
					? 'Corsa precedente'
					: seq === 0
						? `Da partire · ${Math.max(0, target - 1)} fermate`
						: target - seq < 0
							? 'Oltre la fermata'
							: away === 0
								? 'In fermata'
								: away === 1
									? 'A 1 fermata'
									: `A ${away} fermate`;
			return {
				tripId: trip.id,
				color: trip.routeColor,
				routeName: trip.routeName,
				live,
				late: trip.delay ?? 0,
				delayLabel: live ? fmtDelay(trip.delay!) : trip.expectedTime || 'Previsto',
				pct,
				stopsLabel,
			};
		}
		return null;
	});

	$effect(() => {
		const stop = selected;
		selectedTripId = null;
		if (!stop) {
			preview = null;
			loadingPreview = false;
			return;
		}
		let cancelled = false;
		preview = null;
		loadingPreview = true;
		const url = stop.train
			? resolve('/api/stations/[station]', { station: stop.slug })
			: resolve('/api/stops/[stop]', { stop: stop.slug });
		void fetchBoard<StationDetails | StopGroupDetails>(url)
			.then((details) => {
				if (cancelled) return;
				if ('trains' in details) {
					preview = { kind: 'train', items: details.trains.slice(0, 5) };
				} else {
					const all = details.directions
						.flatMap((d) => d.trips)
						.sort((a, b) => a.minutes - b.minutes)
						.slice(0, 5);
					preview = { kind: 'bus', items: all };
				}
			})
			.catch(() => {
				if (!cancelled)
					preview = stop.train ? { kind: 'train', items: [] } : { kind: 'bus', items: [] };
			})
			.finally(() => {
				if (!cancelled) loadingPreview = false;
			});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		const line = activeLine;
		if (!line) {
			routeLive = null;
			loadingRoute = false;
			selectedBus = null;
			return;
		}
		let cancelled = false;
		const load = async () => {
			try {
				const res = await fetch(resolve('/api/routes/[route]', { route: String(line.id) }));
				if (!res.ok || cancelled) return;
				const next = (await res.json()) as RouteLive;
				if (cancelled) return;
				routeLive = next;
				if (selectedBus) {
					selectedBus = next.vehicles.find((v) => v.id === selectedBus?.id) ?? null;
				}
			} catch {
				// Keep previous snapshot on transient fetch errors.
			} finally {
				if (!cancelled) loadingRoute = false;
			}
		};
		loadingRoute = true;
		void load();
		const interval = setInterval(() => {
			if (document.visibilityState === 'visible') void load();
		}, 20_000);
		const onVisible = () => {
			if (document.visibilityState === 'visible') void load();
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			cancelled = true;
			clearInterval(interval);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});

	onMount(() => {
		let cancelled = false;
		void (async () => {
			const lib = await import('maplibre-gl');
			if (cancelled) return;
			lib.setWorkerUrl(maplibreWorkerUrl);
			maplibregl = lib;
			const instance = new lib.Map({
				container,
				style: 'https://tiles.openfreemap.org/styles/fiord',
				center: [11.119511, 46.071756],
				zoom: 14.5,
				attributionControl: { compact: true },
			});
			map = instance;

			const geo = new lib.GeolocateControl({
				positionOptions: { enableHighAccuracy: true },
				trackUserLocation: true,
				showAccuracyCircle: true,
			});
			geo.on('error', (e) => {
				locationError =
					e.code === 1
						? 'Consenti l’accesso alla posizione nelle impostazioni del browser.'
						: 'Posizione non disponibile.';
			});
			geo.on('geolocate', () => (locationError = ''));
			instance.addControl(geo, 'bottom-left');
			geolocate = geo;

			instance.on('load', async () => {
				if (cancelled) return;
				instance.addSource('route-trace', { type: 'geojson', data: traceGeojson });
				instance.addLayer({
					id: 'route-trace-casing',
					type: 'line',
					source: 'route-trace',
					layout: { 'line-cap': 'round', 'line-join': 'round' },
					paint: { 'line-color': '#182030', 'line-width': 7, 'line-opacity': 0.7 },
				});
				instance.addLayer({
					id: 'route-trace',
					type: 'line',
					source: 'route-trace',
					layout: { 'line-cap': 'round', 'line-join': 'round' },
					paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.9 },
				});

				instance.addSource('stops', { type: 'geojson', data: geojson });
				instance.addLayer({
					id: 'stops-selected',
					type: 'circle',
					source: 'stops',
					filter: ['==', ['get', 'id'], ''],
					paint: {
						'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 13, 16, 18],
						'circle-color': ['get', 'color'],
						'circle-opacity': 0.35,
						'circle-stroke-color': '#ffffff',
						'circle-stroke-width': 2.5,
					},
				});
				instance.addLayer({
					id: 'stops-dots',
					type: 'circle',
					source: 'stops',
					paint: {
						'circle-radius': [
							'interpolate',
							['linear'],
							['zoom'],
							12,
							['case', ['get', 'train'], 7.5, 6],
							16,
							['case', ['get', 'train'], 11, 9],
						],
						'circle-color': ['get', 'color'],
						'circle-stroke-color': ['get', 'stroke'],
						'circle-stroke-width': 2,
					},
				});
				instance.addLayer({
					id: 'stops-labels',
					type: 'symbol',
					source: 'stops',
					minzoom: 13.5,
					layout: {
						'text-field': ['get', 'name'],
						'text-font': ['Noto Sans Regular'],
						'text-size': ['case', ['get', 'train'], 13, 12],
						'text-offset': [0, 1.25],
						'text-anchor': 'top',
						'text-optional': true,
						'symbol-sort-key': ['case', ['get', 'train'], 0, 1],
					},
					paint: {
						'text-color': ['case', ['get', 'train'], '#fde68a', '#f8fafc'],
						'text-halo-color': '#1e2738',
						'text-halo-width': 1.8,
					},
				});

				for (const layer of ['stops-dots', 'stops-labels']) {
					instance.on('mouseenter', layer, () => {
						instance.getCanvas().style.cursor = 'pointer';
					});
					instance.on('mouseleave', layer, () => {
						instance.getCanvas().style.cursor = '';
					});
				}

				instance.on('click', (e) => {
					const pad = 20;
					const hits = instance.queryRenderedFeatures(
						[
							[e.point.x - pad, e.point.y - pad],
							[e.point.x + pad, e.point.y + pad],
						],
						{ layers: ['stops-dots', 'stops-labels'] },
					);
					if (!hits.length) {
						selectedId = null;
						selectedBus = null;
						return;
					}
					let best = hits[0];
					let bestDist = Infinity;
					for (const hit of hits) {
						if (hit.geometry.type !== 'Point') continue;
						const p = instance.project(hit.geometry.coordinates as [number, number]);
						const d = (p.x - e.point.x) ** 2 + (p.y - e.point.y) ** 2;
						if (d < bestDist) {
							bestDist = d;
							best = hit;
						}
					}
					if (best.geometry.type !== 'Point') return;
					const [lng, lat] = best.geometry.coordinates;
					const id = String(best.properties?.id ?? '');
					const stop: MapStop | undefined = stopById.get(id);
					if (!stop) return;
					selectedBus = null;
					selectedId = stop.id;
					instance.easeTo({ center: [lng, lat], offset: [0, -70], duration: 260 });
				});

				instance.on('rotate', syncBusArrows);
				ready = true;
				syncSource();
				syncTrace();
				syncBusMarkers();
				syncSelected();
				if (await isGeolocationGranted()) geo.trigger();
			});
		})();

		return () => {
			cancelled = true;
			ready = false;
			clearBusMarkers();
			geolocate = null;
			map?.remove();
			map = null;
		};
	});
</script>

<svelte:head>
	<title>Mappa · Tra quanto passa</title>
</svelte:head>

<div class="fixed inset-0 z-20 bg-[#38435C]">
	<div bind:this={container} aria-label="Mappa delle fermate" class="size-full"></div>

	<div
		class="pointer-events-none absolute inset-x-0 top-0 z-10 mx-auto flex max-w-[600px] flex-col gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
	>
		<div class="flex items-center gap-2">
			<a
				href={resolve('/')}
				aria-label="Torna a Le mie fermate"
				class="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full bg-neutral-950/85 text-white no-underline shadow-lg ring-1 ring-white/15 backdrop-blur-md hover:bg-neutral-900"
			>
				<ArrowLeft class="size-5 text-amber-400" />
			</a>
			<div
				role="group"
				aria-label="Filtra per mezzo di trasporto"
				class="pointer-events-auto grid flex-1 grid-cols-2 gap-1 rounded-full bg-neutral-950/85 p-1 text-sm font-medium shadow-lg ring-1 ring-white/15 backdrop-blur-md"
			>
				<button
					type="button"
					aria-pressed={modeFilter === 'bus' || activeLine !== null}
					class="flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-full transition-colors {modeFilter ===
						'bus' || activeLine !== null
						? 'bg-teal-300/20 text-teal-300 ring-1 ring-teal-300/60'
						: 'text-neutral-300 hover:bg-white/5 hover:text-white'}"
					onclick={() => {
						if (activeLine) {
							selectedLineId = null;
							modeFilter = null;
						} else {
							toggleMode('bus');
						}
					}}
				>
					<BusFront class="size-4 text-teal-300" />Autobus
				</button>
				<button
					type="button"
					aria-pressed={modeFilter === 'train'}
					class="flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-full transition-colors {modeFilter ===
					'train'
						? 'bg-amber-400/20 text-amber-400 ring-1 ring-amber-400/60'
						: 'text-neutral-300 hover:bg-white/5 hover:text-white'}"
					onclick={() => toggleMode('train')}
				>
					<TrainFront class="size-4 text-amber-400" />Treni
				</button>
			</div>
		</div>

		{#if modeFilter !== 'train' && data.lines.length}
			<div
				role="group"
				aria-label="Filtra per linea autobus"
				class="bar-in line-strip pointer-events-auto flex items-center gap-1.5 overflow-x-auto rounded-2xl bg-neutral-950/80 p-1.5 shadow-lg ring-1 ring-white/15 backdrop-blur-md"
			>
				{#each data.lines as line (line.id)}
					{@const active = selectedLineId === line.id}
					<button
						type="button"
						aria-pressed={active}
						title="{line.name} - {line.longName}"
						style:background-color={line.color}
						class="grid h-8 min-w-8 shrink-0 cursor-pointer place-items-center rounded-lg px-2 text-sm font-bold text-white transition-all duration-150 active:scale-95 {active
							? 'scale-105 ring-2 ring-white'
							: activeLine
								? 'opacity-45 hover:opacity-85'
								: 'opacity-90 hover:opacity-100'}"
						onclick={() => toggleLine(line.id)}
					>
						{line.name}
					</button>
				{/each}
			</div>
		{/if}

		{#if progressBar}
			<div
				class="bar-in pointer-events-auto relative overflow-hidden rounded-xl bg-neutral-950/85 px-3 py-1.5 text-xs text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md"
			>
				<div class="flex items-center gap-2">
					<span
						class="grid size-4.5 shrink-0 place-items-center rounded text-[10px] font-bold text-white"
						style:background-color={progressBar.color}
					>
						{progressBar.routeName}
					</span>
					<span class="min-w-0 grow truncate font-medium text-neutral-100">
						{progressBar.stopsLabel}
					</span>
					<span
						class="shrink-0 font-semibold tabular-nums {progressBar.late > 0
							? 'text-rose-400'
							: progressBar.late < 0
								? 'text-sky-400'
								: progressBar.live
									? 'text-emerald-400'
									: 'text-neutral-400'}"
					>
						{progressBar.delayLabel}
					</span>
				</div>
				<div class="absolute inset-x-0 bottom-0 h-[3px] bg-white/10">
					<div
						class="h-full transition-[width] duration-500"
						style:width="{progressBar.pct}%"
						style:background-color={progressBar.color}
					></div>
				</div>
			</div>
		{:else if activeLine}
			<div
				role="status"
				class="bar-in pointer-events-auto flex w-fit items-center gap-2 rounded-full bg-neutral-950/85 px-3 py-1.5 text-xs font-medium text-neutral-200 shadow-lg ring-1 ring-white/15 backdrop-blur-md"
			>
				{#if loadingRoute && routeLive?.routeId !== activeLine.id}
					Caricamento linea {activeLine.name}…
				{:else if routeLive && routeLive.vehicles.length > 0}
					<span class="live-signal size-2 rounded-full bg-sky-400"></span>
					{routeLive.vehicles.length === 1
						? '1 bus in corsa'
						: `${routeLive.vehicles.length} bus in corsa`}
				{:else}
					Nessun bus in corsa{routeLive?.nextDeparture
						? ` · Prossima alle ${routeLive.nextDeparture}`
						: ''}
				{/if}
			</div>
		{/if}

		{#if locationError || data.stale}
			<div
				role="status"
				class="pointer-events-auto rounded-xl bg-neutral-950/90 px-3 py-2 text-xs text-amber-200 shadow-lg ring-1 ring-amber-400/30 backdrop-blur-md"
			>
				{locationError || 'Elenco autobus non aggiornato.'}
			</div>
		{/if}
	</div>

	<div
		class="pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 mx-auto flex max-w-md flex-col items-end gap-3"
	>
		<button
			type="button"
			aria-label="Centra sulla mia posizione"
			class="pointer-events-auto grid size-12 cursor-pointer place-items-center rounded-full bg-neutral-950/90 text-sky-400 shadow-xl ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-neutral-900 {selected ||
			selectedBus
				? ''
				: 'mb-6'}"
			onclick={() => geolocate?.trigger()}
		>
			<Locate class="size-5" />
		</button>

		{#if selectedBus && activeLine}
			<div
				class="sheet-in pointer-events-auto w-full rounded-2xl border border-white/15 bg-neutral-950/92 p-4 text-white shadow-2xl backdrop-blur-md"
			>
				<div class="flex items-start justify-between gap-3">
					<div class="flex min-w-0 items-center gap-3">
						<span
							class="grid size-10 shrink-0 place-items-center rounded-lg text-lg font-bold text-white"
							style:background-color={activeLine.color}
						>
							{activeLine.name}
						</span>
						<div class="min-w-0">
							<div class="flex items-center gap-1.5 text-xs font-medium text-neutral-300">
								<span
									class="size-2 rounded-full {selectedBus.stale
										? 'bg-amber-400'
										: 'live-signal bg-sky-400'}"
								></span>
								{selectedBus.vehicleId ? `Bus ${selectedBus.vehicleId}` : 'In tempo reale'} ·
								{selectedBus.delay === 0
									? 'In orario'
									: selectedBus.delay > 0
										? `+${selectedBus.delay} min`
										: `${selectedBus.delay} min`}
							</div>
							<div class="mt-0.5 text-lg leading-tight font-semibold tracking-tight wrap-anywhere">
								→ {selectedBus.headsign}
							</div>
						</div>
					</div>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Chiudi dettagli autobus"
						onclick={() => (selectedBus = null)}
					>
						<X class="size-5" />
					</Button>
				</div>
				<div class="mt-2.5 text-sm text-neutral-300">
					Tra <strong class="font-medium text-white">{selectedBus.fromStop}</strong> e
					<strong class="font-medium text-white">{selectedBus.toStop}</strong>
				</div>
				<div class="mt-1 text-xs text-neutral-400">
					Posizione stimata · {timeAgo(selectedBus.lastUpdatedAt, Date.now(), 'appena ricevuta')}
				</div>
			</div>
		{:else if selected}
			<div
				class="sheet-in pointer-events-auto max-h-[calc(100dvh-14.5rem)] w-full overflow-y-auto rounded-2xl border border-white/15 bg-neutral-950/92 p-4 text-white shadow-2xl backdrop-blur-md"
			>
				<div class="flex items-start justify-between gap-3">
					<div class="min-w-0">
						<div
							class="flex items-center gap-1.5 text-xs font-medium {selected.train
								? 'text-amber-400'
								: 'text-teal-300'}"
						>
							{#if selected.train}
								<TrainFront class="size-3.5 shrink-0" />
								Stazione ferroviaria
							{:else}
								<BusFront class="size-3.5 shrink-0" />
								Bus · {selected.id.slice(4)}
							{/if}
						</div>
						<div class="mt-0.5 text-xl leading-tight font-semibold tracking-tight wrap-anywhere">
							{selected.name}
						</div>
					</div>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Chiudi dettagli fermata"
						onclick={() => (selectedId = null)}
					>
						<X class="size-5" />
					</Button>
				</div>
				{#if selectedLines.length}
					<div class="mt-2 flex flex-wrap gap-1.5">
						{#each selectedLines as line (line.id)}
							<button
								type="button"
								aria-pressed={selectedLineId === line.id}
								title="Filtra linea {line.name}"
								style:background-color={line.color}
								class="grid h-6 min-w-6 cursor-pointer place-items-center rounded-md px-1.5 text-xs font-bold text-white {selectedLineId ===
								line.id
									? 'ring-2 ring-white'
									: ''}"
								onclick={() => toggleLine(line.id)}
							>
								{line.name}
							</button>
						{/each}
					</div>
				{/if}

				<div class="mt-2.5 divide-y divide-white/10 border-t border-white/10">
					{#if loadingPreview}
						{#each [0, 1, 2, 3] as i (i)}
							<div class="flex h-10 items-center gap-2.5">
								<span class="h-5 w-10 shrink-0 rounded bg-white/10 motion-safe:animate-pulse"
								></span>
								<span class="h-4 w-36 rounded bg-white/10 motion-safe:animate-pulse"></span>
								<span class="ml-auto h-4 w-10 rounded bg-white/10 motion-safe:animate-pulse"></span>
							</div>
						{/each}
					{:else if preview?.kind === 'train'}
						{#each preview.items as train, i (train.id)}
							<div
								class="flex h-10 items-center gap-2.5 text-sm {i === 4
									? 'fade-fifth pointer-events-none select-none'
									: ''}"
							>
								<span class="w-12 shrink-0 font-semibold text-amber-400 tabular-nums">
									{train.time}
								</span>
								<span class="min-w-0 grow truncate font-medium text-white">
									{train.destination}
								</span>
								{#if train.isDelayed}
									<span class="shrink-0 text-xs font-semibold text-red-400 tabular-nums">
										{train.delay}
									</span>
								{/if}
								{#if train.platform}
									<span class="shrink-0 text-xs text-neutral-300 tabular-nums">
										Bin. <strong class="font-semibold text-white">{train.platform}</strong>
									</span>
								{/if}
							</div>
						{:else}
							<div class="py-2.5 text-xs text-neutral-400">Nessun treno previsto</div>
						{/each}
					{:else if preview?.kind === 'bus'}
						{#each preview.items as trip, i (trip.id)}
							{@const live = trip.delay != null ? (trip.isOutdated ? 'stale' : 'live') : null}
							{@const tracked = i < 4 && progressBar?.tripId === trip.id}
							<button
								type="button"
								disabled={i === 4}
								class="flex h-10 w-full cursor-pointer items-center gap-2.5 text-left text-sm transition-colors {i ===
								4
									? 'fade-fifth pointer-events-none select-none'
									: tracked
										? '-mx-1.5 rounded-md bg-white/8 px-1.5'
										: 'hover:bg-white/5'}"
								onclick={() => (selectedTripId = trip.id)}
							>
								<span
									class="grid size-6 shrink-0 place-items-center rounded text-xs font-bold text-white"
									style:background-color={trip.routeColor}
								>
									{trip.routeName}
								</span>
								<span
									class="min-w-0 grow truncate font-medium {trip.isEndOfRouteForUser
										? 'text-neutral-500'
										: 'text-white'}"
								>
									{trip.destination}
								</span>
								<span class="shrink-0 text-right tabular-nums">
									<span class="font-semibold text-white">{fmtMin(trip.minutes)}</span>
									{#if trip.expectedTime}
										<span class="ml-1 text-xs text-neutral-300">{trip.expectedTime}</span>
									{/if}
								</span>
								<span
									class="size-1.5 shrink-0 rounded-full {live === 'live'
										? 'bg-sky-400'
										: live === 'stale'
											? 'bg-amber-400'
											: 'bg-transparent'}"
								></span>
							</button>
						{:else}
							<div class="py-2.5 text-xs text-neutral-400">Nessun autobus previsto per oggi</div>
						{/each}
					{/if}
				</div>

				<Button
					href={selected.train
						? resolve('/treni/[station]/[[departures]]', { station: selected.slug })
						: resolve('/[stop]', { stop: selected.slug }) +
							(activeLine ? `?linea=${encodeURIComponent(activeLine.name)}` : '')}
					data-nav-title={selected.name}
					class="mt-2.5 w-full"
				>
					Vedi orari<ChevronRight class="size-4" />
				</Button>
			</div>
		{/if}
	</div>
</div>

<style>
	.fade-fifth {
		mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.55) 0%, transparent 92%);
		-webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.55) 0%, transparent 92%);
	}
	.line-strip {
		scrollbar-width: none;
	}
	.line-strip::-webkit-scrollbar {
		display: none;
	}
	:global(.tqp-bus-marker) {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}
	:global(.tqp-bus-marker[data-selected='1'] .tqp-bus-pill) {
		transform: scale(1.14);
		box-shadow:
			0 0 0 4px rgba(255, 255, 255, 0.32),
			0 4px 12px #000b;
	}
	:global(.tqp-bus-arrow) {
		position: absolute;
		width: 0;
		height: 0;
		border-left: 6px solid transparent;
		border-right: 6px solid transparent;
		border-bottom: 10px solid #ffffff;
		transform-origin: 50% 22px;
		top: 0;
		filter: drop-shadow(0 1px 2px #000a);
	}
	:global(.tqp-bus-pill) {
		display: grid;
		place-items: center;
		min-width: 26px;
		height: 26px;
		padding: 0 5px;
		border-radius: 9999px;
		background: var(--bus-color);
		color: #fff;
		font-size: 11px;
		font-weight: 700;
		border: 2px solid #fff;
		box-shadow: 0 3px 10px #000a;
		transition: transform 140ms ease-out;
	}
	:global(.tqp-bus-marker:active .tqp-bus-pill) {
		transform: scale(0.9);
	}
	:global(.tqp-bus-dot) {
		position: absolute;
		right: 6px;
		bottom: 6px;
		width: 9px;
		height: 9px;
		border-radius: 9999px;
		border: 1.5px solid #141518;
	}
	:global(.maplibregl-map) {
		font-family: var(--font-sans);
	}
	:global(.maplibregl-ctrl-bottom-left) {
		display: none;
	}
	:global(.maplibregl-ctrl-attrib) {
		background: #141518b3 !important;
		color: #cbd5e1 !important;
	}
	:global(.maplibregl-ctrl-attrib a) {
		color: #e2e8f0 !important;
	}
</style>
