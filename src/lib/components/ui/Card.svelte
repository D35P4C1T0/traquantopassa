<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	let { class: className, children, ...rest }: HTMLAttributes<HTMLDivElement> = $props();
</script>

<div
	data-slot="card"
	class={['rounded-2xl border border-white/8 bg-card shadow-xs', className]}
	{...rest}
>
	{@render children?.()}
</div>
