<template>
  <div class="tv-safe pb-8 pt-8">
    <div class="mx-auto flex w-full max-w-[56rem] flex-col items-center">
      <header class="mb-4 flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div>
          <NuxtLink
            to="/jogos"
            class="arcade-back inline-flex items-center gap-1.5 rounded-sm text-sm focus:outline-none focus-visible:shadow-focus"
          >
            <Icon name="material-symbols:arrow-back-rounded" class="h-4 w-4" aria-hidden="true" />
            Jogos
          </NuxtLink>
          <h1 class="arcade-pixel arcade-shell__title">{{ title }}</h1>
        </div>
        <GameSoundToggle class="ml-auto" />
        <dl class="flex gap-6 text-right">
          <div>
            <dt class="arcade-shell__label">{{ scoreLabel }}</dt>
            <dd class="arcade-pixel arcade-shell__score" aria-live="off">{{ score }}</dd>
          </div>
          <div v-if="!hideBest">
            <dt class="arcade-shell__label">Recorde</dt>
            <dd class="arcade-pixel arcade-shell__score arcade-shell__score--best">{{ best || '—' }}</dd>
          </div>
        </dl>
      </header>

      <slot />

      <p class="arcade-shell__hint mt-3 text-center text-[0.85rem]">{{ hint }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string;
    hint: string;
    /** Número, ou o placar de dois jogadores ("3 × 2"). */
    score: number | string;
    best: number;
    scoreLabel?: string;
    /** Partida de dois jogadores: sem recorde. */
    hideBest?: boolean;
  }>(),
  { scoreLabel: 'Pontos', hideBest: false },
);
</script>

<style scoped>
.arcade-back {
  color: var(--arcade-muted);
}

.arcade-shell__title {
  margin-top: 0.35rem;
  font-size: 1.3rem;
  color: var(--arcade-amber);
  text-shadow: 0.12rem 0.12rem 0 #7a2a10;
}

.arcade-shell__label {
  font-size: 0.75rem;
  color: var(--arcade-muted);
}

.arcade-shell__score {
  margin-top: 0.3rem;
  font-size: 1.05rem;
  color: var(--arcade-ink);
}

.arcade-shell__score--best {
  color: var(--arcade-orange);
}

.arcade-shell__hint {
  color: var(--arcade-muted);
}
</style>
