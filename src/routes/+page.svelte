<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		ArrowDown,
		ArrowUp,
		BusFront,
		Check,
		ChevronRight,
		Pencil,
		Plus,
		Search,
		TrainFront,
		Trash2,
		X,
	} from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import FooterNavigation from '#lib/components/FooterNavigation.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { readIds, readRaw, writeStored } from '#lib/storage.svelte.js';

	const key = 'tqp_home_stops';
	const colorKey = 'tqp_home_color_';
	const nameKey = 'tqp_home_name_';
	const defaults = ['train:trentofs', 'bus:20125', 'train:mezzocorona'];
	const palette: Record<string, string> = {
		Ambra: 'var(--color-amber-400)',
		Turchese: 'var(--color-teal-300)',
		Azzurro: '#7dd3fc',
		Verde: '#86efac',
		Arancio: '#fdba74',
		Rosa: '#fda4af',
		Viola: '#c4b5fd',
		Bianco: '#fafafa',
	};
	const hexColor = /^#[0-9a-f]{6}$/i;
	const batch = 24;
	const rowNameClass =
		'min-w-0 text-xl leading-tight font-medium tracking-tight wrap-anywhere max-xs:text-lg max-[370px]:text-base';

	let { data } = $props();
	let ids = $state(defaults);
	let colors = $state<Record<string, string>>({});
	let names = $state<Record<string, string>>({});
	let editing = $state(false);
	let picking = $state(false);
	let query = $state('');
	let limit = $state(batch);
	let selected = $state({ id: '', label: '', defaultName: '' });
	let draftName = $state('');
	let picker: HTMLDialogElement;
	let colorPicker: HTMLDialogElement;
	let renameDialog: HTMLDialogElement;
	let deleteDialog: HTMLDialogElement;
	let results: HTMLDivElement;

	const catalog = $derived([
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
			detail: code === '20125' ? `${name} · ${code}` : code,
		})),
	]);
	const byId = $derived(new Map(catalog.map((s) => [s.id, s])));
	const sorted = $derived.by(() => {
		const { compare } = new Intl.Collator('it');
		return [...catalog].sort((a, b) => compare(a.name, b.name));
	});
	const search = $derived(query.trim().toLowerCase());
	const matches = $derived(
		search
			? sorted.filter((s) =>
					[s.name, s.detail, s.slug].some((t) => t.toLowerCase().includes(search)),
				)
			: sorted,
	);

	const accent = (id: string) => {
		const c = colors[id];
		return (
			palette[c] ??
			(hexColor.test(c)
				? c
				: id.startsWith('train:')
					? 'var(--color-amber-400)'
					: 'var(--color-teal-300)')
		);
	};
	const hexAccent = (id: string) => {
		const c = accent(id);
		return c.startsWith('#') ? c : c.includes('amber') ? '#ffb900' : '#46ecd5';
	};
	function restoreColor(id: string) {
		const raw = readRaw(colorKey + id) ?? '';
		colors[id] = raw in palette || hexColor.test(raw) ? raw : '';
	}
	function restoreName(id: string) {
		names[id] = (readRaw(nameKey + id) ?? '').trim().slice(0, 60);
	}
	function restore() {
		ids = readIds(key, defaults);
		for (const id of ids) {
			restoreColor(id);
			restoreName(id);
		}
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
	function setColor(color: string, close = true) {
		colors[selected.id] = color;
		writeStored(colorKey + selected.id, color);
		if (close) colorPicker.close();
	}
	function setName(value: string) {
		const trimmed = value.trim().slice(0, 60);
		names[selected.id] = trimmed;
		writeStored(nameKey + selected.id, trimmed);
		renameDialog.close();
	}
	async function openRename(id: string, defaultName: string, mode: string) {
		selected = { id, label: `${defaultName} · ${mode}`, defaultName };
		draftName = names[id] || defaultName;
		await tick();
		renameDialog.showModal();
		renameDialog.querySelector('input')?.select();
	}
	async function openPicker() {
		picking = true;
		query = '';
		limit = batch;
		await tick();
		picker.showModal();
		picker.querySelector('input')?.focus();
	}
	function loadMore(node: HTMLElement) {
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) limit += batch;
			},
			{ root: node.parentElement, rootMargin: '400px' },
		);
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}
</script>

