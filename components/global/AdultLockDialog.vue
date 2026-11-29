<template>
  <div class="fixed inset-0 z-[200] flex items-center justify-center bg-black/90 p-4" @click.self="cancel">
    <!-- role/aria-modal: o motor espacial só navega aqui dentro. -->
    <div
      ref="dialogEl"
      class="w-full max-w-sm rounded-xl border border-line bg-surface p-5 text-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="adult-lock-title"
      @keydown="onKeydown"
    >
      <Icon name="material-symbols:lock-outline" class="mx-auto h-9 w-9 text-blue-light" aria-hidden="true" />
      <h2 id="adult-lock-title" class="mt-2 text-lg font-bold text-ink">{{ title }}</h2>

      <template v-if="needsSetup">
        <p class="mt-2 text-sm text-ink-muted">Para abrir esta categoria, crie uma senha na aba Sobre.</p>
        <div class="mt-5 flex gap-3">
          <button ref="firstEl" type="button" class="adult-action" @click="cancel">Cancelar</button>
          <button type="button" class="adult-action adult-action--main" @click="goToAbout">Ir para Sobre</button>
        </div>
      </template>

      <template v-else>
        <div class="mt-4 flex justify-center gap-3" role="img" :aria-label="`${digits.length} de ${PIN_LENGTH} números`">
          <span
            v-for="index in PIN_LENGTH"
            :key="index"
            class="h-3.5 w-3.5 rounded-full border border-ink-muted"
            :class="{ 'border-blue-light bg-blue-light': index <= digits.length }"
          />
        </div>
        <p class="mt-3 min-h-[1.25rem] text-sm" :class="message ? 'text-danger' : 'text-ink-muted'" role="status">
          {{ message || (busy ? 'Conferindo…' : '') }}
        </p>

        <div class="mt-2 grid grid-cols-3 gap-2">
          <button
            v-for="key in KEYS"
            :key="key"
            :ref="key === '5' ? setFirst : undefined"
            type="button"
            class="adult-key"
            :aria-label="key === ERASE ? 'Apagar' : key === CLOSE ? 'Cancelar' : key"
            @click="press(key)"
          >
            <Icon v-if="key === ERASE" name="material-symbols:backspace-outline" class="mx-auto h-6 w-6" aria-hidden="true" />
            <Icon v-else-if="key === CLOSE" name="material-symbols:close-rounded" class="mx-auto h-6 w-6" aria-hidden="true" />
            <template v-else>{{ key }}</template>
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue';
import { getRepositories } from '~/repositories';
import { toApiError } from '~/utils/errors';

const PIN_LENGTH = 4;
const ERASE = 'erase';
const CLOSE = 'close';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', CLOSE, '0', ERASE];
/** Controle com números: KEYCODE_0 a KEYCODE_9 do Android, quando a tecla vem sem nome. */
const ANDROID_DIGIT_BASE = 7;

type Step = 'current' | 'new' | 'confirm';

const STEP_TITLE: Record<Step, string> = {
  current: 'Digite a senha atual',
  new: 'Crie uma senha de 4 números',
  confirm: 'Repita a nova senha',
};

const { dialog, finish } = useAdultLock();
const repository = getRepositories().adultLock;
const flow = dialog.value?.flow ?? 'unlock';

const dialogEl = ref<HTMLElement | null>(null);
const firstEl = ref<HTMLElement | null>(null);
const digits = ref('');
const message = ref('');
const busy = ref(false);
const needsSetup = ref(false);
const step = ref<Step>(flow === 'create' ? 'new' : 'current');
let currentPin: string | null = null;
let newPin = '';
let previousFocus: HTMLElement | null = null;

const title = computed(() => {
  if (needsSetup.value) return 'Categoria com senha';
  return flow === 'unlock' ? 'Digite a senha' : STEP_TITLE[step.value];
});

function setFirst(element: Element | ComponentPublicInstance | null): void {
  firstEl.value = element as HTMLElement | null;
}

function fail(error: unknown): void {
  const { status } = toApiError(error);
  if (status === 429) message.value = 'Muitas tentativas. Espere um minuto.';
  else if (status === 403) message.value = 'Senha errada.';
  else message.value = 'Sem conexão. Tente de novo.';
  digits.value = '';
}

async function submit(pin: string): Promise<void> {
  if (flow !== 'unlock' && step.value === 'current') {
    currentPin = pin;
    step.value = 'new';
    digits.value = '';
    return;
  }
  if (flow !== 'unlock' && step.value === 'new') {
    newPin = pin;
    step.value = 'confirm';
    digits.value = '';
    return;
  }
  if (flow !== 'unlock' && pin !== newPin) {
    message.value = 'As senhas não são iguais.';
    step.value = 'new';
    digits.value = '';
    return;
  }

  busy.value = true;
  try {
    if (flow === 'unlock') await repository.unlock(pin);
    else await repository.setPin(pin, currentPin);
    finish(true);
  } catch (error) {
    fail(error);
    // Troca recusada: a senha atual é que estava errada.
    if (flow === 'change' && toApiError(error).status === 403) step.value = 'current';
  } finally {
    busy.value = false;
  }
}

function typeDigit(digit: string): void {
  if (busy.value || digits.value.length >= PIN_LENGTH) return;
  message.value = '';
  digits.value += digit;
  if (digits.value.length === PIN_LENGTH) void submit(digits.value);
}

function erase(): void {
  if (!busy.value) digits.value = digits.value.slice(0, -1);
}

function press(key: string): void {
  if (key === CLOSE) cancel();
  else if (key === ERASE) erase();
  else typeDigit(key);
}

function cancel(): void {
  finish(false);
}

function goToAbout(): void {
  finish(false);
  void navigateTo('/about');
}

/** Teclado físico e controle com números. O resto (setas, OK) fica com o motor espacial. */
function onKeydown(event: KeyboardEvent): void {
  const fromCode = event.keyCode - ANDROID_DIGIT_BASE;
  const digit = /^\d$/.test(event.key) ? event.key : fromCode >= 0 && fromCode <= 9 && !event.key ? String(fromCode) : null;
  if (digit && !needsSetup.value) {
    event.preventDefault();
    typeDigit(digit);
  } else if (event.key === 'Backspace' && digits.value) {
    event.preventDefault();
    event.stopPropagation();
    erase();
  } else if (event.key === 'Escape' || event.key === 'Backspace') {
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }
}

useBackLayer(() => !!dialog.value, cancel);

onMounted(async () => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  firstEl.value?.focus({ preventScroll: true });
  if (flow !== 'unlock') return;
  try {
    const { configured } = await repository.status();
    needsSetup.value = !configured;
    await nextTick();
    firstEl.value?.focus({ preventScroll: true });
  } catch (error) {
    fail(error);
  }
});

onBeforeUnmount(() => {
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
});
</script>

<style scoped>
.adult-key,
.adult-action {
  border-radius: 0.5rem;
  border: 1px solid var(--color-border);
  background: var(--color-surface-elevated);
  color: var(--color-text);
  font-weight: 600;
}

.adult-key {
  height: 3rem;
  font-size: 1.25rem;
}

.adult-action {
  flex: 1;
  height: 2.75rem;
}

.adult-action--main {
  background: var(--color-blue-dark);
}

.adult-key:focus,
.adult-action:focus {
  outline: none;
}

.adult-key:focus-visible,
.adult-action:focus-visible {
  box-shadow: var(--focus-ring);
}
</style>
