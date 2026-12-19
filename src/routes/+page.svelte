<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount, tick } from 'svelte';
	import {
		ArrowDown,
		ArrowUp,
		BusFront,
		Check,
		ChevronRight,
		CircleHelp,
		Minus,
		Pencil,
		Plus,
		Route,
		Search,
		TrainFront,
		X,
	} from '@lucide/svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import { readStored, stringArray, writeStored } from '#lib/storage/safe-storage.js';

	let { data } = $props();
	const key = 'tqp_home_stops';
	const defaults = ['train:trentofs', 'bus:20125', 'train:mezzocorona'];
	let ids = $state(defaults);
	let editing = $state(false);
	let picker: HTMLDialogElement;
	let query = $state('');
	let picking = $state(false);
	const catalog = $derived(
		[
			...data.stations.map(({ name, slug }) => ({
				id: 'train:' + slug,
				train: true,
				slug,
				name: slug === 'trentofs' ? 'Piazza Dante' : name,
				detail: slug === 'trentofs' ? 'Trento FS' : name,
			})),
			...data.buses.map(({ name, code, slug }) => ({
				id: 'bus:' + code,
				train: false,
				slug,
				name: code === '20125' ? 'Piazza Dante' : name,
				detail: code === '20125' ? name + ' · ' + code : code,
			})),
		].sort((a, b) => a.name.localeCompare(b.name, 'it')),
	);
	const byId = $derived(new Map(catalog.map((stop) => [stop.id, stop])));
	const matches = $derived(
		catalog.filter((stop) =>
			[stop.name, stop.detail, stop.slug].some((text) =>
				text.toLowerCase().includes(query.trim().toLowerCase()),
			),
		),
	);

	function restore() {
		ids = [...new Set(readStored(key, defaults, stringArray))];
	}
	onMount(restore);

	function save(next: string[]) {
		ids = next;
		writeStored(key, ids);
	}
	function move(index: number, offset: number) {
		const next = [...ids];
		next.splice(index + offset, 0, ...next.splice(index, 1));
		save(next);
	}
	async function openPicker() {
		picking = true;
		query = '';
		await tick();
		picker.showModal();
		picker.querySelector('input')?.focus();
	}
</script>

<svelte:window
	onstorage={(event) => {
		if (event.key === key || event.key === null) restore();
	}}
/>
<svelte:head><title>Le mie fermate · Tra quanto passa</title></svelte:head>

<header class="flex items-center justify-between">
	<div class="flex items-center gap-2.5 font-semibold tracking-tight">
		<Route class="size-6 text-primary" />Tra quanto passa
	</div>
	<Button href={resolve('/info')} variant="ghost" size="icon" aria-label="Informazioni">
		<CircleHelp class="size-5 text-muted-foreground" />
	</Button>
</header>

