<template>
  <div class="tv-safe pb-10 pt-8">
    <header class="arcade-head">
      <NuxtLink
        to="/"
        class="arcade-head__back inline-flex items-center gap-1.5 rounded-sm text-sm focus:outline-none focus-visible:shadow-focus"
      >
        <Icon name="material-symbols:arrow-back-rounded" class="h-4 w-4" aria-hidden="true" />
        Início
      </NuxtLink>

      <div class="arcade-logo">
        <span class="arcade-logo__stripes" aria-hidden="true"><i /><i /><i /><i /></span>
        <h1 class="arcade-logo__name arcade-pixel">Pryma <em>Arcade</em></h1>
        <p class="arcade-logo__sub arcade-pixel">Video computer system · {{ CARTRIDGES.length }} cartuchos</p>
      </div>

      <div class="arcade-head__actions">
        <button
          type="button"
          class="arcade-chip focus:outline-none focus-visible:shadow-focus"
          @click="intro = true"
        >
          <Icon name="material-symbols:movie-rounded" class="h-4 w-4" aria-hidden="true" />
          Abertura
        </button>
        <GameSoundToggle />
      </div>
    </header>

    <!-- O destaque: sozinho no topo, maior, com a estrela. -->
    <div v-if="featured" class="cart-featured">
      <span class="cart-featured__star" aria-hidden="true">
        <Icon name="material-symbols:star-rounded" class="h-full w-full" />
      </span>
      <NuxtLink
        :ref="setFirst"
        :to="featured.to"
        class="cart cart--featured focus:outline-none focus-visible:shadow-focus"
      >
        <span class="cart__ridges" aria-hidden="true" />
        <span class="cart__label">
          <span class="cart__art" :style="{ background: `linear-gradient(170deg, ${featured.from}, ${featured.toColor})` }">
            <PixelArt :layers="featured.art" class="cart__pixels" />
            <span class="cart__badge arcade-pixel">Destaque</span>
          </span>
          <span class="cart__name arcade-pixel">{{ featured.title }}</span>
          <span class="cart__desc">{{ featured.description }}</span>
        </span>
      </NuxtLink>
    </div>

    <ul class="cart-shelf" role="list">
      <li v-for="(cart, index) in shelf" :key="cart.to">
        <NuxtLink
          :ref="index === 0 && !featured ? setFirst : undefined"
          :to="cart.to"
          class="cart focus:outline-none focus-visible:shadow-focus"
        >
          <span class="cart__ridges" aria-hidden="true" />
          <span class="cart__label">
            <span class="cart__art" :style="{ background: `linear-gradient(170deg, ${cart.from}, ${cart.toColor})` }">
              <PixelArt :layers="cart.art" class="cart__pixels" />
              <span class="cart__number arcade-pixel">{{ String(index + 1).padStart(2, '0') }}</span>
              <span v-if="cart.versus" class="cart__versus arcade-pixel">2 jogadores</span>
            </span>
            <span class="cart__name arcade-pixel">{{ cart.title }}</span>
            <span class="cart__desc">{{ cart.description }}</span>
          </span>
        </NuxtLink>
      </li>
    </ul>

    <ArcadeIntro v-if="intro" @done="onIntroDone" />
  </div>
</template>

<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue';
import { CARTRIDGES } from '~/utils/games/arcade/cartridges';

const featured = CARTRIDGES.find((cart) => cart.featured) ?? null;
const shelf = CARTRIDGES.filter((cart) => !cart.featured);

/**
 * A abertura passa ao entrar na seção vindo de fora (não ao voltar de um jogo).
 * Decidido pela rota de origem: `history.state.back` não serve, porque no botão
 * Voltar (router.back) ele aponta para a entrada antes de /jogos, não para o jogo.
 */
definePageMeta({
  layout: 'arcade',
  middleware: [
    (to, from) => {
      useState('arcade.fromGame').value = from.path.startsWith('/jogos/');
    },
  ],
});

const fromGame = useState<boolean>('arcade.fromGame', () => false);
const intro = ref(false);

let firstCard: HTMLElement | null = null;
function setFirst(link: Element | ComponentPublicInstance | null): void {
  firstCard = link && '$el' in link ? (link.$el as HTMLElement) : (link as HTMLElement | null);
}

function onIntroDone(): void {
  intro.value = false;
  void nextTick(() => firstCard?.focus({ preventScroll: true }));
}

onMounted(() => {
  if (!fromGame.value) intro.value = true;
  else firstCard?.focus({ preventScroll: true });
});

useHead({ title: 'Pryma — Jogos' });
</script>

<style scoped>
.arcade-head {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 1rem;
  margin-bottom: 1.8rem;
}

.arcade-head__back {
  justify-self: start;
  color: var(--arcade-muted);
}

.arcade-head__actions {
  justify-self: end;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.6rem;
}

.arcade-chip {
  display: inline-flex;
  height: 2.25rem;
  align-items: center;
  gap: 0.375rem;
  padding: 0 0.75rem;
  border: 1px solid rgba(255, 182, 72, 0.4);
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.5);
  color: var(--arcade-ink);
  font-size: 0.8rem;
  font-weight: 500;
}

/* Logo do console: listras de arco-íris e o nome em pixel. */
.arcade-logo {
  text-align: center;
}

.arcade-logo__stripes {
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
  width: 14rem;
  margin: 0 auto 0.8rem;
}

.arcade-logo__stripes i {
  display: block;
  height: 0.28rem;
  border-radius: 0.2rem;
}

