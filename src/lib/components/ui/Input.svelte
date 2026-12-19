<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	let { value = $bindable(), class: className, ...rest }: HTMLInputAttributes = $props();
</script>

<input
	data-slot="input"
	class={[
		'flex h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 py-1 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
		className,
	]}
	bind:value
	{...rest}
/>
