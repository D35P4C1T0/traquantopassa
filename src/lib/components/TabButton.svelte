<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	interface Props {
		text: string;
		isSelected: boolean;
		onClick: () => void;
	}

	let { text, isSelected, onClick }: Props = $props();
</script>

<Button
	aria-pressed={isSelected}
	class="grow"
	variant={isSelected ? 'default' : 'secondary'}
	onclick={onClick}
>
	{text}
</Button>
