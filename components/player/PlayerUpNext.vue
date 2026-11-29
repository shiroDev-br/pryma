<template>
  <section
    class="up-next pointer-events-auto absolute bottom-36 right-4 z-30 w-[22rem] max-w-[calc(100%-2rem)] p-4 sm:right-8"
    aria-label="Próximo episódio"
    role="dialog"
  >
    <div class="flex items-center gap-3">
      <div class="relative w-32 shrink-0 overflow-hidden rounded-lg border border-white/10">
        <img
          v-if="episode.thumbnailUrl"
          :src="episode.thumbnailUrl"
          :alt="episode.title"
          class="aspect-video w-full object-cover"
        />
        <div v-else class="grid aspect-video w-full place-items-center bg-[#0a2246]">
          <HudIcon name="play" class="h-6 w-6 text-blue/70" />
        </div>
      </div>
      <div class="min-w-0 flex-1">
        <p class="text-xs font-semibold uppercase tracking-wider text-white/60">Próximo episódio</p>
        <p class="mt-1 line-clamp-2 text-sm font-semibold text-white">{{ episode.title }}</p>
        <p class="mt-1 text-xs text-white/70">Começa quando este terminar</p>
      </div>
    </div>

    <div class="mt-3 flex gap-2">
      <button
        type="button"
        class="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-blue px-4 py-2.5 text-sm font-semibold text-[#04101f] transition hover:bg-blue-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        @click="$emit('play')"
      >
        <HudIcon name="play" class="h-4 w-4" />
        Assistir agora
      </button>
      <button
        type="button"
        class="rounded-full border border-white/25 px-4 py-2.5 text-sm font-medium text-white/90 transition hover:border-white/50 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        @click="$emit('cancel')"
      >
        Cancelar
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { MediaSummary } from '~/types/media';

defineProps<{
  episode: MediaSummary;
}>();

defineEmits<{
  play: [];
  cancel: [];
}>();

// Sem foco automático: o card fica até 3 min na tela e ←/→ seguem avançando o vídeo (↓ chega nele).
</script>

<style scoped>
.up-next {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 1rem;
  background: rgba(6, 20, 45, 0.95);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55);
  animation: up-next-rise 0.35s ease-out both;
}

@keyframes up-next-rise {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .up-next {
    animation: none;
  }
}
</style>
