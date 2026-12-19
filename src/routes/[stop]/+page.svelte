<script lang="ts">
	import Board from '#lib/components/board/Board.svelte';
	let { data } = $props();
</script>

{#key data.details}
	<Board initial={data.details} baseUrl={data.baseUrl} />
{/key}
