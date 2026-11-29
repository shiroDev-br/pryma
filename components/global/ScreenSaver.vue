<template>
  <!-- O fundo (imagem ou vídeo) é o próprio AppBackground, que já está na tela:
       nada de segundo decodificador. A página atrás fica `invisible` no layout. -->
  <div class="saver" aria-hidden="true">
    <div class="saver__scrim" />
    <div class="saver__content" :class="`saver__content--${corner}`">
      <p class="saver__clock tabular-nums">{{ clock }}</p>
      <p class="saver__date">{{ date }}</p>

      <div v-if="match" class="saver__match">
        <img :src="match.home.logo" alt="" decoding="async" />
        <span v-if="score" class="saver__score tabular-nums">{{ score.home }} x {{ score.away }}</span>
        <span v-else class="saver__versus">x</span>
        <img :src="match.away.logo" alt="" decoding="async" />
        <span class="saver__when">{{ when }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useFootballStore } from '~/stores/football';

/** Quatro cantos em rodízio: texto parado por horas marca TV antiga. */
const CORNERS = ['bottom-left', 'top-right', 'bottom-right', 'top-left'] as const;

const football = useFootballStore();
const { score } = useGameMode();

const clock = ref('');
const date = ref('');
const corner = ref<(typeof CORNERS)[number]>(CORNERS[0]);
let minutes = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Uma atualização por minuto, na virada: nenhuma animação contínua. */
function tick(): void {
  const now = new Date();
  clock.value = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  date.value = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  if (minutes > 0 && minutes % 5 === 0) {
    corner.value = CORNERS[(CORNERS.indexOf(corner.value) + 1) % CORNERS.length]!;
  }
  minutes += 1;
  timer = setTimeout(tick, (60 - now.getSeconds()) * 1000);
}

/** Só o jogo de hoje ou amanhã, e só enquanto não terminou. */
const match = computed(() => {
  const fixture = football.fixture;
  if (!fixture || !football.team) return null;
  return fixture.timestamp * 1000 > Date.now() - 3 * 60 * 60 * 1000 ? fixture : null;
});

const when = computed(() => {
  if (score.value) return score.value.label;
  const fixture = match.value;
  if (!fixture) return '';
  const kickoff = new Date(fixture.timestamp * 1000);
  const today = kickoff.toDateString() === new Date().toDateString();
  const hour = kickoff.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return today ? `Hoje, ${hour}` : `${kickoff.toLocaleDateString('pt-BR', { weekday: 'short' })}, ${hour}`;
});

onMounted(tick);
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>

<style scoped>
.saver {
  position: fixed;
  inset: 0;
  z-index: 60;
}

.saver__scrim {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.25);
}

.saver__content {
  position: absolute;
  color: #fff;
  text-shadow: 0 0.1rem 0.8rem rgba(0, 0, 0, 0.7);
}

.saver__content--bottom-left { bottom: 3rem; left: 3rem; }
.saver__content--top-right { top: 3rem; right: 3rem; text-align: right; }
.saver__content--bottom-right { bottom: 3rem; right: 3rem; text-align: right; }
.saver__content--top-left { top: 3rem; left: 3rem; }

.saver__clock {
  font-size: 5rem;
  font-weight: 700;
  line-height: 1;
}

.saver__date {
  margin-top: 0.4rem;
  font-size: 1.2rem;
}

.saver__date::first-letter {
  text-transform: uppercase;
}

.saver__match {
  display: inline-flex;
  align-items: center;
  margin-top: 1rem;
  padding: 0.5rem 1rem;
  border-radius: 9999px;
  background: rgba(0, 0, 0, 0.6);
  font-size: 1.1rem;
  font-weight: 600;
}

.saver__match img {
  width: 2rem;
  height: 2rem;
  object-fit: contain;
}

.saver__score,
.saver__versus {
  margin: 0 0.6rem;
}

.saver__when {
  margin-left: 0.9rem;
  color: rgba(255, 255, 255, 0.8);
  font-size: 0.95rem;
}
</style>
