<script lang="ts">
	interface Props {
		minutes: number;
		dimmed: boolean;
	}

	let { minutes, dimmed }: Props = $props();

	function formatMinutes(minutes: number) {
		if (minutes < 60) return minutes + '′';
		const rest = minutes % 60;
		return Math.floor(minutes / 60) + 'h' + (rest ? ' ' + rest + 'm' : '');
	}
</script>

<span
	class="min-w-10 text-right text-xl tabular-nums {dimmed
		? 'font-medium'
		: 'font-semibold'} whitespace-nowrap"
	class:text-neutral-500={dimmed}
	class:live-signal={minutes === 0}
	class:text-red-600={!dimmed && minutes === 0}
>
	{formatMinutes(minutes)}
</span>
