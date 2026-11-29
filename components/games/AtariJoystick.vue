<template>
  <!-- Joystick de base quadrada e botão vermelho, desenhado aqui (sem imagem). -->
  <svg class="atari-stick" viewBox="0 0 120 140" :class="{ 'atari-stick--fire': fire }" aria-hidden="true">
    <ellipse cx="60" cy="132" rx="50" ry="6" fill="rgba(0,0,0,.45)" />
    <rect x="12" y="66" width="96" height="64" rx="11" fill="#090909" />
    <rect x="12" y="58" width="96" height="62" rx="11" fill="url(#atari-stick-top)" />
    <rect x="16" y="62" width="88" height="54" rx="8" fill="none" stroke="rgba(255,255,255,.06)" />
    <rect x="22" y="110" width="76" height="2" fill="#d2702c" />
    <!-- Botão vermelho no canto -->
    <circle cx="31" cy="77" r="11" fill="#050505" />
    <circle class="atari-stick__button" cx="31" cy="77" r="8" />
    <ellipse cx="28.5" cy="74" rx="3.2" ry="2" fill="rgba(255,255,255,.35)" />
    <!-- Coifa de borracha e o bastão -->
    <ellipse cx="64" cy="92" rx="19" ry="9.5" fill="#1d1d1d" />
    <ellipse cx="64" cy="91" rx="12" ry="6" fill="#0c0c0c" />
    <g class="atari-stick__shaft" :style="shaftStyle">
      <rect x="58.5" y="30" width="11" height="62" rx="5.5" fill="#141414" />
      <rect x="61" y="33" width="2.6" height="54" rx="1.3" fill="#3b3b3b" />
      <ellipse cx="64" cy="31" rx="5.5" ry="2.8" fill="#2a2a2a" />
    </g>
    <defs>
      <linearGradient id="atari-stick-top" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2e2e2e" />
        <stop offset="1" stop-color="#151515" />
      </linearGradient>
    </defs>
  </svg>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{ x?: number; y?: number; fire?: boolean }>(), { x: 0, y: 0, fire: false });

/** Inclina para o lado da seta; para cima "afasta" (fica mais curto), para baixo vem. */
const shaftStyle = computed(() => ({
  transform: `rotate(${props.x * 17}deg) scaleY(${props.y < 0 ? 0.82 : props.y > 0 ? 1.08 : 1})`,
}));
</script>

<style scoped>
.atari-stick {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

.atari-stick__shaft {
  transform-origin: 64px 92px;
  transition: transform 0.08s ease-out;
}

.atari-stick__button {
  fill: #b91f17;
  transition: fill 0.06s;
}

.atari-stick--fire .atari-stick__button {
  fill: #ff4c37;
}
</style>
