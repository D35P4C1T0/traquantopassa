<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	let { className, isBus = true }: { className: string; isBus?: boolean } = $props();
</script>

<nav
	aria-label="Elenchi e informazioni"
	class="flex flex-wrap gap-x-6 text-sm text-neutral-400 [&>a]:py-3 [&>a]:underline-offset-4 [&>a]:hover:text-white {className}"
>
	{#if page.route.id !== '/' && page.route.id !== '/autobus' && page.route.id !== '/treni'}
		<a href={resolve('/autobus')}>Autobus</a>
		<a href={resolve('/treni')}>Treni</a>
	{/if}
	{#if page.route.id !== '/' && page.route.id !== '/mappa'}
		<a href={resolve('/mappa')}>Mappa</a>
	{/if}
	{#if isBus && page.route.id !== '/aiuto'}<a href={resolve('/aiuto')}>Aiuto</a>{/if}
	{#if page.route.id !== '/info'}<a href={resolve('/info')}>Informazioni</a>{/if}
</nav>
