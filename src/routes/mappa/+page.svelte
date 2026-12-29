<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
	import { onMount, tick } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		ArrowLeft,
		BusFront,
		ChevronRight,
		Compass,
		Footprints,
		GraduationCap,
		Locate,
		RefreshCw,
		Search,
		TrainFront,
		X,
	} from '@lucide/svelte';
	import type { GeoJSONSource, GeolocateControl, Map as MapLibreMap, Marker } from 'maplibre-gl';
	import Button from '#lib/components/Button.svelte';
	import { timeAgo } from '#lib/clock.svelte.js';
	import { fetchBoard } from '#lib/refresh.js';
	import { isGeolocationGranted } from '#lib/location-helpers.js';
	import type { GoPlan, LiveBus, RouteLive } from '#lib/server/bus.js';
	import type { StationDetails, StopGroupDetails, Train, Trip } from '#lib/types.js';

	type MapStop = (typeof data.stops)[number];
	type PreviewBoard = { kind: 'train'; items: Train[] } | { kind: 'bus'; items: Trip[] };
	type SavedMapState = {
		center: [number, number];
		zoom: number;
		bearing: number;
		modeFilter: 'bus' | 'train' | null;
		selectedLineId: number | null;
		selectedId: string | null;
		goMode: boolean;
		selectedHubId: string | null;
		selectedOptionId: string | null;
		goOrigin: { lat: number; lng: number; gps: boolean } | null;
		showAllGo: boolean;
	};
	const MAP_STATE_KEY = 'tqp_map_state';

	let { data } = $props();
	let container: HTMLDivElement;
	let modeFilter = $state<'bus' | 'train' | null>(null);
	let goMode = $state(false);
	let selectedHubId = $state<string | null>(null);
	let goPlan = $state<GoPlan | null>(null);
	let loadingGo = $state(false);
	let selectedOptionId = $state<string | null>(null);
	let showAllGo = $state(false);
	let userPos = $state<{ lat: number; lng: number } | null>(null);
	let goOrigin = $state<{ lat: number; lng: number; gps: boolean } | null>(null);
	let mapMovedSincePlan = $state(false);
	let selectedLineId = $state<number | null>(null);
	let selectedId = $state<string | null>(null);
	let selectedBus = $state<LiveBus | null>(null);
	let selectedTripId = $state<string | null>(null);
	let routeLive = $state<RouteLive | null>(null);
	let loadingRoute = $state(false);
	let preview = $state<PreviewBoard | null>(null);
	let loadingPreview = $state(false);
	let locationError = $state('');
	let searchOpen = $state(false);
	let searchQuery = $state('');
	let searchInput = $state<HTMLInputElement>();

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
	let skipNextGoFit = false;
	let clearingForHome = false;

	function persistMapState() {
		try {
			const c = map?.getCenter();
			const state: SavedMapState = {
				center: c ? [c.lng, c.lat] : [11.119511, 46.071756],
				zoom: map?.getZoom() ?? 14.5,
				bearing: map?.getBearing() ?? 0,
				modeFilter,
				selectedLineId,
				selectedId,
				goMode,
				selectedHubId,
				selectedOptionId,
				goOrigin,
				showAllGo,
			};
			sessionStorage.setItem(MAP_STATE_KEY, JSON.stringify(state));
		} catch {
			// Storage may be unavailable in private browsing.
		}
	}

	function readSavedMapState(): SavedMapState | null {
		try {
			const raw = sessionStorage.getItem(MAP_STATE_KEY);
			if (!raw) return null;
			const s = JSON.parse(raw) as Partial<SavedMapState>;
			if (
				!Array.isArray(s.center) ||
				s.center.length !== 2 ||
				!Number.isFinite(s.center[0]) ||
				!Number.isFinite(s.center[1]) ||
				typeof s.zoom !== 'number' ||
				!Number.isFinite(s.zoom)
			) {
				return null;
			}
			const bearing = typeof s.bearing === 'number' && Number.isFinite(s.bearing) ? s.bearing : 0;
			const mf = s.modeFilter === 'bus' || s.modeFilter === 'train' ? s.modeFilter : null;
			const lineId =
				typeof s.selectedLineId === 'number' && lineById.has(s.selectedLineId)
					? s.selectedLineId
					: null;
			const stopId =
				typeof s.selectedId === 'string' && stopById.has(s.selectedId) ? s.selectedId : null;
			const hubId =
				typeof s.selectedHubId === 'string' && hubById.has(s.selectedHubId)
					? s.selectedHubId
					: null;
			const origin =
				s.goOrigin &&
				typeof s.goOrigin.lat === 'number' &&
				Number.isFinite(s.goOrigin.lat) &&
				typeof s.goOrigin.lng === 'number' &&
				Number.isFinite(s.goOrigin.lng)
					? { lat: s.goOrigin.lat, lng: s.goOrigin.lng, gps: Boolean(s.goOrigin.gps) }
					: null;
			return {
				center: [s.center[0], s.center[1]],
				zoom: s.zoom,
				bearing,
				modeFilter: mf,
				selectedLineId: lineId,
				selectedId: stopId,
				goMode: Boolean(s.goMode),
				selectedHubId: hubId,
				selectedOptionId: typeof s.selectedOptionId === 'string' ? s.selectedOptionId : null,
				goOrigin: origin,
				showAllGo: Boolean(s.showAllGo),
			};
		} catch {
			return null;
		}
	}

	beforeNavigate(({ to }) => {
		if (to?.route.id === '/') {
			clearingForHome = true;
			try {
				sessionStorage.removeItem(MAP_STATE_KEY);
			} catch {
				// Ignore storage errors.
			}
		} else {
			clearingForHome = false;
			persistMapState();
		}
	});

	const stopById = $derived(new Map(data.stops.map((s) => [s.id, s])));
	const lineById = $derived(new Map(data.lines.map((l) => [l.id, l])));
	const hubById = $derived(new Map(data.hubs.map((h) => [h.id, h])));

	type SearchHit =
		| { kind: 'hub'; id: string; name: string; sub: string; station: boolean; haystack: string }
		| {
				kind: 'stop';
				id: string;
				name: string;
				sub: string;
				train: boolean;
				lat: number;
				lng: number;
				routes: number[];
				haystack: string;
		  };

	const searchIndex = $derived<SearchHit[]>([
		...data.hubs.map((h) => ({
			kind: 'hub' as const,
			id: h.id,
			name: h.name,
			sub: h.subtitle,
			station: h.kind === 'station',
			haystack: `${h.name}\0${h.shortName}\0${h.subtitle}`.toLowerCase(),
		})),
		...data.stops.map((s) => {
			const code = s.train ? '' : s.id.slice(4);
			return {
				kind: 'stop' as const,
				id: s.id,
				name: s.name,
				sub: s.train ? 'Stazione ferroviaria' : `Bus · ${code}`,
				train: s.train,
				lat: s.lat,
				lng: s.lng,
				routes: s.routes,
				haystack: `${s.name}\0${s.slug}\0${code}`.toLowerCase(),
			};
		}),
	]);

	const searchResults = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!searchOpen || !q) return [];
		const starts: SearchHit[] = [];
		const contains: SearchHit[] = [];
		for (const item of searchIndex) {
			if (!item.haystack.includes(q)) continue;
			if (item.name.toLowerCase().startsWith(q)) starts.push(item);
			else contains.push(item);
			if (starts.length >= 7) break;
		}
		return [...starts, ...contains].slice(0, 7);
	});

	async function openSearch() {
		searchOpen = true;
		searchQuery = '';
		await tick();
		searchInput?.focus();
	}

	function closeSearch() {
		searchOpen = false;
		searchQuery = '';
	}

	function pickSearchHit(hit: SearchHit) {
		closeSearch();
		if (hit.kind === 'hub') {
			goMode = true;
			modeFilter = null;
			selectedLineId = null;
			selectedId = null;
			selectedBus = null;
			selectHub(hit.id);
			return;
		}
		goMode = false;
		selectedHubId = null;
		goPlan = null;
		selectedOptionId = null;
		selectedBus = null;
		if (hit.train && (modeFilter === 'bus' || selectedLineId !== null)) {
			modeFilter = null;
			selectedLineId = null;
		} else if (!hit.train) {
			if (modeFilter === 'train') modeFilter = null;
			if (selectedLineId !== null && !hit.routes.includes(selectedLineId)) selectedLineId = null;
		}
		selectedId = hit.id;
		map?.easeTo({
			center: [hit.lng, hit.lat],
			zoom: Math.max(map.getZoom(), 15.5),
			offset: [0, -70],
			duration: 360,
		});
	}
	const activeLine = $derived(
		selectedLineId === null ? null : (lineById.get(selectedLineId) ?? null),
	);
	const selectedHub = $derived(selectedHubId ? (hubById.get(selectedHubId) ?? null) : null);
	const selectedOption = $derived(
		goMode && goPlan?.options.length
			? ((selectedOptionId ? goPlan.options.find((o) => o.id === selectedOptionId) : undefined) ??
					goPlan.options[0])
			: null,
	);
	const trackedLine = $derived(
		goMode ? (selectedOption ? (lineById.get(selectedOption.routeId) ?? null) : null) : activeLine,
	);
	const allHubStopColors = $derived.by(() => {
		const mapColors: Record<string, string> = {};
		for (const h of data.hubs) {
			const c = h.kind === 'station' ? '#ffb900' : '#a78bfa';
			for (const sid of h.stopIds) mapColors[sid] = c;
		}
		return mapColors;
	});
	const visibleStops = $derived.by(() => {
		if (goMode) {
			if (selectedHub) {
				const destIds = new Set(selectedHub.stopIds);
				const boardIds = new Set(goPlan?.boardStops.map((b) => b.id) ?? []);
				return data.stops.filter((s) => destIds.has(s.id) || boardIds.has(s.id));
			}
			return data.stops.filter((s) => s.id in allHubStopColors);
		}
		return data.stops.filter((s) => {
			if (activeLine) return !s.train && s.routes.includes(activeLine.id);
			if (modeFilter === 'train') return s.train;
			if (modeFilter === 'bus') return !s.train;
			return true;
		});
	});
	const selected = $derived(selectedId ? (stopById.get(selectedId) ?? null) : null);
	const selectedLines = $derived(
		selected ? selected.routes.map((id) => lineById.get(id)).filter((l) => l !== undefined) : [],
	);

	const geojson = $derived.by(() => {
		const boardById = goMode ? new Map((goPlan?.boardStops ?? []).map((b) => [b.id, b])) : null;
		const destIds = goMode && selectedHub ? new Set(selectedHub.stopIds) : null;
		return {
			type: 'FeatureCollection' as const,
			features: visibleStops.map((s) => {
				let color = activeLine ? activeLine.color : s.train ? '#ffb900' : '#46ecd5';
				let stroke = activeLine ? '#f8fafc' : '#182030';
				let label = s.name;
				if (goMode) {
					if (selectedHub) {
						const board = boardById?.get(s.id);
						if (board) {
							const isChosen = selectedOption?.boardStop.id === s.id;
							color = isChosen ? (selectedOption?.routeColor ?? board.bestColor) : '#46ecd5';
							stroke = isChosen ? '#ffffff' : '#182030';
							label = `${board.rank} · ${s.name}`;
						} else if (destIds?.has(s.id)) {
							const isDrop = selectedOption?.dropStop.id === s.id;
							color = isDrop
								? (selectedOption?.routeColor ?? '#a78bfa')
								: selectedHub.kind === 'station'
									? '#ffb900'
									: '#a78bfa';
							stroke = isDrop ? '#ffffff' : '#182030';
						}
					} else {
						color = allHubStopColors[s.id] ?? '#a78bfa';
					}
				}
				return {
					type: 'Feature' as const,
					geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] },
					properties: {
						id: s.id,
						name: label,
						train: s.train,
						color,
						stroke,
					},
				};
			}),
		};
	});

	const traceGeojson = $derived({
		type: 'FeatureCollection' as const,
		features:
			goMode && selectedOption && selectedOption.path.length > 1
				? [
						{
							type: 'Feature' as const,
							geometry: { type: 'LineString' as const, coordinates: selectedOption.path },
							properties: { color: selectedOption.routeColor },
						},
					]
				: !goMode && activeLine && routeLive?.routeId === activeLine.id
					? routeLive.paths.map((coordinates) => ({
							type: 'Feature' as const,
							geometry: { type: 'LineString' as const, coordinates },
							properties: { color: activeLine.color },
						}))
					: [],
	});

	const walkGeojson = $derived.by(() => {
		if (!goMode || !goPlan || !selectedOption) {
			return { type: 'FeatureCollection' as const, features: [] };
		}
		const features = [
			{
				type: 'Feature' as const,
				geometry: {
					type: 'LineString' as const,
					coordinates: [
						[goPlan.origin.lng, goPlan.origin.lat],
						[selectedOption.boardStop.lng, selectedOption.boardStop.lat],
					],
				},
				properties: { color: '#7dd3fc' },
			},
			{
				type: 'Feature' as const,
				geometry: {
					type: 'LineString' as const,
					coordinates: [
						[selectedOption.dropStop.lng, selectedOption.dropStop.lat],
						[goPlan.hub.lng, goPlan.hub.lat],
					],
				},
				properties: { color: goPlan.hub.kind === 'station' ? '#ffb900' : '#c4b5fd' },
			},
		];
		return { type: 'FeatureCollection' as const, features };
	});

	const hubsGeojson = $derived({
		type: 'FeatureCollection' as const,
		features: goMode
			? (selectedHub ? [selectedHub] : data.hubs).map((h) => ({
					type: 'Feature' as const,
					geometry: { type: 'Point' as const, coordinates: [h.lng, h.lat] },
					properties: {
						id: h.id,
						name: h.shortName,
						color: h.kind === 'station' ? '#ffb900' : '#8b5cf6',
						labelColor: h.kind === 'station' ? '#fde68a' : '#ede9fe',
					},
				}))
			: [],
	});

	function toggleMode(mode: 'bus' | 'train') {
		goMode = false;
		selectedHubId = null;
		goPlan = null;
		selectedOptionId = null;
		modeFilter = modeFilter === mode ? null : mode;
		if (modeFilter === 'train') {
			selectedLineId = null;
			selectedBus = null;
		}
	}

	function enterGoMode() {
		if (goMode) {
			goMode = false;
			selectedHubId = null;
			goPlan = null;
			selectedOptionId = null;
			return;
		}
		goMode = true;
		modeFilter = null;
		selectedLineId = null;
		selectedId = null;
		selectedBus = null;
		selectedHubId = null;
		goPlan = null;
		selectedOptionId = null;
	}

	function selectHub(id: string) {
		selectedHubId = id;
		selectedId = null;
		selectedBus = null;
		selectedOptionId = null;
		showAllGo = false;
		mapMovedSincePlan = false;
		if (userPos) {
			goOrigin = { lat: userPos.lat, lng: userPos.lng, gps: true };
		} else {
			const c = map?.getCenter();
			goOrigin = { lat: c?.lat ?? 46.071756, lng: c?.lng ?? 11.119511, gps: false };
		}
	}

	function clearHub() {
		selectedHubId = null;
		goPlan = null;
		selectedOptionId = null;
		showAllGo = false;
		selectedBus = null;
		mapMovedSincePlan = false;
	}

	function toggleLine(id: number) {
		goMode = false;
		selectedHubId = null;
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

	function syncWalk() {
		const source =
			map && ready ? (map.getSource('go-walk') as GeoJSONSource | undefined) : undefined;
		source?.setData(walkGeojson);
	}

	function syncHubs() {
		const source =
			map && ready ? (map.getSource('go-hubs') as GeoJSONSource | undefined) : undefined;
		source?.setData(hubsGeojson);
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
		if (!maplibregl || !map || !ready || !trackedLine || routeLive?.routeId !== trackedLine.id) {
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
				existing.el.style.setProperty('--bus-color', trackedLine.color);
				existing.badge.textContent = trackedLine.name;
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
				`Bus ${bus.vehicleId ?? trackedLine.name} verso ${bus.headsign}`,
			);
			el.style.setProperty('--bus-color', trackedLine.color);

			const arrow = document.createElement('span');
			arrow.className = 'tqp-bus-arrow';
			arrow.style.transform = `rotate(${deg}deg)`;

			const badge = document.createElement('span');
			badge.className = 'tqp-bus-pill';
			badge.textContent = trackedLine.name;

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
		const highlightId = goMode ? (selectedOption?.boardStop.id ?? '') : (selectedId ?? '');
		map.setFilter('stops-selected', ['==', ['get', 'id'], highlightId]);
	}

	function fitOptionBounds(plan: GoPlan, opt = selectedOption) {
		if (!map || !maplibregl || !ready) return;
		const bounds = new maplibregl.LngLatBounds();
		bounds.extend([plan.origin.lng, plan.origin.lat]);
		bounds.extend([plan.hub.lng, plan.hub.lat]);
		if (opt) {
			bounds.extend([opt.boardStop.lng, opt.boardStop.lat]);
			bounds.extend([opt.dropStop.lng, opt.dropStop.lat]);
		}
		map.fitBounds(bounds, {
			padding: { top: 120, bottom: 320, left: 48, right: 48 },
			maxZoom: 15.2,
			duration: 420,
		});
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
		void walkGeojson;
		syncWalk();
	});

	$effect(() => {
		void hubsGeojson;
		syncHubs();
	});

	$effect(() => {
		void [trackedLine, routeLive];
		syncBusMarkers();
	});

	$effect(() => {
		void [selectedId, goMode, selectedOption];
		syncSelected();
	});

	$effect(() => {
		void selectedBus;
		syncSelectedBusMarker();
	});

	const fmtMin = (m: number) =>
		m < 60 ? `${m}′` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;

	const progressBar = $derived.by(() => {
		if (goMode) return null;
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
		const hub = selectedHub;
		const origin = goOrigin;
		if (!goMode || !hub || !origin) {
			goPlan = null;
			loadingGo = false;
			return;
		}
		let cancelled = false;
		const load = async (fit = false) => {
			try {
				const url = `${resolve('/api/go/[hub]', { hub: hub.id })}?lat=${origin.lat}&lng=${origin.lng}`;
				const res = await fetch(url);
				if (!res.ok || cancelled) return;
				const next = (await res.json()) as GoPlan;
				if (cancelled) return;
				goPlan = next;
				if (selectedOptionId && !next.options.some((o) => o.id === selectedOptionId)) {
					selectedOptionId = null;
				}
				if (fit) fitOptionBounds(next, next.options[0] ?? null);
			} catch {
				// Keep previous plan on transient fetch errors.
			} finally {
				if (!cancelled) loadingGo = false;
			}
		};
		loadingGo = true;
		const shouldFit = !skipNextGoFit;
		skipNextGoFit = false;
		void load(shouldFit);
		const interval = setInterval(() => {
			if (document.visibilityState === 'visible') void load(false);
		}, 25_000);
		const onVisible = () => {
			if (document.visibilityState === 'visible') void load(false);
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			cancelled = true;
			clearInterval(interval);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});

	$effect(() => {
		const line = trackedLine;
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
		const restored = readSavedMapState();
		if (restored) {
			modeFilter = restored.modeFilter;
			selectedLineId = restored.selectedLineId;
			selectedId = restored.selectedId;
			goMode = restored.goMode;
			selectedHubId = restored.selectedHubId;
			selectedOptionId = restored.selectedOptionId;
			goOrigin = restored.goOrigin;
			showAllGo = restored.showAllGo;
			if (restored.goMode && restored.selectedHubId) skipNextGoFit = true;
		}

		const onPageHide = () => {
			if (!clearingForHome) persistMapState();
		};
		window.addEventListener('pagehide', onPageHide);

		void (async () => {
			const lib = await import('maplibre-gl');
			if (cancelled) return;
			lib.setWorkerUrl(maplibreWorkerUrl);
			maplibregl = lib;
			const instance = new lib.Map({
				container,
				style: 'https://tiles.openfreemap.org/styles/fiord',
				center: restored?.center ?? [11.119511, 46.071756],
				zoom: restored?.zoom ?? 14.5,
				bearing: restored?.bearing ?? 0,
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
			geo.on('geolocate', (e) => {
				locationError = '';
				const coords = (e as { coords?: { latitude: number; longitude: number } }).coords;
				if (coords) {
					userPos = { lat: coords.latitude, lng: coords.longitude };
					if (goMode && selectedHubId) {
						goOrigin = { lat: coords.latitude, lng: coords.longitude, gps: true };
						mapMovedSincePlan = false;
					}
				}
			});
			instance.addControl(geo, 'bottom-left');
			geolocate = geo;

			instance.on('load', async () => {
				if (cancelled) return;
				instance.addSource('go-walk', { type: 'geojson', data: walkGeojson });
				instance.addLayer({
					id: 'go-walk',
					type: 'line',
					source: 'go-walk',
					layout: { 'line-cap': 'round', 'line-join': 'round' },
					paint: {
						'line-color': ['get', 'color'],
						'line-width': 3,
						'line-dasharray': [2, 2],
						'line-opacity': 0.9,
					},
				});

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

				instance.addSource('go-hubs', { type: 'geojson', data: hubsGeojson });
				instance.addLayer({
					id: 'go-hubs-halo',
					type: 'circle',
					source: 'go-hubs',
					paint: {
						'circle-radius': 18,
						'circle-color': ['get', 'color'],
						'circle-opacity': 0.25,
					},
				});
				instance.addLayer({
					id: 'go-hubs-dots',
					type: 'circle',
					source: 'go-hubs',
					paint: {
						'circle-radius': 9,
						'circle-color': ['get', 'color'],
						'circle-stroke-color': '#ffffff',
						'circle-stroke-width': 2.5,
					},
				});
				instance.addLayer({
					id: 'go-hubs-labels',
					type: 'symbol',
					source: 'go-hubs',
					layout: {
						'text-field': ['get', 'name'],
						'text-font': ['Noto Sans Regular'],
						'text-size': 13,
						'text-offset': [0, 1.35],
						'text-anchor': 'top',
					},
					paint: {
						'text-color': ['get', 'labelColor'],
						'text-halo-color': '#182030',
						'text-halo-width': 2,
					},
				});

				for (const layer of ['stops-dots', 'stops-labels', 'go-hubs-dots', 'go-hubs-labels']) {
					instance.on('mouseenter', layer, () => {
						instance.getCanvas().style.cursor = 'pointer';
					});
					instance.on('mouseleave', layer, () => {
						instance.getCanvas().style.cursor = '';
					});
				}

				instance.on('dragend', () => {
					if (goMode && selectedHubId && !goOrigin?.gps) mapMovedSincePlan = true;
				});

				instance.on('click', (e) => {
					if (searchOpen) closeSearch();
					const pad = 20;
					if (goMode) {
						const hubHits = instance.queryRenderedFeatures(
							[
								[e.point.x - pad, e.point.y - pad],
								[e.point.x + pad, e.point.y + pad],
							],
							{ layers: ['go-hubs-dots', 'go-hubs-labels'] },
						);
						if (hubHits.length) {
							const hid = String(hubHits[0].properties?.id ?? '');
							if (hubById.has(hid)) {
								selectHub(hid);
								return;
							}
						}
					}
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
					if (goMode && goPlan) {
						const matchingOpt = goPlan.options.find((o) => o.boardStop.id === id);
						if (matchingOpt) {
							selectedBus = null;
							selectedOptionId = matchingOpt.id;
							fitOptionBounds(goPlan, matchingOpt);
							return;
						}
					}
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
				syncWalk();
				syncHubs();
				syncBusMarkers();
				syncSelected();
				if (!restored && (await isGeolocationGranted())) geo.trigger();
			});
		})();

		return () => {
			window.removeEventListener('pagehide', onPageHide);
			if (!clearingForHome) persistMapState();
			cancelled = true;
			ready = false;
			clearBusMarkers();
			geolocate = null;
			map?.remove();
			map = null;
		};
	});
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && searchOpen) {
			e.preventDefault();
			closeSearch();
		} else if (
			e.key === '/' &&
			!searchOpen &&
			!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
		) {
			e.preventDefault();
			void openSearch();
		}
	}}
/>

<svelte:head>
	<title>Mappa · Tra quanto passa</title>
</svelte:head>

<div class="fixed inset-0 z-20 bg-[#38435C]">
	<div bind:this={container} aria-label="Mappa delle fermate" class="size-full"></div>

	<div
		class="pointer-events-none absolute inset-x-0 top-0 z-10 mx-auto flex max-w-[600px] flex-col gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
	>
		<div class="flex items-center gap-2 max-[360px]:gap-1.5">
			<a
				href={resolve('/')}
				aria-label="Torna a Le mie fermate"
				class="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full bg-neutral-950/85 text-white no-underline shadow-lg ring-1 ring-white/15 backdrop-blur-md hover:bg-neutral-900 max-[360px]:size-10"
			>
				<ArrowLeft class="size-5 text-amber-400" />
			</a>
			{#if searchOpen}
				<div
					class="bar-in pointer-events-auto flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-neutral-950/92 pr-1.5 pl-3.5 shadow-lg ring-1 ring-white/25 backdrop-blur-md max-[360px]:min-h-10"
				>
					<Search class="size-4 shrink-0 text-neutral-400" />
					<input
						bind:this={searchInput}
						bind:value={searchQuery}
						type="search"
						aria-label="Cerca fermata, stazione o sede"
						placeholder="Fermata, stazione o sede…"
						class="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-neutral-400"
						onkeydown={(e) => {
							if (e.key === 'Enter' && searchResults.length) {
								e.preventDefault();
								pickSearchHit(searchResults[0]);
							}
						}}
					/>
					<button
						type="button"
						aria-label="Chiudi ricerca"
						class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-white/10 text-neutral-200 transition-colors hover:bg-white/15 hover:text-white"
						onclick={closeSearch}
					>
						<X class="size-4" />
					</button>
				</div>
			{:else if goMode && selectedHub}
				<div
					class="bar-in pointer-events-auto flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-neutral-950/90 pr-1.5 pl-4 shadow-lg ring-1 backdrop-blur-md max-[360px]:min-h-10 {selectedHub.kind ===
					'station'
						? 'ring-amber-400/60'
						: 'ring-violet-400/60'}"
				>
					{#if selectedHub.kind === 'station'}
						<TrainFront class="size-4 shrink-0 text-amber-400" />
					{:else}
						<GraduationCap class="size-4 shrink-0 text-violet-300" />
					{/if}
					<span class="min-w-0 truncate text-sm font-semibold text-white">
						{selectedHub.name}
					</span>
					<button
						type="button"
						aria-label="Cambia destinazione"
						class="ml-auto grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-white/10 text-neutral-200 transition-colors hover:bg-white/15 hover:text-white"
						onclick={clearHub}
					>
						<X class="size-4" />
					</button>
				</div>
			{:else}
				<div
					role="group"
					aria-label="Filtra per mezzo di trasporto"
					class="pointer-events-auto grid flex-1 grid-cols-3 gap-1 rounded-full bg-neutral-950/85 p-1 text-xs font-medium shadow-lg ring-1 ring-white/15 backdrop-blur-md sm:text-sm"
				>
					<button
						type="button"
						aria-pressed={!goMode && (modeFilter === 'bus' || activeLine !== null)}
						class="flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-full px-1.5 transition-colors max-[360px]:min-h-8 {!goMode &&
						(modeFilter === 'bus' || activeLine !== null)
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
						<BusFront class="size-3.5 shrink-0 text-teal-300 sm:size-4" />Autobus
					</button>
					<button
						type="button"
						aria-pressed={!goMode && modeFilter === 'train'}
						class="flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-full px-1.5 transition-colors max-[360px]:min-h-8 {!goMode &&
						modeFilter === 'train'
							? 'bg-amber-400/20 text-amber-400 ring-1 ring-amber-400/60'
							: 'text-neutral-300 hover:bg-white/5 hover:text-white'}"
						onclick={() => toggleMode('train')}
					>
						<TrainFront class="size-3.5 shrink-0 text-amber-400 sm:size-4" />Treni
					</button>
					<button
						type="button"
						aria-pressed={goMode}
						class="flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-full px-1.5 transition-colors max-[360px]:min-h-8 {goMode
							? 'bg-violet-400/20 text-violet-300 ring-1 ring-violet-400/60'
							: 'text-neutral-300 hover:bg-white/5 hover:text-white'}"
						onclick={enterGoMode}
					>
						<Compass class="size-3.5 shrink-0 text-violet-300 sm:size-4" />Vai a
					</button>
				</div>
			{/if}
			{#if !searchOpen && !(goMode && selectedHub)}
				<button
					type="button"
					aria-label="Cerca sulla mappa"
					class="pointer-events-auto grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-neutral-950/85 text-neutral-200 shadow-lg ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-neutral-900 hover:text-white max-[360px]:size-10"
					onclick={openSearch}
				>
					<Search class="size-4.5" />
				</button>
			{/if}
		</div>

		{#if searchOpen && searchQuery.trim()}
			<div
				role="listbox"
				aria-label="Risultati ricerca mappa"
				class="bar-in pointer-events-auto max-h-64 overflow-y-auto rounded-2xl border border-white/15 bg-neutral-950/94 p-1.5 text-white shadow-2xl backdrop-blur-md"
			>
				{#each searchResults as hit (hit.kind + ':' + hit.id)}
					<button
						type="button"
						class="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/8"
						onclick={() => pickSearchHit(hit)}
					>
						<span
							class="grid size-8 shrink-0 place-items-center rounded-lg {hit.kind === 'hub'
								? hit.station
									? 'bg-amber-400/18 text-amber-400'
									: 'bg-violet-400/18 text-violet-300'
								: hit.train
									? 'bg-amber-400/15 text-amber-400'
									: 'bg-teal-300/15 text-teal-300'}"
						>
							{#if hit.kind === 'hub'}
								{#if hit.station}
									<TrainFront class="size-4" />
								{:else}
									<GraduationCap class="size-4" />
								{/if}
							{:else if hit.train}
								<TrainFront class="size-4" />
							{:else}
								<BusFront class="size-4" />
							{/if}
						</span>
						<span class="min-w-0 grow">
							<span class="block truncate text-sm font-medium text-white">{hit.name}</span>
							<span class="block truncate text-xs text-neutral-400">{hit.sub}</span>
						</span>
						{#if hit.kind === 'hub'}
							<span
								class="shrink-0 rounded-full bg-violet-400/15 px-2 py-0.5 text-[11px] font-semibold text-violet-200"
							>
								Vai a
							</span>
						{:else if hit.routes.length}
							<span class="flex shrink-0 items-center gap-1">
								{#each hit.routes.slice(0, 3) as rid (rid)}
									{@const line = lineById.get(rid)}
									{#if line}
										<span
											class="grid h-5 min-w-5 place-items-center rounded px-1 text-[10px] font-bold text-white"
											style:background-color={line.color}
										>
											{line.name}
										</span>
									{/if}
								{/each}
							</span>
						{/if}
					</button>
				{:else}
					<div class="px-3 py-2.5 text-xs text-neutral-400">Nessuna fermata o sede trovata.</div>
				{/each}
			</div>
		{:else if !searchOpen && goMode && selectedHub}
			<div class="bar-in flex flex-wrap items-center gap-2">
				<div
					role="status"
					class="pointer-events-auto flex w-fit items-center gap-2 rounded-full bg-neutral-950/85 px-3 py-1.5 text-xs font-medium text-neutral-200 shadow-lg ring-1 ring-white/15 backdrop-blur-md"
				>
					{#if loadingGo && !goPlan}
						Ricerca bus per {selectedHub.shortName}…
					{:else if goPlan}
						<span class="live-signal size-2 rounded-full bg-sky-400"></span>
						{goPlan.boardStops.length === 1
							? '1 fermata vicina'
							: `${goPlan.boardStops.length} fermate vicine`}
						· {goOrigin?.gps ? 'GPS' : 'Centro mappa'}
					{/if}
				</div>
				{#if mapMovedSincePlan && !goOrigin?.gps}
					<button
						type="button"
						class="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-sky-400/20 px-3 py-1.5 text-xs font-semibold text-sky-200 shadow-lg ring-1 ring-sky-400/50 backdrop-blur-md transition-colors hover:bg-sky-400/30"
						onclick={() => {
							const c = map?.getCenter();
							if (!c) return;
							mapMovedSincePlan = false;
							goOrigin = { lat: c.lat, lng: c.lng, gps: false };
						}}
					>
						<RefreshCw class="size-3.5" />Cerca da qui
					</button>
				{/if}
			</div>
		{:else if !searchOpen && !goMode && modeFilter !== 'train' && data.lines.length}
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

		{#if !searchOpen && progressBar}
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
		{:else if !searchOpen && activeLine}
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
			selectedBus ||
			goMode
				? ''
				: 'mb-6'}"
			onclick={() => geolocate?.trigger()}
		>
			<Locate class="size-5" />
		</button>

		{#if selectedBus && trackedLine}
			<div
				class="sheet-in pointer-events-auto w-full rounded-2xl border border-white/15 bg-neutral-950/92 p-4 text-white shadow-2xl backdrop-blur-md"
			>
				<div class="flex items-start justify-between gap-3">
					<div class="flex min-w-0 items-center gap-3">
						<span
							class="grid size-10 shrink-0 place-items-center rounded-lg text-lg font-bold text-white"
							style:background-color={trackedLine.color}
						>
							{trackedLine.name}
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
		{:else if !searchOpen && goMode && !selectedHub}
			<div
				class="sheet-in pointer-events-auto w-full rounded-2xl border border-white/15 bg-neutral-950/92 p-3.5 text-white shadow-2xl backdrop-blur-md"
			>
				<div class="flex items-center justify-between gap-2">
					<div class="text-sm font-semibold tracking-tight text-neutral-200">Vai a</div>
					<Button variant="ghost" size="icon" aria-label="Chiudi Vai a" onclick={enterGoMode}>
						<X class="size-4.5" />
					</Button>
				</div>
				<div class="mt-2 grid grid-cols-2 gap-2">
					{#each data.hubs as hub (hub.id)}
						<button
							type="button"
							title="{hub.name} · {hub.subtitle}"
							class="flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors active:scale-[0.98] {hub.kind ===
							'station'
								? 'border-amber-400/35 bg-amber-400/12 hover:bg-amber-400/20'
								: 'border-white/10 bg-white/5 hover:border-violet-400/45 hover:bg-violet-400/14'}"
							onclick={() => selectHub(hub.id)}
						>
							<span
								class="grid size-7 shrink-0 place-items-center rounded-lg {hub.kind === 'station'
									? 'bg-amber-400/20 text-amber-400'
									: 'bg-violet-400/20 text-violet-300'}"
							>
								{#if hub.kind === 'station'}
									<TrainFront class="size-4" />
								{:else}
									<GraduationCap class="size-4" />
								{/if}
							</span>
							<span class="min-w-0 truncate text-sm font-semibold text-white">
								{hub.shortName}
							</span>
						</button>
					{/each}
				</div>
			</div>
		{:else if !searchOpen && goMode && selectedHub}
			<div
				class="sheet-in pointer-events-auto max-h-[min(56dvh,calc(100dvh-13.5rem))] w-full overflow-y-auto rounded-2xl border border-white/15 bg-neutral-950/92 p-4 text-white shadow-2xl backdrop-blur-md"
			>
				<div class="flex items-center justify-between gap-2">
					<div class="min-w-0">
						<div class="text-base leading-tight font-semibold tracking-tight">
							Migliori bus per {selectedHub.shortName}
						</div>
						<div class="mt-0.5 text-xs text-neutral-400">Ordinati per orario di arrivo</div>
					</div>
					{#if goPlan?.options.length}
						<span
							class="shrink-0 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
						>
							Più veloce
						</span>
					{/if}
				</div>

				<div class="mt-3 flex flex-col gap-2">
					{#if loadingGo && !goPlan}
						{#each [0, 1, 2] as i (i)}
							<div
								class="flex h-16 items-center gap-3 rounded-xl border border-white/10 bg-white/4 px-3"
							>
								<span class="size-9 shrink-0 rounded-lg bg-white/10 motion-safe:animate-pulse"
								></span>
								<div class="grow space-y-2">
									<span class="block h-3.5 w-36 rounded bg-white/10 motion-safe:animate-pulse"
									></span>
									<span class="block h-3 w-28 rounded bg-white/10 motion-safe:animate-pulse"></span>
								</div>
								<span class="h-4 w-12 rounded bg-white/10 motion-safe:animate-pulse"></span>
							</div>
						{/each}
					{:else if goPlan?.options.length}
						{@const visibleOptions = showAllGo ? goPlan.options : goPlan.options.slice(0, 3)}
						{#each visibleOptions as opt, i (opt.id)}
							{@const chosen = selectedOption?.id === opt.id}
							<button
								type="button"
								aria-pressed={chosen}
								class="flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-colors {chosen
									? 'border-white/35 bg-white/10'
									: i === 0
										? 'border-emerald-400/30 bg-emerald-400/[0.06] hover:bg-emerald-400/10'
										: 'border-white/10 bg-white/4 hover:bg-white/8'}"
								onclick={() => {
									selectedOptionId = opt.id;
									if (goPlan) fitOptionBounds(goPlan, opt);
								}}
							>
								<span
									class="grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold text-white"
									style:background-color={opt.routeColor}
								>
									{opt.routeName}
								</span>
								<span class="min-w-0 grow space-y-1">
									<span class="flex items-baseline justify-between gap-2">
										<span class="truncate text-sm font-semibold text-white">
											Da {opt.boardStop.name}
										</span>
										<span class="shrink-0 text-sm font-bold text-white tabular-nums">
											<span class="mr-1 text-[11px] font-normal text-neutral-400">
												arr.
											</span>{opt.arrivalTime}
										</span>
									</span>
									<span class="flex items-center justify-between gap-2 text-xs">
										<span class="truncate text-neutral-400">→ {opt.dropStop.name}</span>
										<span class="flex shrink-0 items-center gap-2 tabular-nums">
											{#if opt.boardStop.walkMinutes > 0}
												<span class="inline-flex items-center gap-0.5 text-neutral-300">
													<Footprints class="size-3 text-sky-300" />{opt.boardStop.walkMinutes}′
												</span>
											{/if}
											<span
												class="inline-flex items-center gap-1 {opt.live
													? opt.stale
														? 'text-amber-300'
														: 'text-sky-300'
													: 'text-neutral-400'}"
											>
												{#if opt.live}
													<span
														class="size-1.5 rounded-full {opt.stale
															? 'bg-amber-400'
															: 'bg-sky-400'}"
													></span>
												{/if}
												{opt.departureMinutes === 0
													? 'In arrivo'
													: `tra ${fmtMin(opt.departureMinutes)}`}
											</span>
										</span>
									</span>
								</span>
							</button>
						{/each}
						{#if !showAllGo && goPlan.options.length > 3}
							<button
								type="button"
								class="w-full cursor-pointer rounded-xl py-1.5 text-center text-xs font-medium text-neutral-300 transition-colors hover:bg-white/5 hover:text-white"
								onclick={() => (showAllGo = true)}
							>
								Mostra altre {goPlan.options.length - 3} corse
							</button>
						{/if}
					{:else if goPlan}
						<div class="rounded-xl border border-white/10 bg-white/4 p-3 text-xs text-neutral-300">
							Nessuna corsa diretta raggiungibile ora dalle fermate vicine.
							{#if selectedHub.stops.length}
								<div class="mt-2 flex flex-wrap gap-1.5">
									{#each selectedHub.stops as stop (stop.code)}
										<a
											href={resolve('/[stop]', { stop: stop.slug })}
											class="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-xs font-medium text-white no-underline hover:bg-white/15"
										>
											{stop.name}
										</a>
									{/each}
								</div>
							{/if}
						</div>
					{/if}
				</div>

				{#if selectedOption}
					<Button
						href={resolve('/[stop]', { stop: selectedOption.boardStop.slug }) +
							`?linea=${encodeURIComponent(selectedOption.routeName)}`}
						data-nav-title={selectedOption.boardStop.name}
						class="mt-3 w-full"
					>
						Orari {selectedOption.boardStop.name} (Linea {selectedOption.routeName})<ChevronRight
							class="size-4"
						/>
					</Button>
				{/if}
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
