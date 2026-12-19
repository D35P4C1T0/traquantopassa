<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import { resolve } from '$app/paths';
</script>

<svelte:head>
	<title>Tra quanto passa</title>
</svelte:head>

<header>
	<h1 class="text-4xl font-semibold">Tra quanto passa</h1>
</header>

<main class="my-8">
	<p>
		I dati degli autobus mostrati sul sito sono forniti da <strong>Trentino Trasporti</strong>. Se
		perdi l'autobus non è colpa mia. Se mancano i dati in tempo reale non è colpa mia.
	</p>

	<p>
		I dati sui treni sono forniti da <strong>Rete Ferroviaria Italiana</strong> (RFI) e sono gli stessi
		mostrati nelle stazioni ferroviarie. Se sono sbagliati non è colpa mia.
	</p>

	<p>
		Il progetto non è comunque in alcun modo affiliato con Trentino Trasporti, con la Provincia
		Autonoma di Trento o con RFI/Ferrovie dello Stato.
	</p>

	<p>
		La posizione geografica opzionalmente raccolta nelle pagine con la lista delle fermate/stazioni
		non viene mai inviata al server. Viene utilizzata esclusivamente sul tuo dispositivo per
		calcolare la distanza dalle fermate/stazioni.
	</p>

	<p>
		Per contattare l'autore del sito:
		<a href="mailto:ciao@traquantopassa.in">ciao@traquantopassa.in</a>
	</p>

	<p>
		Il codice sorgente è pubblicato
		<a target="_blank" href="https://github.com/matteocontrini/traquantopassa">su GitHub</a>.
	</p>

	<p class="mt-10">
		<Button variant="secondary" href={resolve('/autobus')}>🚍 Lista fermate autobus</Button>
	</p>

	<p class="mt-6">
		<Button variant="secondary" href={resolve('/treni')}>🚆 Lista stazioni treni</Button>
	</p>

	<p class="mt-6">
		<Button variant="secondary" href={resolve('/aiuto')}>
			❓ Istruzioni per trovare le fermate
		</Button>
	</p>
</main>
