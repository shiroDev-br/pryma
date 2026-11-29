<template>
  <section class="mb-3 rounded-md border border-line bg-surface/50 p-5" aria-labelledby="adult-lock-settings-title">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h2 id="adult-lock-settings-title" class="flex items-center gap-2 font-semibold text-ink">
          <Icon name="material-symbols:lock-outline" class="h-5 w-5 text-blue-light" aria-hidden="true" />
          Senha da categoria adulta
        </h2>
        <p class="mt-1 text-sm text-ink-muted" role="status">{{ statusText }}</p>
      </div>
      <div v-if="configured !== null" class="flex flex-wrap gap-2">
        <button type="button" class="adult-settings-btn adult-settings-btn--main" @click="openFlow">
          {{ configured ? 'Trocar senha' : 'Criar senha' }}
        </button>
        <button v-if="configured" type="button" class="adult-settings-btn" @click="forgot = !forgot">
          Esqueci a senha
        </button>
      </div>
    </div>

    <form v-if="forgot" class="mt-4 flex flex-wrap items-end gap-3" @submit.prevent="reset">
      <label class="min-w-[14rem] flex-1 text-sm text-ink-muted">
        Senha que você usa para entrar no app
        <input
          v-model="password"
          type="password"
          autocomplete="current-password"
          maxlength="128"
          class="mt-1 h-11 w-full rounded-md border border-line bg-elevated px-3 text-ink focus:outline-none focus-visible:shadow-focus"
        />
      </label>
      <button type="submit" class="adult-settings-btn" :disabled="busy || !password">Apagar a senha da categoria</button>
      <p v-if="resetError" class="w-full text-sm text-danger" role="alert">{{ resetError }}</p>
    </form>
  </section>
</template>

<script setup lang="ts">
import { getRepositories } from '~/repositories';
import { toApiError } from '~/utils/errors';

const repository = getRepositories().adultLock;
const { open } = useAdultLock();

/** null = ainda não se sabe (ou sem conexão): sem botão que possa errar. */
const configured = ref<boolean | null>(null);
const failed = ref(false);
const forgot = ref(false);
const password = ref('');
const resetError = ref('');
const busy = ref(false);

const statusText = computed(() => {
  if (failed.value) return 'Não foi possível verificar agora.';
  if (configured.value === null) return 'Verificando…';
  return configured.value
    ? 'Pedida sempre que alguém abre a categoria adulta, nesta conta.'
    : 'Sem senha, a categoria adulta não abre. Crie uma para liberar.';
});

async function openFlow(): Promise<void> {
  if (await open(configured.value ? 'change' : 'create')) {
    configured.value = true;
    forgot.value = false;
  }
}

async function reset(): Promise<void> {
  busy.value = true;
  resetError.value = '';
  try {
    configured.value = (await repository.reset(password.value)).configured;
    forgot.value = false;
    password.value = '';
  } catch (error) {
    const { status } = toApiError(error);
    resetError.value =
      status === 403 ? 'Senha incorreta.' : status === 429 ? 'Muitas tentativas. Espere um minuto.' : 'Sem conexão. Tente de novo.';
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  try {
    configured.value = (await repository.status()).configured;
  } catch {
    failed.value = true;
  }
});
</script>

<style scoped>
.adult-settings-btn {
  height: 2.75rem;
  padding: 0 1rem;
  border-radius: 0.5rem;
  border: 1px solid var(--color-border);
  background: var(--color-surface-elevated);
  color: var(--color-text);
  font-size: 0.9rem;
  font-weight: 600;
}

.adult-settings-btn--main {
  background: var(--color-blue-dark);
}

.adult-settings-btn:disabled {
  opacity: 0.5;
}

.adult-settings-btn:focus {
  outline: none;
}

.adult-settings-btn:focus-visible {
  box-shadow: var(--focus-ring);
}
</style>
