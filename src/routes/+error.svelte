<script lang="ts">
	import { page } from '$app/state';
	import Notice from '#lib/components/Notice.svelte';
	import { RefreshCw } from '@lucide/svelte';
	let online = $state(true);
	import FooterNavigation from '#lib/components/FooterNavigation.svelte';
	const train = $derived(page.route.id?.startsWith('/treni'));
	const missing = $derived(page.status === 404);
	const subject = $derived(
		train && missing
			? '?subject=' + encodeURIComponent('Richiesta stazione /' + page.params.station)
			: '',
	);
</script>

<svelte:window bind:online />
<main>
	{#if missing}
		<h1 class="page-title">{train ? 'Stazione ferroviaria non trovata' : 'Pagina non trovata'}</h1>
	{:else}
		<Notice
			offline={!online}
			title={!online
				? 'Connessione assente'
				: page.status === 503
					? 'Dati non disponibili'
					: 'Errore di caricamento'}
		>
			<div>
				{!online
					? 'Controlla la connessione e riprova.'
					: page.status === 503
						? 'Non riusciamo a recuperare gli orari di ' +
							(train ? 'RFI' : 'Trentino Trasporti') +
							'.'
						: 'Non riusciamo a caricare la pagina.'}
			</div>
			<button
				type="button"
				class="inline-flex min-h-11 cursor-pointer items-center gap-2 font-medium text-amber-300 hover:underline"
				onclick={() => location.reload()}
			>
				<RefreshCw class="size-4" />Riprova
			</button>
		</Notice>
	{/if}
	<p class="text-sm text-neutral-400">
		Se il problema persiste, <a href="mailto:ciao@traquantopassa.in{subject}">
			contattaci via email
		</a>.
	</p>
	<FooterNavigation className="my-8" isBus={!train} />
</main>
