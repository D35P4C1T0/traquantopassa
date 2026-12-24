import { test, expect } from '@playwright/test';

test('favorites persist without navigating and keyboard opens trip', async ({ page }) => {
	await page.goto('/autobus');
	await page.getByRole('button', { name: 'Aggiungi ai preferiti' }).first().click();
	await expect(page).toHaveURL('/autobus');
	await page.reload();
	await expect(page.getByRole('button', { name: 'Rimuovi dai preferiti' })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	await page.goto('/90001');
	const trip = page.getByRole('button', { name: /Povo/ });
	await trip.focus();
	const before = await trip.boundingBox();
	await page.keyboard.press('Space');
	await expect(trip).toHaveAttribute('aria-expanded', 'true');
	await expect(page.getByText('La tua fermata', { exact: true })).toBeVisible();
	expect(await trip.boundingBox()).toEqual(before);
	await page.screenshot({
		path: 'test-results/bus-mobile.png',
		fullPage: true,
		animations: 'disabled',
	});
});

test('corrupt storage and denied geolocation remain usable', async ({ page, context }) => {
	await context.clearPermissions();
	await page.addInitScript(() => {
		localStorage.setItem('tqp_stops_favorites', '{broken');
		localStorage.setItem('tqp_stops_default_tab', 'invalid');
		Object.defineProperty(navigator, 'geolocation', {
			value: {
				getCurrentPosition: (_success: unknown, error: (value: unknown) => void) =>
					error({ code: 1 }),
			},
		});
	});

	await page.goto('/autobus');
	await page.getByRole('button', { name: /Consenti accesso/ }).click();
	await expect(page.getByRole('button', { name: /Consenti accesso/ })).toBeVisible();
	await expect(page.getByRole('status')).toContainText('Posizione non disponibile');
	await page.screenshot({ path: 'test-results/directory-mobile.png' });
	await page.getByRole('button', { name: /Cerca/ }).click();
	await page.getByRole('searchbox').fill('Stazione');
	await expect(page.getByRole('link', { name: /Stazione Test/ })).toBeVisible();
});

test('train arrivals, favorites and reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/treni/trentofs/arrivi');
	await expect(page.getByRole('button', { name: /Bolzano/ })).toBeVisible();
	await page.getByRole('button', { name: 'Aggiungi ai preferiti' }).click();
	await page.reload();
	await expect(page.getByRole('button', { name: 'Rimuovi dai preferiti' })).toBeVisible();
	await expect(page.locator('main .live-signal')).toHaveCSS('animation-name', 'none');
	await page.screenshot({ path: 'test-results/train-mobile.png', fullPage: true });
});

test('hidden tabs pause polling and visible tabs refresh immediately', async ({ page }) => {
	await page.clock.install();
	await page.goto('/90001');
	await expect(page.getByRole('button', { name: /Povo/ })).toBeVisible();
	let polls = 0;
	page.on('request', (request) => {
		if (request.url().includes('/api/stops/')) polls++;
	});
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
		document.dispatchEvent(new Event('visibilitychange'));
	});
	await page.clock.fastForward(31_000);
	expect(polls).toBe(0);
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
		document.dispatchEvent(new Event('visibilitychange'));
	});
	await expect.poll(() => polls).toBe(1);
});

test('failed polling preserves board, hides expired predictions, and recovers', async ({
	page,
}) => {
	await page.clock.install();
	await page.goto('/90001');
	await expect(page.getByRole('button', { name: /Povo/ })).toBeVisible();
	const snapshot = await (await page.request.get('/api/stops/90001')).json();
	await page.route('**/api/stops/*', (route) =>
		route.fulfill({ status: 503, body: 'Unavailable' }),
	);
	await page.clock.fastForward(31_000);
	await expect(page.getByText(/Aggiornamento non disponibile/)).toBeVisible();
	await page.screenshot({ path: 'test-results/notice-mobile.png' });
	await expect(page.getByRole('button', { name: /Povo/ })).toBeVisible();
	await page.clock.fastForward(100_000);
	await expect(page.getByText(/Dati troppo vecchi/)).toBeVisible();
	await expect(page.getByRole('status')).toHaveCount(1);
	await expect(page.getByRole('button', { name: /Povo/ })).not.toBeVisible();
	await page.unroute('**/api/stops/*');
	await page.route('**/api/stops/*', async (route) => {
		snapshot.details.lastUpdatedAt = await page.evaluate(() => new Date().toISOString());
		await route.fulfill({ json: snapshot });
	});
	await page.clock.fastForward(31_000);
	await expect(page.getByRole('button', { name: /Povo/ })).toBeVisible();
	await expect(page.getByText(/Dati troppo vecchi/)).not.toBeVisible();
});

