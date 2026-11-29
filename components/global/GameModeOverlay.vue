<template>
  <div v-if="visible" class="nv-keep" data-no-spatial>
    <!-- Placar: não recebe foco nem toque, para não atrapalhar o que está na tela. -->
    <div v-if="score && fixture && !screenSaverActive" class="game-score" role="status" aria-live="off">
      <img :src="fixture.home.logo" alt="" class="game-score__logo" decoding="async" />
      <span class="tabular-nums">{{ score.home }} x {{ score.away }}</span>
      <img :src="fixture.away.logo" alt="" class="game-score__logo" decoding="async" />
      <span class="game-score__time tabular-nums">{{ score.label }}</span>
    </div>

    <div v-if="toast" class="game-toast" role="status">
      <p class="game-toast__title">{{ toast.title }}</p>
      <p class="game-toast__detail">{{ toast.detail }}</p>
      <!-- O foco fica no que a pessoa está fazendo: quem responde é a tecla OK, capturada abaixo. -->
      <button v-if="action" type="button" tabindex="-1" class="game-toast__action" @click="open">
        {{ action }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { isOkKey } from '~/utils/remoteKeys';
import { mediaHref } from '~/utils/media';
import { isAdminPath } from '~/utils/staff';

const route = useRoute();
const { score, toast, fixture, dismissToast } = useGameMode();
const { active: screenSaverActive } = useScreenSaver();

const visible = computed(() => !isAdminPath(route.path) && route.path !== '/login');

const target = computed(() => {
  const channel = toast.value?.channel;
  return channel && !route.path.includes(channel.slug) ? channel : null;
});
const coarse = ref(false);
const action = computed(() => {
  if (!target.value) return '';
  return coarse.value ? 'Assistir' : 'OK para assistir';
});

function open(): void {
  if (!target.value) return;
  const href = mediaHref(target.value);
  dismissToast();
  void navigateTo(href);
}

/** Na captura: o OK vale para o aviso, em vez de pausar o filme atrás dele. */
function onKeydown(event: KeyboardEvent): void {
  if (!target.value || !isOkKey(event)) return;
  const typing = (event.target as HTMLElement | null)?.closest?.('input, textarea');
  if (typing) return;
  event.preventDefault();
  event.stopPropagation();
  open();
}

watch(target, (value) => {
  window.removeEventListener('keydown', onKeydown, true);
  if (value) window.addEventListener('keydown', onKeydown, true);
});

useBackLayer(() => toast.value !== null, dismissToast);

onMounted(() => {
  coarse.value = window.matchMedia?.('(pointer: coarse)').matches ?? false;
});

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true));
</script>

<style scoped>
/* Só os dois pedaços, quando existem. Uma camada fixa de tela inteira por cima do vídeo
   gasta memória de vídeo o tempo todo, e isso já apagou a tela em TV fraca (ver AppBackground).
   Fundo sólido: sem backdrop-filter. */
.game-score {
  position: fixed;
  z-index: 70;
  pointer-events: none;
  /* Abaixo do cabeçalho: o centro dele já mostra o escudo do time. */
  top: 3.9rem;
  left: 50%;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.8rem;
  transform: translateX(-50%);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 9999px;
  background: rgba(0, 0, 0, 0.82);
  color: #fff;
  font-size: 0.95rem;
  font-weight: 700;
}

.game-score__logo {
  width: 1.3rem;
  height: 1.3rem;
  object-fit: contain;
}

.game-score__time {
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.75rem;
  font-weight: 600;
}

.game-toast {
  position: fixed;
  z-index: 70;
  top: 3.6rem;
  right: 1.5rem;
  width: 22rem;
  max-width: calc(100% - 2rem);
  padding: 0.9rem 1.1rem;
  border: 1px solid var(--color-blue-light);
  border-radius: 0.75rem;
  background: var(--color-surface-elevated);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
  color: #fff;
}

.game-toast__title {
  font-size: 1.1rem;
  font-weight: 700;
}

.game-toast__detail {
  margin-top: 0.15rem;
  color: var(--color-text-muted);
  font-size: 0.85rem;
}

.game-toast__action {
  display: inline-block;
  margin-top: 0.6rem;
  padding: 0.35rem 0.9rem;
  border-radius: 9999px;
  background: var(--color-blue-dark);
  color: #fff;
  font-size: 0.8rem;
  font-weight: 600;
}
</style>
