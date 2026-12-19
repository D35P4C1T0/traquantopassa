<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { resolve } from '$app/paths';

	interface Props {
		isDeparture?: boolean;
		stationSlug?: string;
	}

	let { isDeparture = true, stationSlug }: Props = $props();
</script>

<div class="flex gap-2">
	<Button
		href={stationSlug
			? resolve('/treni/[station]/[[departures]]', { station: stationSlug })
			: resolve('/')}
		variant={isDeparture ? 'default' : 'secondary'}
	>
		Partenze
	</Button>

	<Button
		href={stationSlug
			? resolve('/treni/[station]/[[departures]]', { station: stationSlug, departures: 'arrivi' })
			: resolve('/')}
		variant={!isDeparture ? 'default' : 'secondary'}
	>
		Arrivi
	</Button>
</div>
