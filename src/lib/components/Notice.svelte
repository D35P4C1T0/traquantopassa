<script lang="ts">
	import { CircleAlert, WifiOff } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	let {
		title,
		offline = false,
		children,
	}: { title: string; offline?: boolean; children?: Snippet } = $props();
</script>

<div
	role="status"
	class="trip-detail my-4 flex items-start gap-3 rounded-lg bg-amber-400/7 p-3.5 text-sm text-neutral-300 ring-1 ring-amber-300/15 ring-inset"
>
	<span class="mt-0.5 shrink-0 text-amber-400">
		{#if offline}<WifiOff class="size-5" />{:else}<CircleAlert class="size-5" />{/if}
	</span>
	<div class="space-y-1">
		<div class="font-semibold text-amber-200">{title}</div>
		{@render children?.()}
	</div>
</div>