.arcade-logo__stripes i:nth-child(1) { background: #ffd23a; }
.arcade-logo__stripes i:nth-child(2) { background: #ff9a2a; margin: 0 0.8rem; }
.arcade-logo__stripes i:nth-child(3) { background: #f05a2a; margin: 0 1.6rem; }
.arcade-logo__stripes i:nth-child(4) { background: #c8282a; margin: 0 2.4rem; }

.arcade-logo__name {
  font-size: 1.7rem;
  color: var(--arcade-ink);
  text-shadow: 0.15rem 0.15rem 0 #7a2a10;
}

.arcade-logo__name em {
  font-style: normal;
  color: var(--arcade-orange);
}

.arcade-logo__sub {
  margin-top: 0.6rem;
  font-size: 0.55rem;
  color: var(--arcade-muted);
}

/* Destaque no topo: maior, centralizado, com a estrela balançando em cima. */
.cart-featured {
  position: relative;
  display: flex;
  justify-content: center;
  margin: 0.6rem 0 2.2rem;
}

.cart--featured {
  width: min(22rem, 78%);
  box-shadow:
    inset 0 0 0 1px rgba(255, 182, 72, 0.35),
    0 0.55rem 0 #050505,
    0 0 2.2rem rgba(255, 182, 72, 0.28);
}

.cart--featured .cart__art {
  height: 8.5rem;
}

.cart--featured .cart__name {
  font-size: 0.9rem;
  text-align: center;
}

.cart--featured .cart__desc {
  text-align: center;
}

.cart__badge {
  position: absolute;
  top: 0.45rem;
  left: 0.5rem;
  padding: 0.2rem 0.35rem;
  border-radius: 0.2rem;
  background: rgba(0, 0, 0, 0.55);
  color: var(--arcade-amber);
  font-size: 0.45rem;
}

.cart-featured__star {
  position: absolute;
  top: -1.5rem;
  left: 50%;
  z-index: 1;
  width: 2.4rem;
  height: 2.4rem;
  margin-left: -1.2rem;
  color: #ffd23a;
  filter: drop-shadow(0 0 0.5rem rgba(255, 210, 58, 0.7)) drop-shadow(0.12rem 0.12rem 0 #7a2a10);
  animation: star-bob 2.4s ease-in-out infinite;
}

@keyframes star-bob {
  0%,
  100% {
    transform: translateY(0) rotate(-6deg);
  }
  50% {
    transform: translateY(-0.3rem) rotate(6deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cart-featured__star {
    animation: none;
  }
}

/* Estante de cartuchos. */
.cart-shelf {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.4rem 1.1rem;
}

@media (min-width: 640px) {
  .cart-shelf {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .cart-shelf {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

/* TV/landscape: o app escala por rem, então a largura em px não decide. */
@media (orientation: landscape) {
  .cart-shelf {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

.cart {
  position: relative;
  display: block;
  height: 100%;
  padding: 1.05rem 0.7rem 0.75rem;
  border-radius: 0.45rem 0.45rem 0.3rem 0.3rem;
  background: linear-gradient(#232323, #0d0d0d);
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.06),
    0 0.55rem 0 #050505,
    0 0.9rem 1.4rem rgba(0, 0, 0, 0.55);
  transition: transform var(--transition-fast);
}

/* Cresce no lugar (escala mantém o centro): subir o card fazia o vizinho da
   mesma fileira ficar "abaixo" dele, e o ↓ do controle andava para o lado. */
.cart:focus-visible,
.cart:hover {
  transform: scale(1.04);
}

/* Frisos de pegar o cartucho. */
.cart__ridges {
  position: absolute;
  top: 0.3rem;
  left: 0.9rem;
  right: 0.9rem;
  height: 0.45rem;
  background: repeating-linear-gradient(90deg, #333 0 0.16rem, #0c0c0c 0.16rem 0.34rem);
  border-radius: 0.1rem;
}

.cart__label {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  border: 0.16rem solid #e9dfc6;
  border-radius: 0.2rem;
  background: #111;
}

.cart__art {
  position: relative;
  display: flex;
  height: 5.6rem;
  align-items: center;
  justify-content: center;
}

.cart__pixels {
  height: 62%;
  width: auto;
  filter: drop-shadow(0.12rem 0.12rem 0 rgba(0, 0, 0, 0.55));
}

.cart__number {
  position: absolute;
  top: 0.35rem;
  right: 0.4rem;
  font-size: 0.45rem;
  color: rgba(255, 255, 255, 0.75);
}

/* Jogos de confronto: dá para jogar a dois, cada um no celular (QR P1 e QR P2). */
.cart__versus {
  position: absolute;
  left: 0.4rem;
  bottom: 0.35rem;
  padding: 0.18rem 0.32rem;
  border-radius: 0.2rem;
  background: rgba(0, 0, 0, 0.7);
  font-size: 0.42rem;
  color: #5fd3ff;
}

.cart__name {
  padding: 0.6rem 0.55rem 0.3rem;
  font-size: 0.62rem;
  color: var(--arcade-amber);
  line-height: 1.4;
}

.cart__desc {
  padding: 0 0.55rem 0.6rem;
  font-size: 0.72rem;
  line-height: 1.3;
  color: var(--arcade-muted);
}

@media (orientation: portrait) {
  .arcade-head {
    grid-template-columns: 1fr;
    justify-items: center;
  }

  .arcade-head__back,
  .arcade-head__actions {
    justify-self: center;
  }

  .arcade-logo__name {
    font-size: 1.2rem;
  }
}
</style>
