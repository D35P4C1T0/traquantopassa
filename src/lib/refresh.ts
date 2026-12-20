/** Schedule only after completion; hidden tabs neither poll nor overlap requests. */
export function startRefresh(
	refresh: () => Promise<unknown>,
	onError: (failed: boolean) => void,
	interval = 30_000,
) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let stopped = false;
	let running = false;
	const visible = () => document.visibilityState !== 'hidden';
	const schedule = () => {
		clearTimeout(timer);
		if (!stopped && visible()) timer = setTimeout(run, interval);
	};
	async function run() {
		if (stopped || running || !visible()) return;
		running = true;
		try {
			await refresh();
			if (!stopped) onError(false);
		} catch {
			if (!stopped) onError(true);
		} finally {
			running = false;
			schedule();
		}
	}
	const onVisibility = () => {
		clearTimeout(timer);
		if (visible()) void run();
	};
	document.addEventListener('visibilitychange', onVisibility);
	schedule();
	return () => {
		stopped = true;
		clearTimeout(timer);
		document.removeEventListener('visibilitychange', onVisibility);
	};
}

export async function fetchBoard<T extends { lastUpdatedAt: Date }>(url: string): Promise<T> {
	const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
	if (!res.ok) throw new Error(`Board HTTP ${res.status}`);
	const body = await res.json();
	const lastUpdatedAt = new Date(body?.details?.lastUpdatedAt);
	if (!body?.details || !Number.isFinite(lastUpdatedAt.getTime()))
		throw new Error('Invalid board response');
	return { ...body.details, lastUpdatedAt };
}
