import { onMount } from 'svelte';

export interface TimeState {
	now: number;
}

/** One clock per board. Pause in hidden tabs and catch up when visible again. */
export function createBoardClock(): TimeState {
	const clock = $state({ now: Date.now() });
	onMount(() => {
		let timer: ReturnType<typeof setInterval> | undefined;
		const sync = () => {
			clearInterval(timer);
			if (document.visibilityState !== 'hidden') {
				clock.now = Date.now();
				timer = setInterval(() => (clock.now = Date.now()), 5_000);
			}
		};
		sync();
		document.addEventListener('visibilitychange', sync);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', sync);
		};
	});
	return clock;
}

export function timeAgo(timestamp: number, now: number, justNow = 'proprio ora'): string {
	const s = Math.max(0, Math.floor((now - timestamp) / 5_000) * 5);
	if (!s) return justNow;
	if (s < 60) return `${s} secondi fa`;
	const m = Math.floor(s / 60);
	return `${m} ${m === 1 ? 'minuto' : 'minuti'} fa`;
}
