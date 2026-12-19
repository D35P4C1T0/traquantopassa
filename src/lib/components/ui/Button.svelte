<script lang="ts">
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	const variants = {
		default: 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs',
		secondary: 'bg-secondary hover:bg-accent shadow-xs',
		ghost: 'hover:bg-accent',
		plain: '',
	};
	let {
		variant = 'default',
		size = 'default',
		href,
		type = 'button',
		class: className,
		children,
		...rest
	}: HTMLButtonAttributes &
		HTMLAnchorAttributes & {
			variant?: keyof typeof variants;
			size?: 'default' | 'icon';
		} = $props();
	const styles = $derived([
		'cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
		variant !== 'plain' &&
			'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium no-underline',
		variant !== 'plain' && (size === 'icon' ? 'size-11 shrink-0' : 'min-h-11 px-3 py-2'),
		variants[variant],
		className,
	]);
</script>

{#if href}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- Callers resolve typed routes. -->
	<a data-slot="button" class={styles} {href} {...rest}>{@render children?.()}</a>
{:else}
	<button data-slot="button" class={styles} {type} {...rest}>{@render children?.()}</button>
{/if}