<main class="mt-9">
	<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
		<h1 class="text-2xl font-semibold tracking-tight xs:text-3xl">Le mie fermate</h1>
		{#if ids.length || editing}
			<Button variant="ghost" class="text-primary" onclick={() => (editing = !editing)}>
				{#if editing}<Check class="size-4" />Fine{:else}<Pencil class="size-4" />Modifica{/if}
			</Button>
		{/if}
	</div>
	<div class="grid gap-3">
		{#each ids as id, index (id)}
			{@const stop = byId.get(id)}
			{@const train = id.startsWith('train:')}
			{@const name = stop?.name ?? (id === 'bus:20125' ? 'Piazza Dante' : 'Fermata ' + id.slice(4))}
			{@const mode = train ? 'Treno' : 'Bus'}

			{#snippet label()}
				<span
					class={[
						'grid size-12 shrink-0 place-items-center rounded-xl',
						train ? 'bg-primary/15 text-primary' : 'bg-teal-300/10 text-teal-300',
					]}
				>
					{#if train}<TrainFront />{:else}<BusFront />{/if}
				</span>
				<span class="flex min-w-0 grow flex-col gap-0.5">
					<span class={['text-sm font-medium', train ? 'text-primary' : 'text-teal-300']}>
						{mode}
					</span>
					<span class="text-lg leading-tight font-semibold tracking-tight wrap-anywhere">
						{name}
					</span>
				</span>
			{/snippet}
			<Card class="overflow-hidden">
				{#if editing}
					<div class="flex items-center gap-4 px-4 pt-4">{@render label()}</div>
					<div class="flex justify-end gap-1 px-2 pb-1">
						<Button
							variant="ghost"
							size="icon"
							aria-label="Sposta su {name} {mode}"
							disabled={index === 0}
							onclick={() => move(index, -1)}
						>
							<ArrowUp class="size-5" />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							aria-label="Sposta giù {name} {mode}"
							disabled={index === ids.length - 1}
							onclick={() => move(index, 1)}
						>
							<ArrowDown class="size-5" />
						</Button>
						<Button
							variant="ghost"
							class="text-rose-300"
							aria-label="Rimuovi {name} {mode}"
							onclick={() => save(ids.filter((item) => item !== id))}
						>
							<Minus class="size-4" />Rimuovi
						</Button>
					</div>
				{:else if stop || id === 'bus:20125'}
					<a
						class="flex items-center gap-4 rounded-2xl px-4 py-5 no-underline hover:bg-white/5 focus-visible:outline-offset-[-3px]"
						href={stop?.train
							? resolve('/treni/[station]/[[departures]]', { station: stop.slug })
							: resolve('/[stop]', { stop: stop?.slug ?? 'stazione' })}
					>
						{@render label()}<ChevronRight class="size-5 shrink-0 text-muted-foreground" />
					</a>
				{:else}
					<div class="flex items-center gap-4 p-4">{@render label()} Non disponibile</div>
				{/if}
			</Card>
		{:else}
			<p class="text-muted-foreground">
				Aggiungi una fermata per vedere qui il collegamento agli orari.
			</p>
		{/each}
	</div>
	<Button class="mt-5 min-h-12 w-full" onclick={openPicker}>
		<Plus class="size-5" />Aggiungi fermata
	</Button>
	{#if data.stale}<p role="status" class="text-sm text-amber-300">
			Elenco autobus non aggiornato. Riprova più tardi.
		</p>{/if}
</main>
<nav
	class="mt-8 flex justify-center gap-2 border-t border-white/10 py-4 text-muted-foreground"
	aria-label="Elenchi completi"
>
	<Button variant="ghost" href={resolve('/autobus')}><BusFront class="size-4" />Autobus</Button>
	<Button variant="ghost" href={resolve('/treni')}><TrainFront class="size-4" />Treni</Button>
</nav>

<dialog
	onclose={() => (picking = false)}
	bind:this={picker}
	aria-labelledby="picker-title"
	class="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-2xl border border-white/10 bg-card text-white backdrop:bg-black/65"
>
	<div class="flex max-h-[85dvh] flex-col p-4">
		<div class="mb-3 flex items-center justify-between">
			<h2 id="picker-title" class="text-xl font-semibold">Aggiungi fermata</h2>
			<Button variant="ghost" size="icon" aria-label="Chiudi" onclick={() => picker.close()}>
				<X class="size-5" />
			</Button>
		</div>
		<label class="relative">
			<Search class="absolute top-3 left-3 size-5 text-muted-foreground" />
			<Input
				type="search"
				class="pl-10!"
				aria-label="Cerca per nome o codice"
				placeholder="Nome o codice"
				bind:value={query}
			/>
		</label>
		<div class="mt-3 overflow-y-auto overscroll-contain">
			{#each picking ? matches : [] as stop (stop.id)}
				{@const added = ids.includes(stop.id)}
				<Button
					variant="plain"
					class="flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-accent"
					disabled={added}
					onclick={() => {
						save([...ids, stop.id]);
						picker.close();
					}}
				>
					{#if stop.train}<TrainFront class="size-5 shrink-0 text-primary" />{:else}<BusFront
							class="size-5 shrink-0 text-teal-300"
						/>{/if}
					<span class="grow">
						{stop.name}<span class="block text-sm text-muted-foreground">
							{stop.train ? 'Treno' : 'Bus'}{stop.detail === stop.name ? '' : ' · ' + stop.detail}
						</span>
					</span>
					{#if added}<Check class="size-5 shrink-0" /><span class="sr-only">
							Già aggiunta
						</span>{:else}<Plus class="size-5 shrink-0" />{/if}
				</Button>
			{:else}
				<p role="status">Nessuna fermata trovata.</p>
			{/each}
		</div>
	</div>
</dialog>
