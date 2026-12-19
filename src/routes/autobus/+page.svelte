<script lang="ts">
	import Directory from '#lib/components/Directory.svelte';
	let { data } = $props();
	let filters = $state({ query: '', line: '' });
	export const snapshot = {
		capture: () => $state.snapshot(filters),
		restore: (value) => (filters = value),
	};
</script>

<Directory {data} bind:filters />
