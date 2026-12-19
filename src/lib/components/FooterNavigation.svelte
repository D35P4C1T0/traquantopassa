<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import { resolve } from '$app/paths';

	interface Props {
		className: string;
		isBus?: boolean;
	}

	let { className, isBus = true }: Props = $props();
</script>

<div class="flex flex-wrap gap-2 {className}">
	<Button variant="secondary" href={resolve('/autobus')}>🚍 Lista fermate autobus</Button>

	<Button variant="secondary" href={resolve('/treni')}>🚆 Lista stazioni treni</Button>

	{#if isBus}
		<Button variant="secondary" href={resolve('/aiuto')}>
			❓ Istruzioni per trovare le fermate
		</Button>
	{/if}

	<Button variant="secondary" href={resolve('/info')}>ℹ️ Informazioni</Button>
</div>
