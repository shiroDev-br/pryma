<template>
  <div class="login-page flex min-h-[var(--app-vh)] items-center justify-center px-6 py-12">
    <div class="login-inner flex w-full flex-col items-center">
      <!-- Marca — o momento "marquee". -->
      <div class="brand-mark relative mb-7 flex flex-col items-center">
        <div class="relative flex items-center justify-center">
          <div class="mark-glow" aria-hidden="true" />
          <img
            src="/prysma-mark.svg"
            alt=""
            width="60"
            height="60"
            aria-hidden="true"
            class="relative h-[3.75rem] w-[3.75rem]"
          />
        </div>
        <h1 class="wordmark">PRYMA</h1>
      </div>

      <p class="login-tagline mb-9 text-center text-sm text-ink-muted">Sua experiência em outro nível.</p>

      <!-- Credenciais. -->
      <div class="panel mt-4 w-[500px] max-w-full xl:w-[560px]">
        <p class="kicker">Bem-vindo de volta</p>
        <h2 class="mt-3 text-[1.5rem] font-bold leading-none tracking-tight text-ink">Entrar</h2>

        <form class="mt-7 space-y-4" @submit.prevent="submit">
          <label class="block space-y-2">
            <span class="field-label">Usuário</span>
            <input
              v-model="username"
              type="text"
              required
              autocomplete="username"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              autofocus
              placeholder="seu usuário"
              class="field"
            />
          </label>

          <label class="block space-y-2">
            <span class="field-label">Senha</span>
            <div class="relative">
              <input
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                required
                autocomplete="current-password"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                placeholder="••••••••"
                class="field field--password"
              />
              <button
                type="button"
                class="field-eye"
                :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
                @click="showPassword = !showPassword"
              >
                <Icon
                  :name="showPassword ? 'material-symbols:visibility-off-rounded' : 'material-symbols:visibility-rounded'"
                  class="h-5 w-5"
                  aria-hidden="true"
                />
              </button>
            </div>
          </label>

          <p
            v-if="auth.error.value"
            class="rounded-sm border border-danger/40 bg-danger/10 px-3.5 py-3 text-sm text-danger"
            role="alert"
          >
            {{ auth.error.value.message }}
          </p>

          <button type="submit" class="cta" :disabled="auth.status.value === 'pending'">
            <span v-if="auth.status.value === 'pending'" class="cta-spinner" aria-hidden="true" />
            {{ pendingLabel }}
          </button>
        </form>

        <p class="mt-6 text-center text-[0.75rem] text-ink-muted/80">
          Acesso concedido pelo administrador.
        </p>

        <p class="mt-2 text-center text-[0.68rem] tabular-nums text-ink-muted/50">
          Build {{ buildId }}
        </p>
      </div>

      <PwaInstallHint />
    </div>
  </div>
</template>

<script setup lang="ts">
import { isStaff } from '~/utils/staff';
import { deviceCatalogStatus } from '~/utils/deviceCatalog/session';

definePageMeta({ layout: 'auth' });

useHead({ title: 'Pryma — Entrar' });

const auth = useAuth();
/** Cliente de servidor no modo aparelho: no primeiro login o app baixa a lista inteira. */
const pendingLabel = computed(() => {
  if (auth.status.value !== 'pending') return 'Entrar';
  return deviceCatalogStatus.value === 'downloading' ? 'Baixando sua lista…' : 'Entrando…';
});

const { buildId } = useRuntimeConfig().public;

const username = ref('');
const password = ref('');
const showPassword = ref(false);

// O teclado do celular põe maiúscula e espaço por conta própria, e o painel Xtream
// diferencia maiúsculas: "Joao" no lugar de "joao" virava "senha inválida".
async function submit(): Promise<void> {
  auth.clearError();
  const ok = await auth.login({ username: username.value.trim(), password: password.value });
  // Staff digitou a própria conta aqui: o pedido foi explícito, vai pro painel.
  if (ok) await navigateTo(isStaff(auth.user.value) ? '/admin' : '/');
}
</script>