test('directions expand independently and position age updates between polls', async ({ page }) => {
	await page.clock.install();
	await page.goto('/90001');
	const snapshot = await (await page.request.get('/api/stops/90001')).json();
	const now = await page.evaluate(() => Date.now());
	const original = snapshot.details.directions[0].trips[0];
	snapshot.details.lastUpdatedAt = new Date(now).toISOString();
	snapshot.details.directions = ['Nord', 'Sud'].map((name, direction) => ({
		name,
		trips: Array.from({ length: 7 }, (_, i) => ({
			...original,
			id: `${direction}-${i}`,
			destination: `${name} ${i + 1}`,
			vehicleId: '1234',
			lastUpdatedTimestamp: now - 299_000,
			isOutdated: false,
			currentStopSequenceNumber: i === 0 ? -1 : original.stopTimes.length,
		})),
	}));
	await page.route('**/api/stops/*', (route) => route.fulfill({ json: snapshot }));
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	await expect(page.getByRole('button', { name: /Nord 1/ })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Mostra altri 2' })).toHaveCount(2);
	await page.getByRole('button', { name: 'Mostra altri 2' }).first().click();
	await expect(page.getByRole('button', { name: /Nord 7/ })).toBeVisible();
	await expect(page.getByRole('button', { name: /Sud 7/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: /Nord 1/ })).toContainText(
		'sulla corsa precedente',
	);
	await expect(page.getByRole('button', { name: /Nord 2/ })).toContainText('corsa terminata');
	const trip = page.getByRole('button', { name: /Nord 1/ });
	await trip.click();
	await expect(page.getByText('Bus 1234', { exact: true })).toBeVisible();
	await expect(page.getByText('ultima posizione 4 minuti fa', { exact: true })).toBeVisible();
	const second = page.getByRole('button', { name: /Nord 2/ });
	const before = await second.boundingBox();
	await second.click();
	await expect(second).toHaveAttribute('aria-expanded', 'true');
	expect(await second.boundingBox()).toEqual(before);
	await expect(trip.locator('.bg-sky-400')).toHaveCount(1);
	await page.clock.fastForward(10_000);
	await expect(page.getByText('aggiornato 10 secondi fa', { exact: true })).toBeVisible();
	await expect(page.getByText('ultima posizione 5 minuti fa', { exact: true })).toHaveCount(2);
	await expect(trip.locator('.bg-amber-400')).toHaveCount(1);
});

test('personal stops survive reload and sync across tabs', async ({ page, context }) => {
	await page.goto('/');
	const links = page.locator('main a');
	await expect(links).toHaveText(['Treno Piazza Dante', 'Bus Piazza Dante', 'Treno Mezzocorona']);
	await expect(links.nth(0)).toHaveAttribute('href', '/treni/trentofs');
	await expect(links.nth(1)).toHaveAttribute('href', '/stazione');
	await expect(links.nth(2)).toHaveAttribute('href', '/treni/mezzocorona');
	await page.screenshot({ path: 'test-results/home-mobile.png' });
	const other = await context.newPage();
	await other.goto('/');
	await page.getByText('Aggiungi fermata', { exact: true }).first().click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('button', { name: /Piazza Dante/ }).first()).toBeDisabled();
	const search = dialog.getByRole('searchbox');
	const box = await search.boundingBox();
	await search.fill('xyzxyz');
	await expect(dialog.getByRole('status')).toBeVisible();
	expect(await search.boundingBox()).toEqual(box);
	await search.fill('90001');
	expect(await search.boundingBox()).toEqual(box);
	await dialog.getByRole('button', { name: /Stazione Test/ }).click();
	await expect(other.locator('main a')).toHaveCount(4);
	await other.getByRole('button', { name: 'Modifica' }).click();
	const dragUp = other.getByRole('button', { name: 'Riordina Stazione Test Bus' });
	const dragUpBox = (await dragUp.boundingBox())!;
	const prevBox = (await other
		.getByRole('button', { name: 'Riordina Mezzocorona Treno' })
		.boundingBox())!;
	await other.mouse.move(dragUpBox.x + dragUpBox.width / 2, dragUpBox.y + dragUpBox.height / 2);
	await other.mouse.down();
	await other.mouse.move(prevBox.x + prevBox.width / 2, prevBox.y + 4, { steps: 6 });
	await other.mouse.up();
	await other.getByRole('button', { name: 'Rimuovi Piazza Dante Bus' }).click();
	await other.getByRole('dialog').getByRole('button', { name: 'Annulla' }).click();
	await expect(links).toHaveCount(4);
	await other.getByRole('button', { name: 'Rimuovi Piazza Dante Bus' }).click();
	await other.getByRole('dialog').getByRole('button', { name: 'Rimuovi' }).click();
	await expect(links).toHaveText(['Treno Piazza Dante', 'Bus Stazione Test', 'Treno Mezzocorona']);
	await page.reload();
	await expect(links.nth(1)).toHaveAttribute('href', '/90001');
	await links.nth(1).click();
	await page.getByRole('link', { name: 'Le mie fermate' }).click();
	await expect(links).toHaveCount(3);
});

