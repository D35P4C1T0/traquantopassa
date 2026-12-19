<script lang="ts">
	import { ChevronDown } from '@lucide/svelte';
	import type { HTMLSelectAttributes } from 'svelte/elements';

	let { value = $bindable(), children, class: className, ...rest }: HTMLSelectAttributes = $props();
</script>

<div class={['relative min-w-0', className]} data-slot="native-select-wrapper">
	<select
		data-slot="native-select"
		bind:value
		class="h-11 w-full appearance-none rounded-xl border border-input bg-background px-3 pe-9 shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
		{...rest}
	>
		{@render children?.()}
	</select>
	<ChevronDown class="pointer-events-none absolute top-3 right-3 size-5 text-muted-foreground" />
</div>
