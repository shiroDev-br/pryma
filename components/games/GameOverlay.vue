<template>
  <!-- Fundo sólido: sem backdrop-filter em TV fraca. -->
  <div class="game-overlay absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center" role="alert">
    <p class="arcade-pixel game-overlay__title">{{ title }}</p>
    <p v-if="detail" class="game-overlay__detail text-[0.95rem]">{{ detail }}</p>
    <button
      ref="actionEl"
      type="button"
      class="game-overlay__again mt-1 inline-flex h-11 items-center gap-2 rounded-full px-6 text-[0.95rem] font-semibold focus:outline-none focus-visible:shadow-focus"
      @click="emit('again')"
    >
      <Icon name="material-symbols:replay-rounded" class="h-5 w-5" aria-hidden="true" />
      Jogar de novo
    </button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ title: string; detail?: string }>();
const emit = defineEmits<{ again: [] }>();

const actionEl = ref<HTMLElement | null>(null);
onMounted(() => actionEl.value?.focus({ preventScroll: true }));
</script>

<style scoped>
.game-overlay {
  background: rgba(8, 6, 6, 0.88);
}

.game-overlay__title {
  font-size: 1.15rem;
  color: var(--arcade-amber, #ffb648);
  text-shadow: 0.1rem 0.1rem 0 #7a2a10;
}

.game-overlay__detail {
  color: var(--arcade-ink, #f3ead8);
}

.game-overlay__again {
  background: var(--arcade-red, #d8352a);
  color: #fff;
}
</style>