test('empty layout persists and can be rebuilt from the station list', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Modifica' }).click();
	for (let i = 0; i < 3; i++) {
		await page
			.getByRole('button', { name: /Rimuovi/ })
			.first()
			.click();
		await page.getByRole('dialog').getByRole('button', { name: 'Rimuovi' }).click();
	}
	await page.reload();
	await expect(page.getByText(/Aggiungi una fermata/)).toBeVisible();
	await page.getByRole('button', { name: 'Aggiungi fermata' }).click();
	await page.getByRole('searchbox').fill('bolzano');
	await page.getByRole('button', { name: /Bolzano/ }).click();
	await expect(page.locator('main a')).toHaveAttribute('href', '/treni/bolzano');
});

test('directories retain independent filters, rankings and favorites', async ({ page }) => {
	await page.goto('/autobus');
	await page.getByRole('button', { name: 'Più usate' }).click();
	await expect(page.locator('main a[href="/stazione"]')).toBeVisible();
	await expect(page.locator('main a[href="/90001"]')).toHaveCount(0);
	await page.getByRole('button', { name: 'Cerca' }).click();
	const first = page.locator('main a[href="/stazione"]');
	const top = (await first.boundingBox())!.y;
	await page.getByRole('searchbox').fill('90001');
	expect((await page.locator('main a[href="/90001"]').boundingBox())!.y).toBe(top);
	await page.getByRole('combobox').selectOption({ label: '5 - Centro - Povo' });
	await page.getByRole('button', { name: 'Aggiungi ai preferiti' }).click();
	await page.getByRole('button', { name: 'Preferiti', exact: true }).click();
	await expect(page.getByRole('link', { name: /Stazione Test/ })).toBeVisible();
	await page.getByRole('link', { name: 'Treni', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Più usate' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Cerca' }).click();
	await page.getByRole('combobox').selectOption({ label: 'Ferrovia della Valsugana' });
	await expect(page.getByRole('link', { name: /Trento FS/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /Mezzocorona/ })).toHaveCount(0);
	await page.getByRole('link', { name: 'Autobus', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Preferiti', exact: true })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	await expect(page.getByRole('link', { name: /Stazione Test/ })).toBeVisible();
});
test('train shows departure status inline and keeps RFI in the legend', async ({ page }) => {
	await page.goto('/treni/mezzocorona');
	const footer = page.locator('footer');
	await expect(footer.getByRole('link', { name: 'RFI' })).toBeHidden();
	await footer.locator('summary').click();
	await expect(footer.getByRole('link', { name: 'RFI' })).toHaveAttribute(
		'href',
		/placeId=1706&arrivals=false/,
	);
	await expect(page.locator('main')).toContainText('In partenza');
	await expect(footer).not.toContainText('Cancellato');
	const tabs = page.getByRole('navigation', { name: 'Orari dei treni' });
	const box = await tabs.boundingBox();
	await page.getByRole('link', { name: 'Arrivi', exact: true }).click();
	await expect(page.locator('main')).toContainText('In arrivo');
	expect(await tabs.boundingBox()).toEqual(box);
	await footer.locator('summary').click();
	await expect(footer.getByRole('link', { name: 'RFI' })).toHaveAttribute('href', /arrivals=true/);
	await page.goto('/treni/mezzocorona/invalid');
	await expect(page.getByText('Stazione ferroviaria non trovata')).toBeVisible();
});

test('editing keeps row heights and saves accents by stop across tabs and reordering', async ({
	page,
	context,
}) => {
	await page.goto('/');
	const rows = page.locator('main li');
	const heights = () =>
		rows.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
	for (const width of [320, 390, 591, 1024]) {
		await page.setViewportSize({ width, height: 844 });
		const before = await heights();
		const icon = await rows.first().locator('a svg').first().boundingBox();
		const edit = await page.getByRole('button', { name: 'Modifica' }).boundingBox();
		await page.getByRole('button', { name: 'Modifica' }).click();
		expect(await heights()).toEqual(before);
		expect(await rows.first().locator('.lucide-train-front:visible').boundingBox()).toEqual(icon);
		expect(await page.getByRole('button', { name: 'Fine', exact: true }).boundingBox()).toEqual(
			edit,
		);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
			true,
		);
		if (width === 390) await page.screenshot({ path: 'test-results/edit-mobile.png' });
		await page.getByRole('button', { name: 'Fine', exact: true }).click();
	}
	const other = await context.newPage();
	await other.goto('/');
	const train = other.locator('a[href="/treni/trentofs"] svg').first();
	const original = await train.evaluate((el) => getComputedStyle(el).color);
	await page.getByRole('button', { name: 'Modifica' }).click();
	await expect
		.poll(() =>
			rows
				.first()
				.locator('[data-jiggle]')
				.first()
				.evaluate((el) => el.style.transform),
		)
		.toMatch(/translate3d\(.*rotate\(/);
	const styleBtn = page.getByRole('button', { name: 'Icona e colore Piazza Dante Treno' });
	await expect(rows.first().locator('.lucide-train-front:visible')).toBeVisible();
	await expect(styleBtn.locator('.lucide-pencil')).toBeVisible();
	await styleBtn.click();
	await page.getByRole('button', { name: 'Casa' }).click();
	await page.getByRole('button', { name: 'Viola' }).click();
	await page.getByRole('button', { name: 'Fatto' }).click();
	await expect(other.locator('a[href="/treni/trentofs"] .lucide-house')).toBeVisible();
	await expect(other.locator('a[href="/treni/trentofs"] svg').first()).toHaveCSS(
		'color',
		'rgb(196, 181, 253)',
	);
	await expect(other.locator('a[href="/treni/mezzocorona"] svg').first()).toHaveCSS(
		'color',
		original,
	);
	const handle = page.getByRole('button', { name: 'Riordina Piazza Dante Treno' });
	await handle.focus();
	await page.keyboard.press('ArrowDown');
	await page.reload();
	await expect(rows.nth(1).locator('a .lucide-house')).toBeVisible();
	await expect(rows.nth(1).locator('a svg').first()).toHaveCSS('color', 'rgb(196, 181, 253)');
	await page.getByRole('button', { name: 'Modifica' }).click();
	await styleBtn.click();
	await page.getByLabel('Colore personalizzato').fill('#ff3366');
	await expect(other.locator('a[href="/treni/trentofs"] svg').first()).toHaveCSS(
		'color',
		'rgb(255, 51, 102)',
	);
	await page.getByRole('button', { name: 'Ripristina' }).click();
	await expect(other.locator('a[href="/treni/trentofs"] .lucide-train-front')).toBeVisible();
	await expect(other.locator('a[href="/treni/trentofs"] svg').first()).toHaveCSS('color', original);
	await page.getByRole('button', { name: 'Rinomina Piazza Dante Treno' }).click();
	await page.getByLabel('Nuovo nome').fill('Casa');
	await page.getByRole('button', { name: 'Salva' }).click();
	await expect(other.locator('a[href="/treni/trentofs"]')).toContainText('Casa');
	await page.reload();
	await expect(page.locator('a[href="/treni/trentofs"]')).toContainText('Casa');
	await page.getByRole('button', { name: 'Modifica' }).click();
	await page.getByRole('button', { name: 'Rinomina Casa Treno' }).click();
	await page.getByRole('button', { name: 'Ripristina nome' }).click();
	await expect(other.locator('a[href="/treni/trentofs"]')).toContainText('Piazza Dante');
});

test('offline notice and transport controls follow the current board', async ({
	page,
	context,
}) => {
	await page.goto('/treni/trentofs');
	const current = page.locator('header a[aria-current=page]');
	await expect(current).toHaveText(['Treni', 'Partenze']);
	const board = page.getByRole('button', { name: /Bolzano/ });
	const position = await board.boundingBox();
	await context.setOffline(true);
	await expect(page.getByRole('status')).toContainText('Connessione assente');
	await expect(page.getByRole('button', { name: /Bolzano/ })).toBeVisible();
	expect(await board.boundingBox()).toEqual(position);
	await context.setOffline(false);
	await expect(page.getByRole('status')).toHaveCount(0);
	expect(await board.boundingBox()).toEqual(position);
	const switcher = page.getByRole('navigation', { name: 'Mezzo di trasporto' });
	const switcherBox = await switcher.boundingBox();
	await switcher.getByRole('link', { name: 'Autobus' }).click();
	await expect(page).toHaveURL('/stazione');
	await expect(current).toHaveText(['Autobus']);
	expect(await switcher.boundingBox()).toEqual(switcherBox);
	await expect(page.getByRole('button', { name: /Povo/ })).toContainText(/\d{2}:\d{2}/);
});

test('picker loads more stops on scroll and searches beyond the first batch', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Aggiungi fermata' }).click();
	const dialog = page.getByRole('dialog');
	const busFilter = dialog.getByRole('button', { name: 'Autobus', exact: true });
	const trainFilter = dialog.getByRole('button', { name: 'Treni', exact: true });
	await expect(busFilter).toHaveAttribute('aria-pressed', 'false');
	await expect(trainFilter).toHaveAttribute('aria-pressed', 'false');
	await trainFilter.click();
	await expect(trainFilter).toHaveAttribute('aria-pressed', 'true');
	await expect(dialog.getByRole('button', { name: /Bolzano/ })).toBeVisible();
	await expect(dialog.getByRole('button', { name: /Stazione Test/ })).toHaveCount(0);
	await trainFilter.click();
	await expect(trainFilter).toHaveAttribute('aria-pressed', 'false');
	await busFilter.click();
	await expect(busFilter).toHaveAttribute('aria-pressed', 'true');
	await expect(dialog.getByRole('button', { name: /Stazione Test/ })).toBeVisible();
	await expect(dialog.getByRole('button', { name: /Bolzano/ })).toHaveCount(0);
	await busFilter.click();
	await expect(busFilter).toHaveAttribute('aria-pressed', 'false');
	const invert = dialog.getByRole('button', { name: 'Inverti ordine' });
	await invert.click();
	await expect(invert).toHaveAttribute('aria-pressed', 'true');
	await expect(dialog.getByRole('button', { name: /Verona Porta Nuova/ })).toBeVisible();
	await invert.click();
	const hideAddedBtn = dialog.getByRole('button', { name: 'Nuove', exact: true });
	await hideAddedBtn.click();
	await expect(dialog.getByRole('button', { name: /Piazza Dante/ })).toHaveCount(0);
	await hideAddedBtn.click();
	const more = dialog.getByRole('button', { name: 'Mostra altre fermate' });
	await expect(more).toBeAttached();
	const last = dialog.getByRole('button', { name: /Verona Porta Nuova/ });
	await expect(last).toHaveCount(0);
	await dialog.getByRole('searchbox').fill('Verona Porta Nuova');
	await expect(last).toBeVisible();
	await dialog.getByRole('searchbox').clear();
	await more.scrollIntoViewIfNeeded();
	await expect(last).toBeAttached();
});

test('slow route navigation shows real headers immediately and list-only skeletons', async ({
	page,
}) => {
	for (const width of [320, 390, 600]) {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/');
		let release!: () => void;
		const gate = new Promise<void>((resolve) => (release = resolve));
		await page.route('**/stazione/__data.json*', async (route) => {
			await gate;
			await route.continue();
		});
		await page.locator('a[href="/stazione"]').click();
		const skeleton = page.locator('main [aria-busy="true"]');
		await expect(skeleton).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Stazione FS' })).toBeVisible();
		const skeletonHeader = (await page.locator('header').boundingBox())!;
		release();
		await expect(skeleton).toHaveCount(0);
		await page.unroute('**/stazione/__data.json*');
		const realHeader = (await page.locator('header').boundingBox())!;
		expect(Math.abs(skeletonHeader.y - realHeader.y)).toBeLessThanOrEqual(1);
		expect(Math.abs(skeletonHeader.height - realHeader.height)).toBeLessThanOrEqual(1);
	}

	await page.goto('/treni/trentofs');
	let releaseArrivals!: () => void;
	const arrivalsGate = new Promise<void>((resolve) => (releaseArrivals = resolve));
	await page.route('**/treni/trentofs/arrivi/__data.json*', async (route) => {
		await arrivalsGate;
		await route.continue();
	});
	await page.getByRole('link', { name: 'Arrivi', exact: true }).click();
	const listSkeleton = page.locator('main [aria-busy="true"]');
	await expect(listSkeleton).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Trento FS' })).toBeVisible();
	await expect(page.locator('footer')).toBeVisible();
	releaseArrivals();
	await expect(listSkeleton).toHaveCount(0);
	await expect(page.locator('main')).toContainText('In arrivo');
});
