<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { resolve } from '$app/paths';

	interface Props {
		isBus?: boolean;
		stopSlug?: string;
		stationSlug?: string;
	}

	let { isBus = false, stopSlug, stationSlug }: Props = $props();
</script>

<div class="flex gap-2">
	<Button
		href={stopSlug ? resolve('/[stop]', { stop: stopSlug }) : resolve('/autobus')}
		variant={isBus ? 'default' : 'secondary'}
	>
		Autobus
	</Button>

	<Button
		href={stationSlug
			? resolve('/treni/[station]/[[departures]]', { station: stationSlug })
			: resolve('/treni')}
		variant={!isBus ? 'default' : 'secondary'}
	>
		Treni
	</Button>
</div>
