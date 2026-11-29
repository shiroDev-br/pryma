<template>
  <button
    type="button"
    class="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface/80 px-3 text-[0.8rem] font-medium text-ink focus:outline-none focus-visible:shadow-focus"
    :aria-pressed="on"
    @click="toggle"
  >
    <Icon :name="on ? 'material-symbols:volume-up-rounded' : 'material-symbols:volume-off-rounded'" class="h-4 w-4" aria-hidden="true" />
    Som: {{ on ? 'ligado' : 'desligado' }}
  </button>
</template>

<script setup lang="ts">
import { isSoundEnabled, playSound, setSoundEnabled } from '~/utils/games/sound';

// Lido depois de montar: o servidor não sabe a escolha guardada no aparelho.
const on = ref(true);
onMounted(() => {
  on.value = isSoundEnabled();
});

function toggle(): void {
  on.value = !on.value;
  setSoundEnabled(on.value);
  if (on.value) playSound('flip');
}
</script>