<style scoped>
/* Entrada única — marca e painel revelam juntos (o design system zera a
   animação quando o usuário pede menos movimento). */
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.brand-mark,
.panel {
  animation: rise 0.45s cubic-bezier(0.22, 0.61, 0.36, 1) both;
}

.panel {
  animation-delay: 0.07s;
}

/* Wordmark centrado — compensa o espaço fantasma do letter-spacing final. */
.wordmark {
  margin-top: 1.5rem;
  font-size: 2.75rem;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.28em;
  margin-right: -0.28em;
  color: var(--color-text);
  text-shadow: 0 0 48px rgba(var(--color-blue-rgb), 0.3);
}

/* Marquee: halo azul atrás da marca. */
.mark-glow {
  position: absolute;
  inset: -1.75rem;
  background: radial-gradient(
    circle at 50% 50%,
    rgba(var(--color-blue-rgb), 0.35) 0%,
    rgba(var(--color-blue-rgb), 0.08) 48%,
    transparent 72%
  );
  filter: blur(4px);
  pointer-events: none;
}

/* Painel de vidro — deixa a montanha cinematográfica transparecer por trás. */
.panel {
  position: relative;
  padding: 2rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: linear-gradient(
    165deg,
    rgba(10, 31, 69, 0.55) 0%,
    rgba(6, 20, 45, 0.62) 100%
  );
  backdrop-filter: blur(18px) saturate(1.2);
  -webkit-backdrop-filter: blur(18px) saturate(1.2);
  box-shadow:
    0 24px 80px rgba(0, 0, 0, 0.55),
    inset 0 1px 0 rgba(255, 255, 255, 0.05);
}

/* Brilho sutil no topo do painel (mesma linguagem do card-sheen). */
.panel::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.04), transparent 42%);
  pointer-events: none;
}

.field-label {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--color-text-muted, #a9b9d6);
}

.field {
  width: 100%;
  padding: 0.7rem 0.9rem;
  font-size: 0.9rem;
  color: var(--color-text);
  background: rgba(var(--color-bg-rgb), 0.55);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.field::placeholder {
  color: rgba(169, 185, 214, 0.45);
}

/* Chrome/Safari autofill pinta de amarelo — força o fundo escuro de volta. */
.field:-webkit-autofill,
.field:-webkit-autofill:hover,
.field:-webkit-autofill:focus {
  -webkit-text-fill-color: var(--color-text);
  caret-color: var(--color-text);
  box-shadow: 0 0 0 1000px rgba(var(--color-bg-rgb), 0.95) inset;
  transition: background-color 9999s ease-in-out 0s;
}

.field:focus {
  outline: none;
  border-color: var(--color-blue-dark);
  box-shadow: var(--focus-ring);
}

.field--password {
  padding-right: 2.75rem;
}

.field-eye {
  position: absolute;
  top: 50%;
  right: 0.5rem;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.35rem;
  color: var(--color-text-muted, #a9b9d6);
  background: none;
  border: none;
  cursor: pointer;
  border-radius: var(--radius-sm);
}

.field-eye:hover {
  color: var(--color-text);
}

.field-eye:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

.cta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  width: 100%;
  padding: 0.8rem 1rem;
  font-size: 0.9rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: #fff;
  background: linear-gradient(180deg, var(--color-blue) 0%, var(--color-blue-dark) 100%);
  border: 1px solid rgba(var(--color-blue-light-rgb), 0.35);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast),
    filter var(--transition-fast);
  box-shadow: 0 8px 24px rgba(var(--color-blue-dark-rgb), 0.28);
}

.cta:hover:not(:disabled) {
  filter: brightness(1.08);
  box-shadow: 0 10px 32px rgba(var(--color-blue-dark-rgb), 0.4);
}

.cta:active:not(:disabled) {
  transform: translateY(1px);
}

.cta:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.cta:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring), 0 8px 24px rgba(var(--color-blue-dark-rgb), 0.28);
}

.cta-spinner {
  width: 0.95rem;
  height: 0.95rem;
  border: 2px solid rgba(255, 255, 255, 0.35);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
