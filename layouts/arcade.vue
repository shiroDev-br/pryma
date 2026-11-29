<template>
  <!--
    Seção de jogos: o console é a moldura. As laterais são painéis de madeira com
    os dois joysticks ligados; eles mexem junto com o controle da TV (só enfeite:
    as teclas continuam indo para a tela). No celular os joysticks de verdade
    ficam dentro de cada jogo, então as laterais somem.
  -->
  <div class="arcade">
    <aside class="arcade-rail arcade-rail--left" aria-hidden="true">
      <span class="arcade-rail__cable" />
      <AtariJoystick class="arcade-rail__stick" :x="stick.x" :y="stick.y" :fire="stick.fire" />
      <span class="arcade-rail__tag">P1</span>
      <!-- Jogos de dois: o QR do celular do Jogador 1 (Teleport de AtariGame). -->
      <div id="arcade-side-left" class="arcade-rail__side" />
    </aside>
    <main class="arcade-main">
      <slot />
    </main>
    <aside class="arcade-rail arcade-rail--right" aria-hidden="true">
      <span class="arcade-rail__cable" />
      <AtariJoystick class="arcade-rail__stick" :x="stick.x" :y="stick.y" :fire="stick.fire" />
      <span class="arcade-rail__tag">P2</span>
      <!-- QR do celular-controle (nos jogos de dois, o do Jogador 2). Teleport de AtariGame. -->
      <div id="arcade-side" class="arcade-rail__side" />
    </aside>
  </div>
</template>

<script setup lang="ts">
import { directionOf, isOkKey } from '~/utils/remoteKeys';

const stick = reactive({ x: 0, y: 0, fire: false });
const held = new Set<string>();

function sync(): void {
  stick.x = held.has('right') ? 1 : held.has('left') ? -1 : 0;
  stick.y = held.has('down') ? 1 : held.has('up') ? -1 : 0;
  stick.fire = held.has('ok');
}

/** Controle que não manda a tecla solta: o bastão volta ao centro sozinho. */
let releaseTimer: ReturnType<typeof setTimeout> | undefined;

function onKeydown(event: KeyboardEvent): void {
  const name = directionOf(event) ?? (isOkKey(event) ? 'ok' : null);
  if (!name) return;
  held.add(name);
  sync();
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    held.clear();
    sync();
  }, 700);
}

function onKeyup(event: KeyboardEvent): void {
  const name = directionOf(event) ?? (isOkKey(event) ? 'ok' : null);
  if (!name) return;
  held.delete(name);
  sync();
}

function onBlur(): void {
  held.clear();
  sync();
}

// Na captura, antes das telas: os jogos param a propagação das setas.
onMounted(() => {
  window.addEventListener('keydown', onKeydown, true);
  window.addEventListener('keyup', onKeyup, true);
  window.addEventListener('blur', onBlur);
});

onBeforeUnmount(() => {
  clearTimeout(releaseTimer);
  window.removeEventListener('keydown', onKeydown, true);
  window.removeEventListener('keyup', onKeyup, true);
  window.removeEventListener('blur', onBlur);
});
</script>

<style>
/* Press Start 2P (OFL, assets/fonts): só baixa quando a seção de jogos aparece. */
@font-face {
  font-family: 'Press Start 2P';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url('~/assets/fonts/press-start-2p-latin.woff2') format('woff2');
}

.arcade {
  --arcade-orange: #e8792b;
  --arcade-amber: #ffb648;
  --arcade-red: #d8352a;
  --arcade-ink: #f3ead8;
  --arcade-muted: rgba(243, 234, 216, 0.62);
  --arcade-panel: #121010;
  --arcade-pixel: 'Press Start 2P', ui-monospace, 'Courier New', monospace;
  /* Foco âmbar, como o resto da seção (vence o tema do revendedor só aqui). */
  --focus-ring: 0 0 0 0.35rem #ffb648, 0 0 1.4rem rgba(232, 121, 43, 0.6);
  position: relative;
  display: flex;
  min-height: var(--app-vh);
  color: var(--arcade-ink);
  background:
    radial-gradient(ellipse at 50% 0%, rgba(232, 121, 43, 0.14), transparent 60%),
    repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.025) 0 1px, transparent 1px 4px),
    #0b0909;
}

.arcade-main {
  position: relative;
  flex: 1;
  min-width: 0;
}

.arcade-pixel {
  font-family: var(--arcade-pixel);
  font-weight: 400;
  letter-spacing: 0.04em;
  line-height: 1.35;
}

/* Laterais: madeira do console + friso preto canelado do lado de dentro. */
.arcade-rail {
  position: sticky;
  top: 0;
  flex: 0 0 auto;
  width: clamp(5rem, 9vw, 9rem);
  height: var(--app-vh);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background:
    repeating-linear-gradient(
      90deg,
      rgba(0, 0, 0, 0.16) 0 2px,
      transparent 2px 9px,
      rgba(255, 220, 170, 0.05) 9px 10px,
      transparent 10px 17px
    ),
    linear-gradient(90deg, #4a2511, #774018 35%, #8a4c1e 55%, #5e3015 85%, #3e1e0d);
}

.arcade-rail--left {
  box-shadow: inset -0.55rem 0 0 #0d0d0d, inset -0.75rem 0 0 #2a2a2a;
}

.arcade-rail--right {
  box-shadow: inset 0.55rem 0 0 #0d0d0d, inset 0.75rem 0 0 #2a2a2a;
}

.arcade-rail__stick {
  position: relative;
  width: 78%;
}

/* O fio sai de cima, como se ligasse no console fora da tela. */
.arcade-rail__cable {
  position: absolute;
  top: 0;
  left: 53%;
  width: 0.28rem;
  height: calc(50% - 2rem);
  border-radius: 0 0 0.2rem 0.2rem;
  background: linear-gradient(90deg, #050505, #2c2c2c, #050505);
}

.arcade-rail__tag {
  margin-top: 0.6rem;
  font-family: var(--arcade-pixel);
  font-size: 0.6rem;
  color: var(--arcade-amber);
  opacity: 0.8;
}

.arcade-rail__side {
  position: absolute;
  bottom: 1.2rem;
  left: 0;
  right: 0;
  display: flex;
  justify-content: center;
  padding: 0 0.9rem;
}

/* Celular e tablet: controles de toque dentro do jogo; em pé não há laterais. */
@media (pointer: coarse), (orientation: portrait) {
  .arcade-rail {
    display: none;
  }
}
</style>
