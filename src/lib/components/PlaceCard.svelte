<script lang="ts">
	import FavoriteButton from './FavoriteButton.svelte';
	import { resolve } from '$app/paths';
	let {
		place,
		bus,
	}: {
		place: {
			name: string;
			slug: string;
			id: string;
			lines: { id: number | string; name: string; color?: string }[];
		};
		bus: boolean;
	} = $props();
</script>

<div class="relative w-full">
	<a
		href={bus
			? resolve('/[stop]', { stop: place.slug })
			: resolve('/treni/[station]/[[departures]]', { station: place.slug })}
		class="block py-4 pr-12 text-lg font-medium tracking-tight no-underline hover:bg-white/5"
	>
		{place.name}
		<span class="block text-sm text-muted-foreground">/{place.slug}</span>
		<div
			class={bus
				? 'mt-2 flex flex-wrap gap-1.5'
				: 'mt-1 flex flex-col text-sm text-muted-foreground'}
		>
			{#each place.lines as line (line.id)}
				<span
					class={bus
						? 'grid size-7 place-items-center rounded-sm text-base font-semibold'
						: 'font-normal'}
					style:background-color={line.color}
				>
					{line.name}
				</span>
			{/each}
		</div>
	</a>
	<FavoriteButton
		id={place.id}
		className="absolute top-2 right-0 grid size-11 place-items-center text-neutral-400 hover:text-white"
	/>
</div>
