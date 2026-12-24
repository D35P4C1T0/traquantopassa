<script lang="ts">
	let {
		kind,
		exiting = false,
	}: { kind: 'home' | 'directory' | 'bus' | 'train'; exiting?: boolean } = $props();
	const bar = $derived(
		exiting ? 'rounded bg-white/10' : 'rounded bg-white/10 motion-safe:animate-pulse',
	);
</script>

<div
	role={exiting ? undefined : 'status'}
	aria-busy={exiting ? undefined : 'true'}
	aria-label={exiting ? undefined : 'Caricamento'}
	aria-hidden={exiting ? 'true' : undefined}
	class="select-none"
>
	{#if kind === 'home'}
		{#each [0, 1, 2] as i (i)}
			<div
				data-skel-row
				style:--i={i}
				class="flex items-center gap-3 border-b border-white/15 py-4"
			>
				<div class="flex w-12 shrink-0 flex-col items-center gap-1">
					<span class="size-5 {bar}"></span>
					<span class="h-3.5 w-8 {bar}"></span>
				</div>
				<span class="h-6 w-40 max-w-[60%] {bar}"></span>
			</div>
		{/each}
	{:else if kind === 'directory'}
		<div class="divide-y divide-white/15 border-y border-white/15">
			{#each [0, 1, 2, 3, 4, 5] as i (i)}
				<div class="relative py-4 pr-12">
					<div class="flex h-7 items-center">
						<span class="h-5 w-44 max-w-[75%] {bar}"></span>
					</div>
					<div class="flex h-5 items-center">
						<span class="h-3.5 w-20 {bar}"></span>
					</div>
					<div class="mt-2 flex gap-1.5">
						{#each [0, 1, 2] as j (j)}
							<span class="size-7 rounded-sm {bar}"></span>
						{/each}
					</div>
					<div class="absolute top-2 right-0 grid size-11 place-items-center">
						<span class="size-6 rounded-full {bar}"></span>
					</div>
				</div>
			{/each}
		</div>
	{:else}
		<div class="mt-2 flex flex-col">
			{#each [0, 1, 2, 3, 4] as i (i)}
				<div
					data-skel-row
					style:--i={i}
					class="flex min-h-16 items-center gap-x-3 border-b border-white/15 py-3"
				>
					{#if kind === 'train'}
						<div class="w-16 shrink-0 space-y-1.5">
							<div class="h-6 w-14 {bar}"></div>
							<div class="h-3.5 w-10 {bar}"></div>
						</div>
					{:else}
						<div class="size-10 shrink-0 rounded-md {bar}"></div>
					{/if}
					<div class="min-w-0 grow space-y-1.5">
						<div class="h-5 w-44 max-w-[75%] {bar}"></div>
						<div class="h-4 w-28 max-w-[50%] {bar}"></div>
					</div>
					<div class="min-w-12 shrink-0 space-y-1.5">
						<div class="ml-auto h-5 w-10 {bar}"></div>
						<div class="ml-auto h-4 w-10 {bar}"></div>
					</div>
					{#if kind === 'bus'}
						<span class="size-2 shrink-0 rounded-full {bar}"></span>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>
