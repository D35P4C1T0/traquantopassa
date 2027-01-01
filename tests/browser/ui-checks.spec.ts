import { test, expect, type Page } from '@playwright/test';

const VIEWPORTS = [
	{ name: 'narrow', width: 320, height: 568 },
	{ name: 'mobile', width: 390, height: 844 },
	{ name: 'desktop', width: 1024, height: 768 },
] as const;

const MINIMAL_MAP_STYLE = {
	version: 8,
	glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
	sources: {},
	layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#38435C' } }],
};

interface HealthTracker {
	pageErrors: string[];
	consoleErrors: string[];
	badResponses: string[];
	assertClean: (opts?: { allowStatus?: number[] }) => void;
}

function trackHealth(page: Page): HealthTracker {
	const pageErrors: string[] = [];
	const consoleErrors: string[] = [];
	const badResponses: string[] = [];
	page.on('pageerror', (err) => pageErrors.push(err.message));
	page.on('console', (msg) => {
		if (msg.type() === 'error') consoleErrors.push(msg.text());
	});
	page.on('response', (res) => {
		const url = res.url();
		if (url.startsWith('http://127.0.0.1:') && res.status() >= 400) {
			badResponses.push(`${res.status()} ${new URL(url).pathname}`);
		}
	});
	return {
		pageErrors,
		consoleErrors,
		badResponses,
		assertClean(opts) {
			const allowed = new Set(opts?.allowStatus ?? []);
			const unexpectedResponses = badResponses.filter(
				(entry) => !allowed.has(Number(entry.split(' ')[0])),
			);
			const unexpectedConsole = allowed.size
				? consoleErrors.filter(
						(msg) => ![...allowed].some((code) => msg.includes(`status of ${code}`)),
					)
				: consoleErrors;
			expect(pageErrors, 'Uncaught page errors').toEqual([]);
			expect(unexpectedConsole, 'Console errors').toEqual([]);
			expect(unexpectedResponses, 'Failed same-origin requests').toEqual([]);
		},
	};
}