{#snippet dialogHeader(id: string, title: string, close: () => void, cls = '')}
	<div class="flex items-center justify-between {cls}">
		<h2 {id} class={cls ? 'text-xl font-semibold' : 'font-semibold'}>{title}</h2>
		<Button variant="ghost" size="icon" aria-label="Chiudi" onclick={close}>
			<X class="size-5" />
		</Button>
	</div>
{/snippet}

<svelte:window
	onstorage={(e) => {
		if (e.key === key || e.key === null) restore();
		else if (e.key.startsWith(colorKey)) restoreColor(e.key.slice(colorKey.length));
		else if (e.key.startsWith(nameKey)) restoreName(e.key.slice(nameKey.length));
	}}
/>
<svelte:head><title>Le mie fermate · Tra quanto passa</title></svelte:head>

<header>
	<h1 class="page-title">Tra quanto passa<span class="text-amber-400">?</span></h1>
</header>

<main class="mt-3">
	<div class="flex items-center justify-between border-b border-neutral-600">
		<h2 class="text-sm font-medium text-neutral-400">Le mie fermate</h2>
		{#if ids.length || editing}
			<Button
				variant="plain"
				class="min-h-11 min-w-16 text-right text-sm font-medium hover:underline"
				onclick={() => (editing = !editing)}
			>
				{editing ? 'Fine' : 'Modifica'}
			</Button>
		{/if}
	</div>
	<ul>
		{#each ids as id, index (id)}
			{@const stop = byId.get(id)}
			{@const train = id.startsWith('train:')}
			{@const defaultName =
				stop?.name ?? (id === 'bus:20125' ? 'Piazza Dante' : 'Fermata ' + id.slice(4))}
			{@const name = names[id] || defaultName}
			{@const mode = train ? 'Treno' : 'Bus'}
			{#snippet transport()}
				<span
					class="flex w-12 shrink-0 flex-col items-center gap-1 text-[0.6875rem] font-semibold tracking-wider uppercase"
					style:color={accent(id)}
				>
					{#if train}<TrainFront class="size-5" />{:else}<BusFront class="size-5" />{/if}
					{mode}
				</span>
			{/snippet}
			<li class="relative border-b border-white/15">
				<div class:invisible={editing} inert={editing}>
					{#if stop || id === 'bus:20125'}
						<a
							class="flex items-center gap-3 py-4 no-underline hover:bg-white/5 focus-visible:outline-offset-[-3px]"
							href={stop?.train
								? resolve('/treni/[station]/[[departures]]', { station: stop.slug })
								: resolve('/[stop]', { stop: stop?.slug ?? 'stazione' })}
						>
							{@render transport()}
							<span class="grow {rowNameClass}">{name}</span>
							<ChevronRight class="size-4 shrink-0 text-neutral-500" />
						</a>
					{:else}
						<div class="flex items-center gap-4 p-4">
							{@render transport()}
							<span class="grow {rowNameClass}">{name}</span> Non disponibile
						</div>
					{/if}
				</div>
				{#if editing}
					<div class="absolute inset-0 flex items-center">
						{@render transport()}
						<Button
							variant="plain"
							class="ml-3 flex min-h-11 min-w-0 grow items-center gap-1.5 rounded-lg pr-2 text-left hover:bg-white/5"
							aria-label="Rinomina {name} {mode}"
							aria-haspopup="dialog"
							onclick={() => openRename(id, defaultName, mode)}
						>
							<span class="line-clamp-2 {rowNameClass}" title={name}>{name}</span>
							<Pencil class="size-3.5 shrink-0 text-neutral-300" />
						</Button>
						<div
							class="flex shrink-0 items-center max-xs:[&>button]:w-10 max-[370px]:[&>button]:w-9"
						>
							<Button
								variant="ghost"
								size="icon"
								class="gap-1!"
								aria-label="Colore {name} {mode}"
								aria-haspopup="dialog"
								onclick={() => {
									selected = { id, label: `${name} · ${mode}`, defaultName };
									colorPicker.showModal();
								}}
							>
								<span class="size-3.5 rounded-[5px]" style:background-color={accent(id)}></span>
								<Pencil class="size-3.5 text-neutral-300" />
							</Button>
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
								size="icon"
								class="text-rose-300"
								aria-label="Rimuovi {name} {mode}"
								aria-haspopup="dialog"
								onclick={() => {
									selected = { id, label: `${name} · ${mode}`, defaultName };
									deleteDialog.showModal();
								}}
							>
								<Trash2 class="size-5" />
							</Button>
						</div>
					</div>
				{/if}
			</li>
		{:else}
			<li class="py-4 text-neutral-400">Aggiungi una fermata per iniziare.</li>
		{/each}
	</ul>
	<Button
		variant="plain"
		class="flex min-h-14 items-center gap-3 text-base font-medium hover:underline"
		onclick={openPicker}
	>
		<Plus class="mx-3.5 size-5 text-amber-400" />Aggiungi fermata
	</Button>
	{#if data.stale}<Notice title="Elenco autobus non aggiornato">Riprova tra poco.</Notice>{/if}
</main>
<FooterNavigation className="mt-8" isBus={false} />

<dialog
	onclose={() => (picking = false)}
	bind:this={picker}
	aria-labelledby="picker-title"
	class="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-lg border border-neutral-700 bg-neutral-900 text-white backdrop:bg-black/65"
>
	<div class="flex h-[min(85dvh,40rem)] flex-col p-4">
		{@render dialogHeader('picker-title', 'Aggiungi fermata', () => picker.close(), 'mb-3')}
		<label class="relative">
			<Search class="absolute top-3 left-3 size-5 text-muted-foreground" />
			<input
				type="search"
				class="field rounded-md! pl-10! focus-visible:border-amber-400! focus-visible:ring-0!"
				aria-label="Cerca per nome o codice"
				placeholder="Nome o codice"
				bind:value={query}
				oninput={() => {
					limit = batch;
					results.scrollTop = 0;
				}}
			/>
		</label>
		<div
			bind:this={results}
			class="mt-3 [scrollbar-gutter:stable] overflow-y-auto overscroll-contain"
		>
			{#each picking ? matches.slice(0, limit) : [] as stop (stop.id)}
				{@const added = ids.includes(stop.id)}
				<Button
					variant="plain"
					class="flex w-full items-center gap-3 border-b border-white/10 py-3 text-left hover:bg-white/5"
					disabled={added}
					onclick={() => {
						restoreColor(stop.id);
						restoreName(stop.id);
						save([...ids, stop.id]);
						picker.close();
					}}
				>
					{#if stop.train}<TrainFront class="size-5 shrink-0 text-amber-400" />{:else}<BusFront
							class="size-5 shrink-0 text-teal-300"
						/>{/if}
					<span class="grow">
						{stop.name}<span class="block text-sm text-muted-foreground">
							{stop.train ? 'Treno' : 'Bus'}{stop.detail === stop.name ? '' : ' · ' + stop.detail}
						</span>
					</span>
					{#if added}<Check class="size-5 shrink-0" /><span class="sr-only">Già aggiunta</span>
					{:else}<Plus class="size-5 shrink-0" />{/if}
				</Button>
			{:else}
				<p role="status">Nessuna fermata trovata.</p>
			{/each}
			{#if picking && matches.length > limit}
				<button use:loadMore class="min-h-11 w-full text-sm" onclick={() => (limit += batch)}>
					Mostra altre fermate
				</button>
			{/if}
		</div>
	</div>
</dialog>

<dialog
	bind:this={colorPicker}
	aria-labelledby="color-title"
	class="m-auto w-72 max-w-[95vw] rounded-xl border border-white/10 bg-neutral-900 p-4 text-white backdrop:bg-black/65"
>
	{@render dialogHeader('color-title', 'Colore della fermata', () => colorPicker.close())}
	<div class="text-sm text-neutral-300">{selected.label}</div>
	<div class="my-3 grid grid-cols-4 gap-y-1">
		{#each Object.entries(palette) as [name, color] (name)}
			<Button
				variant="plain"
				class="grid h-12 place-items-center"
				aria-label={name}
				title={name}
				aria-pressed={accent(selected.id) === color}
				onclick={() => setColor(name)}
			>
				<span
					class="grid size-8 place-items-center rounded-full text-black"
					style:background-color={color}
				>
					{#if accent(selected.id) === color}<Check class="size-5" />{/if}
				</span>
			</Button>
		{/each}
	</div>
	<label
		class="mb-2 flex min-h-11 cursor-pointer items-center justify-between rounded-xl bg-secondary px-3 text-sm font-medium hover:bg-accent"
	>
		<span>Colore personalizzato</span>
		<input
			type="color"
			aria-label="Colore personalizzato"
			class="size-7 cursor-pointer rounded border-0 bg-transparent p-0"
			value={hexAccent(selected.id)}
			oninput={(e) => setColor(e.currentTarget.value, false)}
		/>
	</label>
	<Button class="w-full" variant="secondary" onclick={() => setColor('')}>Ripristina colore</Button>
</dialog>

<dialog
	bind:this={renameDialog}
	aria-labelledby="rename-title"
	class="m-auto w-80 max-w-[95vw] rounded-xl border border-white/10 bg-neutral-900 p-4 text-white backdrop:bg-black/65"
>
	{@render dialogHeader('rename-title', 'Rinomina fermata', () => renameDialog.close())}
	<div class="text-sm text-neutral-300">{selected.label}</div>
	<form
		class="mt-3 space-y-2"
		onsubmit={(e) => {
			e.preventDefault();
			setName(draftName);
		}}
	>
		<input
			type="text"
			class="field"
			aria-label="Nuovo nome"
			maxlength="60"
			placeholder={selected.defaultName}
			bind:value={draftName}
		/>
		<Button type="submit" class="w-full">Salva</Button>
		<Button class="w-full" variant="secondary" onclick={() => setName('')}>Ripristina nome</Button>
	</form>
</dialog>

<dialog
	bind:this={deleteDialog}
	aria-labelledby="delete-title"
	class="m-auto w-80 max-w-[95vw] rounded-xl border border-white/10 bg-neutral-900 p-4 text-white backdrop:bg-black/65"
>
	{@render dialogHeader('delete-title', 'Rimuovi fermata', () => deleteDialog.close())}
	<p class="mt-2 text-sm text-neutral-300">
		Vuoi rimuovere <strong class="text-white">{selected.label}</strong> dalle tue fermate?
	</p>
	<div class="mt-4 flex gap-2">
		<Button class="flex-1" variant="secondary" onclick={() => deleteDialog.close()}>Annulla</Button>
		<Button
			class="flex-1 bg-rose-500! text-white! hover:bg-rose-400!"
			onclick={() => {
				save(ids.filter((x) => x !== selected.id));
				deleteDialog.close();
			}}
		>
			Rimuovi
		</Button>
	</div>
</dialog>
