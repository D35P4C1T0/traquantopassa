<script lang="ts">
	interface Props {
		live: 'green' | 'yellow' | null;
		className?: string;
	}

	let { live, className = '' }: Props = $props();
</script>

<span
	role="img"
	aria-label={live === 'green'
		? 'Dati in tempo reale'
		: live === 'yellow'
			? 'Dati non aggiornati'
			: 'Orario programmato'}
	class="h-2 w-2 rounded-full {className}"
	class:bg-green-500={live === 'green'}
	class:bg-yellow-500={live === 'yellow'}
	class:live-signal={live === 'green'}
></span>