async function auditLayout(
	page: Page,
	contextLabel: string,
	opts?: { checkVerticalFit?: boolean },
) {
	const issues = await page.evaluate((checkVerticalFit) => {
		const problems: string[] = [];
		const vw = window.innerWidth;
		const vh = window.innerHeight;

		if (document.documentElement.scrollWidth > vw + 1) {
			problems.push(
				`Horizontal overflow on <html>: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${vw}`,
			);
		}
		if (document.body.scrollWidth > vw + 1) {
			problems.push(
				`Horizontal overflow on <body>: scrollWidth=${document.body.scrollWidth} > innerWidth=${vw}`,
			);
		}
		if (checkVerticalFit && document.documentElement.scrollHeight > vh + 1) {
			problems.push(
				`Vertical overflow on full-viewport page: scrollHeight=${document.documentElement.scrollHeight} > innerHeight=${vh}`,
			);
		}

		// Verify all visible images decoded cleanly.
		for (const img of document.querySelectorAll('img')) {
			const style = getComputedStyle(img);
			if (style.display === 'none' || style.visibility === 'hidden') continue;
			const r = img.getBoundingClientRect();
			if (r.width === 0 || r.height === 0) continue;
			if (!img.complete || img.naturalWidth === 0) {
				problems.push(`Broken image: ${img.getAttribute('src') || img.alt || '<unnamed>'}`);
			}
		}

		const openDialog = document.querySelector<HTMLDialogElement>('dialog[open]');
		if (openDialog) {
			const dr = openDialog.getBoundingClientRect();
			if (dr.left < -1 || dr.right > vw + 1 || dr.top < -1 || dr.bottom > vh + 1) {
				problems.push(
					`Open dialog overflows viewport (${vw}x${vh}): rect=[${Math.round(dr.left)},${Math.round(dr.top)},${Math.round(dr.right)},${Math.round(dr.bottom)}]`,
				);
			}
			if (openDialog.scrollWidth > openDialog.clientWidth + 2) {
				problems.push(
					`Open dialog has internal horizontal overflow: ${openDialog.scrollWidth} > ${openDialog.clientWidth}`,
				);
			}
		}

		const describe = (el: Element) => {
			const tag = el.tagName.toLowerCase();
			const label =
				el.getAttribute('aria-label') ||
				(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) ||
				el.getAttribute('href') ||
				el.className;
			return `${tag}[${label}]`;
		};

		const hasHorizontalScroller = (el: Element) => {
			let cur = el.parentElement;
			while (cur && cur !== document.body) {
				const ox = getComputedStyle(cur).overflowX;
				if ((ox === 'auto' || ox === 'scroll') && cur.scrollWidth > cur.clientWidth + 1) {
					const cr = cur.getBoundingClientRect();
					return cr.left >= -1 && cr.right <= vw + 1;
				}
				cur = cur.parentElement;
			}
			return false;
		};

		const isHiddenOrInert = (el: Element) => {
			if (el.closest('[inert], [aria-hidden="true"], [hidden], .sr-only')) return true;
			const closedDetails = el.closest('details:not([open])');
			if (closedDetails && !el.closest('summary')) return true;
			let cur: Element | null = el;
			while (cur && cur !== document.documentElement) {
				const st = getComputedStyle(cur);
				if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) {
					return true;
				}
				cur = cur.parentElement;
			}
			return false;
		};

		const isClippedInvisible = (el: Element, r: DOMRect) => {
			let cur = el.parentElement;
			while (cur && cur !== document.body) {
				const st = getComputedStyle(cur);
				if (
					st.overflowX === 'hidden' ||
					st.overflowX === 'clip' ||
					st.overflowY === 'hidden' ||
					st.overflowY === 'clip'
				) {
					const cr = cur.getBoundingClientRect();
					const overlapW = Math.min(r.right, cr.right) - Math.max(r.left, cr.left);
					const overlapH = Math.min(r.bottom, cr.bottom) - Math.max(r.top, cr.top);
					if (overlapW <= 1 || overlapH <= 1) return true;
				}
				cur = cur.parentElement;
			}
			return false;
		};

		const root: ParentNode = openDialog ?? document;
		const controls = root.querySelectorAll<HTMLElement>(
			'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), summary',
		);

		const hasMapSheet = Boolean(document.querySelector('[data-map-sheet]'));
		for (const el of controls) {
			if (isHiddenOrInert(el)) continue;
			// Skip MapLibre's internal hidden/compact attribution controls.
			if (el.closest('.maplibregl-ctrl')) continue;
			// Map canvas pins naturally slide behind floating bottom sheets when a sheet is open.
			if (hasMapSheet && el.classList.contains('tqp-bus-marker')) continue;
			const r = el.getBoundingClientRect();
			if (r.width <= 0 || r.height <= 0) {
				problems.push(`Zero-size interactive element: ${describe(el)}`);
				continue;
			}
			if (isClippedInvisible(el, r)) {
				problems.push(`Clipped invisible interactive element: ${describe(el)}`);
				continue;
			}
			const inHScroll = hasHorizontalScroller(el);
			if (!inHScroll && (r.left < -1 || r.right > vw + 1)) {
				problems.push(
					`Element overflows viewport horizontally (${vw}px): ${describe(el)} left=${Math.round(r.left)} right=${Math.round(r.right)}`,
				);
			}

			// Hit-test elements fully visible inside the current viewport to catch overlays/z-index bugs.
			if (
				!inHScroll &&
				r.width >= 8 &&
				r.height >= 8 &&
				r.left >= 1 &&
				r.right <= vw - 1 &&
				r.top >= 1 &&
				r.bottom <= vh - 1
			) {
				const cx = r.left + r.width / 2;
				const cy = r.top + r.height / 2;
				const hit = document.elementFromPoint(cx, cy);
				if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
					problems.push(
						`Obscured interactive element: ${describe(el)} covered at (${Math.round(cx)},${Math.round(cy)}) by ${describe(hit)}`,
					);
				}
			}
		}

		return problems;
	}, Boolean(opts?.checkVerticalFit));

	expect(issues, `Layout/UI issues on ${contextLabel}`).toEqual([]);
}

async function stubMapTiles(page: Page) {
	await page.route('https://tiles.openfreemap.org/**', async (route) => {
		const url = route.request().url();
		if (url.includes('/styles/')) {
			await route.fulfill({ json: MINIMAL_MAP_STYLE });
		} else {
			await route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: '' });
		}
	});
}

