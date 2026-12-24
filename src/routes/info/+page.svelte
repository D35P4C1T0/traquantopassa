<script lang="ts">
	import FooterNavigation from '#lib/components/FooterNavigation.svelte';
</script>

<svelte:head>
	<title>Informazioni · Tra quanto passa</title>
</svelte:head>

<h1 class="page-title">Informazioni</h1>
<main class="my-8 space-y-7 leading-relaxed text-neutral-300">
	<section>
		<h2 class="font-semibold text-white">Orari e ritardi</h2>
		<p class="mt-1">
			Trentino Trasporti fornisce i dati degli autobus. Per i treni, Rete Ferroviaria Italiana (RFI)
			fornisce gli stessi dati che vedi sui tabelloni in stazione.
		</p>
		<p class="mt-2">Se mancano aggiornamenti in tempo reale, verifica gli orari con il gestore.</p>
	</section>
	<section>
		<h2 class="font-semibold text-white">Posizione e preferenze</h2>
		<p class="mt-1">
			Se consenti l’accesso alla posizione, il dispositivo la usa per ordinare le fermate per
			distanza. Le coordinate restano sul dispositivo.
		</p>
		<p class="mt-2">Il browser salva i preferiti, l’ordine delle fermate e i colori che scegli.</p>
	</section>
	<section>
		<h2 class="font-semibold text-white">Il progetto</h2>
		<p class="mt-1">
			Tra quanto passa è un progetto indipendente, senza legami con Trentino Trasporti, la Provincia
			autonoma di Trento, RFI o il Gruppo Ferrovie dello Stato Italiane.
		</p>
		<div class="mt-2 flex flex-wrap gap-x-5 gap-y-2">
			<a
				class="inline-block underline-offset-4 hover:text-white"
				href="https://github.com/D35P4C1T0/traquantopassa"
				target="_blank"
				rel="noopener"
			>
				Repository di questo fork su GitHub
			</a>
			<a
				class="inline-block underline-offset-4 hover:text-white"
				href="https://github.com/matteocontrini/traquantopassa"
				target="_blank"
				rel="noopener"
			>
				Progetto originale su GitHub
			</a>
		</div>
	</section>
</main>
<FooterNavigation className="mb-10" />
