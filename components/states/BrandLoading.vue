<template>
  <div
    class="brand-loading flex flex-col items-center justify-center px-6 text-center"
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <!-- Marca dentro de dois anéis girando em sentidos opostos. Tudo é transform/opacity
         (compositor): segue animando com a thread principal ocupada montando a tela. -->
    <div class="brand-loading__emblem" aria-hidden="true">
      <span class="brand-loading__glow" />
      <span class="brand-loading__ring brand-loading__ring--outer" />
      <span class="brand-loading__ring brand-loading__ring--inner" />
      <img src="/prysma-mark.svg" alt="" width="64" height="64" class="brand-loading__mark" />
    </div>

    <span class="brand-loading__name mt-7 text-[2.1rem] font-semibold leading-none">PRYMA</span>

    <p class="mt-5 flex items-center gap-2 text-[1rem] font-medium text-ink-muted">
      {{ message }}
      <span class="brand-loading__dots" aria-hidden="true"><i /><i /><i /></span>
    </p>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    message?: string;
  }>(),
  { message: 'Preparando seu conteúdo' },
);
</script>

<style scoped>
.brand-loading {
  background:
    radial-gradient(55% 45% at 50% 42%, rgba(var(--color-blue-dark-rgb), 0.22), transparent 70%),
    radial-gradient(35% 30% at 50% 42%, rgba(var(--color-blue-rgb), 0.08), transparent 75%),
    var(--color-bg);
}

.brand-loading__emblem {
  position: relative;
  display: grid;
  width: 8.5rem;
  height: 8.5rem;
  place-items: center;
}

.brand-loading__glow {
  position: absolute;
  inset: 18%;
  border-radius: 9999px;
  background: radial-gradient(circle, rgba(var(--color-blue-rgb), 0.45), transparent 70%);
  animation: brand-loading-breathe 1.8s ease-in-out infinite alternate !important;
}

/* Anel = borda transparente com dois lados coloridos (funciona em WebView antiga, sem máscara). */
.brand-loading__ring {
  position: absolute;
  border-radius: 9999px;
  border-style: solid;
  border-color: transparent;
}

.brand-loading__ring--outer {
  inset: 0;
  border-width: 0.22rem;
  border-top-color: var(--color-blue);
  border-right-color: rgba(var(--color-blue-rgb), 0.35);
  animation: brand-loading-spin 1.1s linear infinite !important;
}

.brand-loading__ring--inner {
  inset: 0.85rem;
  border-width: 0.14rem;
  border-bottom-color: rgba(176, 107, 255, 0.85);
  border-left-color: rgba(176, 107, 255, 0.25);
  animation: brand-loading-spin 1.7s linear infinite reverse !important;
}

.brand-loading__mark {
  position: relative;
  width: 3.6rem;
  height: 3.6rem;
}

/* Margem no lugar do letter-spacing final: centraliza o nome de verdade. */
.brand-loading__name {
  letter-spacing: 0.34em;
  margin-right: -0.34em;
  color: var(--color-text);
}

.brand-loading__dots {
  display: inline-flex;
  gap: 0.22rem;
}

.brand-loading__dots i {
  display: block;
  width: 0.34rem;
  height: 0.34rem;
  border-radius: 9999px;
  background: var(--color-blue);
  animation: brand-loading-dot 1.2s ease-in-out infinite !important;
}

.brand-loading__dots i:nth-child(2) {
  animation-delay: 0.2s !important;
}

.brand-loading__dots i:nth-child(3) {
  animation-delay: 0.4s !important;
}

@keyframes brand-loading-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes brand-loading-breathe {
  from {
    opacity: 0.45;
    transform: scale(0.9);
  }
  to {
    opacity: 1;
    transform: scale(1.08);
  }
}

@keyframes brand-loading-dot {
  0%,
  100% {
    opacity: 0.25;
    transform: translateY(0);
  }
  50% {
    opacity: 1;
    transform: translateY(-0.2rem);
  }
}

/* Modo desempenho: só os anéis giram (o brilho fica parado). As regras acima vencem o
   `html.perf *` por serem mais específicas; aqui o brilho volta a ficar parado. */
/* `:global(...)` envolve o seletor inteiro: com só `html.perf` dentro, o Vue solta o resto e a
   regra valia para o <html> (app todo esmaecido). */
:global(html.perf .brand-loading__glow) {
  animation: none !important;
  opacity: 0.7;
}

@media (prefers-reduced-motion: reduce) {
  .brand-loading__glow,
  .brand-loading__dots i {
    animation: none !important;
  }
}
</style>