test('all routes render with zero overflow, broken assets, or obscured controls across viewports', async ({
	page,
}) => {
	const routes = [
		{ path: '/', allowStatus: [] as number[] },
		{ path: '/autobus', allowStatus: [] as number[] },
		{ path: '/treni', allowStatus: [] as number[] },
		{ path: '/90001', allowStatus: [] as number[] },
		{ path: '/treni/trentofs', allowStatus: [] as number[] },
		{ path: '/treni/trentofs/arrivi', allowStatus: [] as number[] },
		{ path: '/aiuto', allowStatus: [] as number[] },
		{ path: '/info', allowStatus: [] as number[] },
		{ path: '/treni/mezzocorona/nonexistent', allowStatus: [404] },
	];

	for (const vp of VIEWPORTS) {
		await page.setViewportSize({ width: vp.width, height: vp.height });
		for (const entry of routes) {
			const health = trackHealth(page);
			await page.goto(entry.path);
			await page.waitForLoadState('networkidle');
			await auditLayout(page, `${entry.path} @ ${vp.name} (${vp.width}x${vp.height})`);
			health.assertClean({ allowStatus: entry.allowStatus });
		}
	}
});

test('homepage edit mode and all dialogs stay within bounds and interactive at narrow and mobile widths', async ({
	page,
}) => {
	const health = trackHealth(page);
	for (const vp of VIEWPORTS.slice(0, 2)) {
		await page.setViewportSize({ width: vp.width, height: vp.height });
		await page.goto('/');
		await auditLayout(page, `/ default @ ${vp.name}`);

		// Edit mode
		await page.getByRole('button', { name: 'Modifica' }).click();
		await auditLayout(page, `/ edit mode @ ${vp.name}`);

		// Style dialog
		await page.getByRole('button', { name: 'Icona e colore Piazza Dante Treno' }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await auditLayout(page, `/ style dialog @ ${vp.name}`);
		await page.getByRole('button', { name: 'Fatto' }).click();

		// Rename dialog
		await page.getByRole('button', { name: 'Rinomina Piazza Dante Treno' }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await auditLayout(page, `/ rename dialog @ ${vp.name}`);
		await page.getByRole('dialog').getByRole('button', { name: 'Chiudi' }).click();

		// Delete confirmation dialog
		await page.getByRole('button', { name: 'Rimuovi Piazza Dante Treno' }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await auditLayout(page, `/ delete dialog @ ${vp.name}`);
		await page.getByRole('dialog').getByRole('button', { name: 'Annulla' }).click();

		// Exit edit mode and inspect picker dialog + all filter/sort controls
		await page.getByRole('button', { name: 'Fine', exact: true }).click();
		await page.getByRole('button', { name: 'Aggiungi fermata' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();
		await auditLayout(page, `/ picker dialog initial @ ${vp.name}`);

		await dialog.getByLabel('Ordina per').selectOption('code');
		await dialog.getByRole('button', { name: 'Inverti ordine' }).click();
		await dialog.getByRole('button', { name: 'Preferiti', exact: true }).click();
		await dialog.getByRole('button', { name: 'Nuove', exact: true }).click();
		await auditLayout(page, `/ picker dialog filtered @ ${vp.name}`);

		await dialog.getByRole('button', { name: 'Chiudi' }).click();
	}
	health.assertClean();
});

test('directory tabs, filters, and board expanded states have clean layout and interactions', async ({
	page,
}) => {
	const health = trackHealth(page);
	await page.setViewportSize({ width: 320, height: 568 });

	// Bus directory tabs + filter clear
	await page.goto('/autobus');
	for (const tabName of ['Più vicine', 'Più usate', 'Cerca', 'Preferiti']) {
		await page.getByRole('button', { name: tabName, exact: true }).click();
		await auditLayout(page, `/autobus tab "${tabName}" @ 320px`);
	}
	await page.getByRole('button', { name: 'Cerca', exact: true }).click();
	const clearBtn = page.getByRole('button', { name: 'Rimuovi filtri' });
	await expect(clearBtn).toBeDisabled();
	await page.getByRole('searchbox').fill('Stazione');
	await expect(clearBtn).toBeEnabled();
	await auditLayout(page, '/autobus search active @ 320px');
	await clearBtn.click();
	await expect(page.getByRole('searchbox')).toHaveValue('');
	await expect(clearBtn).toBeDisabled();

	// Multi-line bus board filter + trip detail expansion + unknown ?linea= chip
	await page.goto('/90001');
	const snapshot = await (await page.request.get('/api/stops/90001')).json();
	const baseTrip = snapshot.details.directions[0].trips[0];
	snapshot.details.lastUpdatedAt = new Date().toISOString();
	snapshot.details.directions = [
		{
			name: 'Direzione Povo',
			trips: [
				{ ...baseTrip, id: 't5', routeName: '5', routeColor: '#123456', destination: 'Povo' },
				{ ...baseTrip, id: 't3', routeName: '3', routeColor: '#dc2626', destination: 'Cortesano' },
			],
		},
	];
	await page.route('**/api/stops/90001', (route) => route.fulfill({ json: snapshot }));
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

	const lineGroup = page.getByRole('group', { name: 'Filtra per linea autobus' });
	await expect(lineGroup.getByRole('button', { name: '3', exact: true })).toBeVisible();
	await expect(lineGroup.getByRole('button', { name: '5', exact: true })).toBeVisible();
	await auditLayout(page, '/90001 multi-line filter @ 320px');

	await lineGroup.getByRole('button', { name: '3', exact: true }).click();
	await expect(page.getByRole('button', { name: /Cortesano/ })).toBeVisible();
	await expect(page.getByRole('button', { name: /Povo/ })).toHaveCount(0);
	await page.getByRole('button', { name: /Cortesano/ }).click();
	await expect(page.getByText('La tua fermata', { exact: true })).toBeVisible();
	await page.locator('footer summary').click();
	await auditLayout(page, '/90001 expanded trip + legend @ 320px');

	// Clear line filter
	await lineGroup.getByRole('button', { name: '3', exact: true }).click();
	await expect(page.getByRole('button', { name: /Povo/ })).toBeVisible();

	// Unknown ?linea= query shows clearable chip
	await page.goto('/90001?linea=99');
	const unknownChip = page.getByRole('button', { name: 'Linea 99 ×' });
	await expect(unknownChip).toBeVisible();
	await auditLayout(page, '/90001?linea=99 @ 320px');
	await unknownChip.click();
	await expect(page.getByRole('button', { name: /Povo/ })).toBeVisible();

	// Train board detail expansion + legend
	await page.goto('/treni/trentofs');
	await page.getByRole('button', { name: /Bolzano/ }).click();
	await page.locator('footer summary').click();
	await auditLayout(page, '/treni/trentofs expanded @ 320px');

	health.assertClean();
});

test('map UI flow: worker loads, bus pins stay anchored on zoom, sheets do not overlap, and ?linea= carries to board', async ({
	page,
}) => {
	const health = trackHealth(page);
	await stubMapTiles(page);

	let workerLoaded = false;
	page.on('response', (res) => {
		if (res.url().includes('maplibre-gl-worker') && res.status() === 200) workerLoaded = true;
	});

	// Mock 2 live vehicles on line 5 and 5 upcoming departures on stop 90001.
	const now = Date.now();
	await page.route('**/api/routes/5', (route) =>
		route.fulfill({
			json: {
				routeId: 5,
				paths: [
					[
						[11.12, 46.07],
						[11.124, 46.073],
					],
				],
				vehicles: [
					{
						id: 'v1',
						vehicleId: '501',
						headsign: 'Povo',
						delay: 2,
						lastUpdatedAt: now - 15_000,
						stale: false,
						fromStop: 'Stazione FS',
						toStop: 'Piazza Venezia',
						stopSequence: 4,
						totalStops: 10,
						lat: 46.0715,
						lng: 11.1195,
						bearing: 45,
					},
					{
						id: 'v2',
						vehicleId: '502',
						headsign: 'Stazione FS',
						delay: 0,
						lastUpdatedAt: now - 20_000,
						stale: false,
						fromStop: 'Povo',
						toStop: 'Mesiano',
						stopSequence: 7,
						totalStops: 10,
						lat: 46.0725,
						lng: 11.1215,
						bearing: 210,
					},
				],
				nextDeparture: null,
				updatedAt: now,
				stale: false,
			},
		}),
	);

	for (const vp of VIEWPORTS) {
		await page.setViewportSize({ width: vp.width, height: vp.height });
		await page.goto('/mappa');
		await expect(page.locator('.maplibregl-canvas')).toBeVisible();
		await expect.poll(() => workerLoaded).toBe(true);
		await auditLayout(page, `/mappa initial @ ${vp.name}`, { checkVerticalFit: true });

		// Mode filter toggles bus line strip visibility
		const lineStrip = page.getByRole('group', { name: 'Filtra per linea autobus' });
		await expect(lineStrip).toBeVisible();
		await page.getByRole('button', { name: 'Treni', exact: true }).click();
		await expect(lineStrip).toHaveCount(0);
		await page.getByRole('button', { name: 'Autobus', exact: true }).click();
		await expect(lineStrip).toBeVisible();
	}

	// Detailed interaction & geometry checks at narrow mobile (320x568)
	await page.setViewportSize({ width: 320, height: 568 });
	await page.goto('/mappa');
	await expect(page.locator('.maplibregl-canvas')).toBeVisible();

	// Select line 5 -> live bus markers & progress bar render
	await page
		.getByRole('group', { name: 'Filtra per linea autobus' })
		.getByRole('button', { name: '5', exact: true })
		.click();

	const markers = page.locator('.tqp-bus-marker');
	await expect(markers).toHaveCount(2);

	// Regression guard: markers must keep position:absolute (never stack in normal flow)
	const positions = await markers.evaluateAll((els) =>
		els.map((el) => getComputedStyle(el).position),
	);
	expect(positions).toEqual(['absolute', 'absolute']);

	const beforeZoom = await markers.evaluateAll((els) =>
		els.map((el) => {
			const r = el.getBoundingClientRect();
			return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
		}),
	);
	// Distance between the two markers must grow when zooming in (proves markers track map coords)
	const canvasBox = (await page.locator('.maplibregl-canvas').boundingBox())!;
	await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
	await page.mouse.wheel(0, -300);
	await page.waitForTimeout(350);
	const afterZoom = await markers.evaluateAll((els) =>
		els.map((el) => {
			const r = el.getBoundingClientRect();
			return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
		}),
	);
	const dist = (pts: { x: number; y: number }[]) =>
		Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
	expect(dist(afterZoom)).toBeGreaterThan(dist(beforeZoom));

	await auditLayout(page, '/mappa line 5 selected @ 320px', { checkVerticalFit: true });

	// Tap first live bus marker -> bus sheet opens, no overlap with locate button or top bar
	await markers.first().click();
	const busSheetClose = page.getByRole('button', { name: 'Chiudi dettagli autobus' });
	await expect(busSheetClose).toBeVisible();
	await expect(markers.first()).toHaveAttribute('data-selected', '1');

	const locateBox = (await page
		.getByRole('button', { name: 'Centra sulla mia posizione' })
		.boundingBox())!;
	const sheetBox = (await page.locator('[data-map-sheet]').boundingBox())!;
	expect(locateBox.y + locateBox.height).toBeLessThanOrEqual(sheetBox.y + 1);
	await auditLayout(page, '/mappa bus sheet open @ 320px', { checkVerticalFit: true });
	await busSheetClose.click();
	await expect(busSheetClose).toHaveCount(0);

	// Mock 5 departures for stop preview sheet and tap a bus stop on the map
	const stopResp = await (await page.request.get('/api/stops/stazione')).json();
	const trip0 = stopResp.details.directions[0].trips[0];
	stopResp.details.directions = [
		{
			name: 'Direzione Povo',
			trips: Array.from({ length: 5 }, (_, i) => ({
				...trip0,
				id: `preview-${i}`,
				destination: `Povo ${i + 1}`,
				minutes: 3 + i * 5,
				expectedTime: `12:${String(10 + i * 5).padStart(2, '0')}`,
				userStopSequenceNumber: 5,
				currentStopSequenceNumber: Math.max(1, 4 - i),
			})),
		},
	];
	await page.route('**/api/stops/*', (route) => route.fulfill({ json: stopResp }));

	// Return home to reset saved camera before opening fresh /mappa at 390x844 so stop [11.12, 46.07] sits at zoom 14.5
	await page.getByRole('link', { name: 'Torna a Le mie fermate' }).click();
	await expect(page).toHaveURL('/');
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/mappa');
	await expect(page.locator('.maplibregl-canvas')).toBeVisible();
	await page
		.getByRole('group', { name: 'Filtra per linea autobus' })
		.getByRole('button', { name: '5', exact: true })
		.click();
	await expect(markers).toHaveCount(2);

	// Wait a moment for stops GeoJSON source/layer to render, then click stop (11.12, 46.07)
	// relative to initial map center (11.119511, 46.071756) at zoom 14.5 (512px world tiles).
	await page.waitForTimeout(250);
	const world = 512 * 2 ** 14.5;
	const dx = ((11.12 - 11.119511) / 360) * world;
	const dy = (-((46.07 - 46.071756) / 360) * world) / Math.cos((46.071 * Math.PI) / 180);
	const box390 = (await page.locator('.maplibregl-canvas').boundingBox())!;
	await page.mouse.click(box390.x + box390.width / 2 + dx, box390.y + box390.height / 2 + dy);

	const stopSheetClose = page.getByRole('button', { name: 'Chiudi dettagli fermata' });
	await expect(stopSheetClose).toBeVisible();
	await expect(page.getByRole('button', { name: /Povo 1/ })).toBeVisible();
	await expect(page.getByRole('button', { name: /Povo 4/ })).toBeVisible();
	await expect(page.getByRole('button', { name: /Povo 5/ })).toBeDisabled();
	await expect(page.locator('.fade-fifth')).toHaveCount(1);

	// Tap 2nd departure row to switch top progress bar, verify no sheet/button overlap
	await page.getByRole('button', { name: /Povo 2/ }).click();
	const stopLocateBox = (await page
		.getByRole('button', { name: 'Centra sulla mia posizione' })
		.boundingBox())!;
	const stopSheetBox = (await page.locator('[data-map-sheet]').boundingBox())!;
	expect(stopLocateBox.y + stopLocateBox.height).toBeLessThanOrEqual(stopSheetBox.y + 1);
	await auditLayout(page, '/mappa stop sheet open @ 390px', { checkVerticalFit: true });

	// Also verify stop sheet + locate button + top HUD stay non-overlapping at narrow 320x568
	await page.setViewportSize({ width: 320, height: 568 });
	const topHudBottom = await page
		.locator('[data-map-bar]')
		.last()
		.boundingBox()
		.then((b) => (b ? b.y + b.height : 0));
	const narrowLocate = (await page
		.getByRole('button', { name: 'Centra sulla mia posizione' })
		.boundingBox())!;
	const narrowSheet = (await page.locator('[data-map-sheet]').boundingBox())!;
	expect(topHudBottom).toBeLessThanOrEqual(narrowLocate.y + 1);
	expect(narrowLocate.y + narrowLocate.height).toBeLessThanOrEqual(narrowSheet.y + 1);
	await auditLayout(page, '/mappa stop sheet open @ 320px', { checkVerticalFit: true });

	// Click "Vedi orari" -> carries ?linea=5 AND shows contextual "Mappa" back link
	await page.getByRole('link', { name: 'Vedi orari' }).click();
	await expect(page).toHaveURL(/\?linea=5$/);
	await expect(page.getByRole('link', { name: 'Le mie fermate', exact: true })).toHaveCount(0);
	const backToMap = page.getByRole('link', { name: 'Mappa', exact: true }).first();
	await expect(backToMap).toHaveAttribute('href', '/mappa');
	await expect(
		page
			.getByRole('group', { name: 'Filtra per linea autobus' })
			.getByRole('button', { name: '5', exact: true }),
	).toHaveAttribute('aria-pressed', 'true');
	await auditLayout(page, '/<stop>?linea=5 from map @ 320px');

	// Back to map restores active line 5 + open stop sheet
	await backToMap.click();
	await expect(page).toHaveURL('/mappa');
	await expect(
		page
			.getByRole('group', { name: 'Filtra per linea autobus' })
			.getByRole('button', { name: '5', exact: true }),
	).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('button', { name: 'Chiudi dettagli fermata' })).toBeVisible();

	// Exiting to home clears saved map state
	await page.getByRole('link', { name: 'Torna a Le mie fermate' }).click();
	await expect(page).toHaveURL('/');

	health.assertClean();
});

test('map Vai a mode: grouped UNI & Stazione FS picker, arrival ranking, non-overlap, and board handoff', async ({
	page,
}) => {
	const health = trackHealth(page);
	await stubMapTiles(page);

	const now = Date.now();
	await page.route('**/api/go/povo*', (route) =>
		route.fulfill({
			json: {
				hub: {
					id: 'povo',
					name: 'Povo · Polo Fabio Ferrari',
					shortName: 'Povo',
					subtitle: 'DISI, Fisica, Matematica, CIBIO',
					kind: 'uni',
					lat: 46.06713,
					lng: 11.15051,
					stopIds: ['bus:90001'],
					stops: [
						{
							id: 'bus:90001',
							code: '90001',
							slug: '90001',
							name: 'Povo Polo Scientifico Est',
							lat: 46.06713,
							lng: 11.15051,
							distanceM: 17,
							walkMinutes: 0,
						},
					],
				},
				origin: { lat: 46.07176, lng: 11.11951 },
				boardStops: [
					{
						id: 'bus:20125',
						code: '20125',
						slug: 'stazione',
						name: 'Stazione FS',
						lat: 46.07,
						lng: 11.12,
						distanceM: 160,
						walkMinutes: 2,
						rank: 1,
						bestArrivalTime: '14:28',
						bestLine: '5',
						bestColor: '#123456',
					},
				],
				options: [
					{
						id: 'opt-1',
						routeId: 5,
						routeName: '5',
						routeColor: '#123456',
						destination: 'Povo',
						boardStop: {
							id: 'bus:20125',
							code: '20125',
							slug: 'stazione',
							name: 'Stazione FS',
							lat: 46.07,
							lng: 11.12,
							distanceM: 160,
							walkMinutes: 2,
						},
						dropStop: {
							id: 'bus:90001',
							code: '90001',
							slug: '90001',
							name: 'Povo Polo Scientifico Est',
							lat: 46.06713,
							lng: 11.15051,
							distanceM: 17,
							walkMinutes: 0,
						},
						departureMinutes: 4,
						departureTime: '14:16',
						arrivalAtStopTime: '14:28',
						arrivalTime: '14:28',
						arrivalAtHubMs: now + 960_000,
						totalMinutes: 16,
						rideMinutes: 12,
						delay: 0,
						live: true,
						stale: false,
						path: [
							[11.12, 46.07],
							[11.15051, 46.06713],
						],
					},
					{
						id: 'opt-2',
						routeId: 5,
						routeName: '5',
						routeColor: '#123456',
						destination: 'Povo',
						boardStop: {
							id: 'bus:20125',
							code: '20125',
							slug: 'stazione',
							name: 'Stazione FS',
							lat: 46.07,
							lng: 11.12,
							distanceM: 160,
							walkMinutes: 2,
						},
						dropStop: {
							id: 'bus:90001',
							code: '90001',
							slug: '90001',
							name: 'Povo Sommarive',
							lat: 46.06549,
							lng: 11.1504,
							distanceM: 190,
							walkMinutes: 3,
						},
						departureMinutes: 9,
						departureTime: '14:21',
						arrivalAtStopTime: '14:32',
						arrivalTime: '14:35',
						arrivalAtHubMs: now + 1_380_000,
						totalMinutes: 23,
						rideMinutes: 11,
						delay: null,
						live: false,
						stale: false,
						path: [
							[11.12, 46.07],
							[11.1504, 46.06549],
						],
					},
				],
				updatedAt: now,
			},
		}),
	);

	for (const vp of VIEWPORTS.slice(0, 2)) {
		if (vp.name !== 'narrow') {
			await page.getByRole('link', { name: 'Torna a Le mie fermate' }).click();
			await expect(page).toHaveURL('/');
		}
		await page.setViewportSize({ width: vp.width, height: vp.height });
		await page.goto('/mappa');
		await expect(page.locator('.maplibregl-canvas')).toBeVisible();

		// Enter "Vai a" mode -> compact 2-col quick destination picker appears
		await page.getByRole('button', { name: 'Vai a', exact: true }).click();
		await expect(page.getByRole('button', { name: 'Stazione FS', exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Povo', exact: true })).toBeVisible();
		await auditLayout(page, `/mappa Vai a picker @ ${vp.name}`, { checkVerticalFit: true });

		// Select Povo -> ranked arrival sheet opens with no overlap
		await page.getByRole('button', { name: 'Povo', exact: true }).click();
		await expect(page.getByText('Migliori bus per Povo', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: /14:28/ })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await expect(page.getByRole('button', { name: /14:35/ })).toBeVisible();

		const locateBox = (await page
			.getByRole('button', { name: 'Centra sulla mia posizione' })
			.boundingBox())!;
		const sheetBox = (await page.locator('[data-map-sheet]').boundingBox())!;
		expect(locateBox.y + locateBox.height).toBeLessThanOrEqual(sheetBox.y + 1);
		await auditLayout(page, `/mappa Vai a Povo ranked @ ${vp.name}`, { checkVerticalFit: true });

		// Select 2nd option -> aria-pressed switches
		await page.getByRole('button', { name: /14:35/ }).click();
		await expect(page.getByRole('button', { name: /14:35/ })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
	}

	// CTA hands off to boarding stop with ?linea=5 and contextual Mappa back link
	await page.getByRole('link', { name: /Orari Stazione FS \(Linea 5\)/ }).click();
	await expect(page).toHaveURL(/\/stazione\?linea=5$/);
	await expect(page.getByRole('link', { name: 'Mappa', exact: true }).first()).toHaveAttribute(
		'href',
		'/mappa',
	);

	// Browser Back preserves Vai a destination (Povo) and the 2nd selected bus option
	await page.goBack();
	await expect(page).toHaveURL('/mappa');
	await expect(page.getByRole('button', { name: /14:35/ })).toHaveAttribute('aria-pressed', 'true');

	// Return home to clear saved map state, then verify fresh /mappa and map search
	await page.getByRole('link', { name: 'Torna a Le mie fermate' }).click();
	await expect(page).toHaveURL('/');

	// Map search: open, filter stop by code, select stop sheet, then search hub -> Vai a
	await page.goto('/mappa');
	await expect(page.locator('.maplibregl-canvas')).toBeVisible();
	await page.setViewportSize({ width: 320, height: 568 });
	await page.getByRole('button', { name: 'Cerca sulla mappa' }).click();
	const searchBox = page.getByRole('searchbox', { name: 'Cerca fermata, stazione o sede' });
	await expect(searchBox).toBeFocused();
	await searchBox.fill('90001');
	await auditLayout(page, '/mappa search results @ 320px', { checkVerticalFit: true });
	await page
		.getByRole('listbox')
		.getByRole('button', { name: /Stazione Test/ })
		.click();
	await expect(page.getByRole('button', { name: 'Chiudi dettagli fermata' })).toBeVisible();

	await page.getByRole('button', { name: 'Cerca sulla mappa' }).click();
	await searchBox.fill('povo');
	await page
		.getByRole('listbox')
		.getByRole('button', { name: /Povo · Polo Fabio Ferrari/ })
		.click();
	await expect(page.getByText('Migliori bus per Povo', { exact: true })).toBeVisible();
	await auditLayout(page, '/mappa search hub -> Vai a @ 320px', { checkVerticalFit: true });

	health.assertClean();
});

test('footer navigation links resolve without errors or layout overflow', async ({ page }) => {
	const health = trackHealth(page);
	await stubMapTiles(page);
	await page.setViewportSize({ width: 320, height: 568 });
	await page.goto('/90001');
	const footerLinks = page.getByRole('navigation', { name: 'Elenchi e informazioni' }).locator('a');
	const hrefs = await footerLinks.evaluateAll((els) =>
		els.map((el) => el.getAttribute('href')!).filter(Boolean),
	);
	expect(hrefs.length).toBeGreaterThanOrEqual(4);
	for (const href of hrefs) {
		await page.goto(href);
		await page.waitForLoadState('networkidle');
		await auditLayout(page, `footer link ${href} @ 320px`, {
			checkVerticalFit: href === '/mappa',
		});
	}
	health.assertClean();
});
