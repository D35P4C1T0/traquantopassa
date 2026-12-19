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
	await page.keyboard.press('Space');
	await expect(trip).toHaveAttribute('aria-expanded', 'true');
	await expect(page.getByText('📍 La tua fermata', { exact: true })).toBeVisible();
	await expect
		.poll(() =>
			page
				.locator('.pt-1.pb-3')
				.evaluate(
					(element) =>
						Math.abs(
							element.parentElement!.getBoundingClientRect().height -
								element.getBoundingClientRect().height,
						) < 1,
				),
		)
		.toBe(true);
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
	page.on('dialog', (dialog) => dialog.dismiss());
	await page.goto('/autobus');
	await page.getByRole('button', { name: /Consenti accesso/ }).click();
	await expect(page.getByRole('button', { name: /Consenti accesso/ })).toBeVisible();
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
	await expect(page.getByRole('button', { name: /Povo/ })).toBeVisible();
	await page.clock.fastForward(100_000);
	await expect(page.getByText(/Dati troppo vecchi/)).toBeVisible();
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
	await expect(trip.locator('.bg-green-500')).toHaveCount(1);
	await page.clock.fastForward(10_000);
	await expect(page.getByText('aggiornato 10 secondi fa', { exact: true })).toBeVisible();
	await expect(page.getByText('ultima posizione 5 minuti fa', { exact: true })).toBeVisible();
	await expect(trip.locator('.bg-yellow-500')).toHaveCount(1);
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
	await dialog.getByRole('searchbox').fill('90001');
	await dialog.getByRole('button', { name: /Stazione Test/ }).click();
	await expect(other.locator('main a')).toHaveCount(4);
	await other.getByRole('button', { name: 'Modifica' }).click();
	await other.getByRole('button', { name: 'Sposta su Stazione Test Bus' }).click();
	await other.getByRole('button', { name: 'Rimuovi Piazza Dante Bus' }).click();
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
	for (let i = 0; i < 3; i++)
		await page
			.getByRole('button', { name: /Rimuovi/ })
			.first()
			.click();
	await page.reload();
	await expect(page.getByText(/Aggiungi una fermata/)).toBeVisible();
	await page.getByRole('button', { name: 'Aggiungi fermata' }).click();
	await page.getByRole('searchbox').fill('bolzano');
	await page.getByRole('button', { name: /Bolzano/ }).click();
	await expect(page.locator('main a')).toHaveAttribute('href', '/treni/bolzano');
});
