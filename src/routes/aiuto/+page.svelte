<script lang="ts">
	import FooterNavigation from '#lib/components/FooterNavigation.svelte';
	import { resolve } from '$app/paths';
	import stopInstructionsImage from '#lib/assets/stop-instructions.png';
</script>

<svelte:head>
	<title>Tra quanto passa</title>
</svelte:head>

<header>
	<h1 class="page-title">Come trovare la fermata</h1>
</header>

<main class="my-8">
	<p>
		Puoi cercare o accedere a qualsiasi fermata di Trento con il <strong>
			codice della fermata
		</strong>.
	</p>

	<p>
		Ad esempio la fermata "stazione FS" ha il codice <code>20125p</code>.
	</p>

	<p>
		Dopo aver tolto la "p" o altri simboli, puoi usare questo codice per filtrare la lista oppure
		per accedere direttamente alla pagina della fermata. Ad esempio:
	</p>

	<p class="text-center">
		<a href={resolve('/[stop]', { stop: '20125' })}>
			<code>traquantopassa.in/20125</code>
		</a>
	</p>

	<p>Puoi trovare il codice di una fermata sulle tabelle degli orari esposti alle fermate:</p>

	<p>
		<img
			src={stopInstructionsImage}
			width="814"
			height="678"
			loading="lazy"
			decoding="async"
			alt=""
			class="mx-auto h-auto max-w-full"
		/>
	</p>

	<FooterNavigation className="mt-10" />
</main>
