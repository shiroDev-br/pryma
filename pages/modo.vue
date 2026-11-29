<template>
  <div class="tv-safe pb-28 pt-24">
    <header class="mb-8 space-y-6">
      <NuxtLink
        to="/"
        class="inline-flex items-center gap-1.5 text-sm text-ink-muted transition-colors duration-fast hover:text-ink"
      >
        <Icon name="material-symbols:arrow-back-rounded" class="h-4 w-4" aria-hidden="true" />
        Início
      </NuxtLink>

      <div class="space-y-1.5">
        <p class="kicker">Configurações</p>
        <h1 class="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Modo do app</h1>
        <p class="max-w-2xl text-sm text-ink-muted">
          Escolha como o app roda neste aparelho. A troca vale na hora e fica salva.
        </p>
      </div>
    </header>

    <div class="grid gap-4 sm:grid-cols-2" role="radiogroup" aria-label="Modo do app">
      <button
        v-for="option in OPTIONS"
        :key="option.value"
        :ref="(el) => setOptionRef(option.value, el)"
        type="button"
        role="radio"
        class="mode-option relative flex flex-col gap-4 rounded-lg border p-5 text-left transition-colors duration-fast focus:outline-none focus-visible:shadow-focus"
        :class="
          mode === option.value
            ? 'border-blue/70 bg-blue-dark/20'
            : 'border-line bg-surface/60 hover:border-blue-dark/60'
        "
        :aria-checked="mode === option.value"
        @click="setMode(option.value)"
      >
        <span class="flex items-center gap-3">
          <span
            class="grid h-12 w-12 shrink-0 place-items-center rounded-xl border"
            :class="mode === option.value ? 'border-blue/60 bg-blue/15 text-blue-light' : 'border-line bg-bg/60 text-ink-muted'"
            aria-hidden="true"
          >
            <Icon :name="option.icon" class="h-6 w-6" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-lg font-semibold text-ink">{{ option.title }}</span>
            <span class="block text-sm text-ink-muted">{{ option.summary }}</span>
          </span>
          <span
            class="grid h-6 w-6 shrink-0 place-items-center rounded-full border-2"
            :class="mode === option.value ? 'border-blue bg-blue text-[#04101f]' : 'border-line'"
            aria-hidden="true"
          >
            <Icon v-if="mode === option.value" name="material-symbols:check-rounded" class="h-4 w-4" />
          </span>
        </span>

        <ul class="space-y-1.5 text-sm text-ink-muted">
          <li v-for="line in option.details" :key="line" class="flex gap-2">
            <Icon name="material-symbols:check-small-rounded" class="mt-0.5 h-4 w-4 shrink-0 text-blue-light" aria-hidden="true" />
            <span>{{ line }}</span>
          </li>
        </ul>
      </button>
    </div>

    <p class="mt-6 text-sm text-ink-muted" role="status">
      Agora: <span class="font-semibold text-ink">{{ current.title }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
import type { AppMode } from '~/composables/useAppMode';

useHead({ title: 'Pryma — Modo do app' });

const { mode, setMode } = useAppMode();

const OPTIONS: { value: AppMode; title: string; summary: string; icon: string; details: string[] }[] = [
  {
    value: 'performance',
    title: 'Desempenho',
    summary: 'Mais leve: navegação lisa em TV e TV box simples.',
    icon: 'material-symbols:speed-rounded',
    details: [
      'Sem animações nem efeitos de transição',
      'Fundo animado parado (fica a imagem)',
      'Abre direto, sem a vinheta',
      'Listas carregam menos pôsteres por vez',
    ],
  },
  {
    value: 'professional',
    title: 'Profissional',
    summary: 'Completo: todos os efeitos e animações.',
    icon: 'material-symbols:auto-awesome-rounded',
    details: [
      'Animações e transições suaves',
      'Fundo animado em movimento',
      'Vinheta de abertura',
      'Visual completo do app',
    ],
  },
];

const current = computed(() => OPTIONS.find((option) => option.value === mode.value) ?? OPTIONS[1]);

const optionRefs = new Map<AppMode, HTMLElement>();
function setOptionRef(value: AppMode, el: unknown): void {
  if (el instanceof HTMLElement) optionRefs.set(value, el);
}

// Foco no modo atual: o OK no outro troca.
onMounted(() => optionRefs.get(mode.value)?.focus({ preventScroll: true }));
</script>
