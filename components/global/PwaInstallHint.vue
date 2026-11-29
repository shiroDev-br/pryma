<template>
  <aside
    v-if="visible"
    class="mt-5 flex w-[500px] max-w-full items-start gap-3 rounded-lg border border-line bg-elevated/90 p-4 text-sm text-ink"
    aria-label="Instalar o app no iPhone"
  >
    <Icon name="material-symbols:ios-share-rounded" class="mt-0.5 h-6 w-6 shrink-0 text-blue-light" aria-hidden="true" />
    <p class="min-w-0 flex-1 leading-snug">
      <strong class="block font-semibold">Instale o Pryma no iPhone</strong>
      Toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.
    </p>
    <button type="button" class="shrink-0 rounded-full p-1 text-ink-muted" aria-label="Dispensar" @click="dismiss">
      <Icon name="material-symbols:close-rounded" class="h-5 w-5" aria-hidden="true" />
    </button>
  </aside>
</template>

<script setup lang="ts">
import { Capacitor } from '@capacitor/core';
import { STORAGE_KEYS } from '~/constants';

/** iOS não oferece instalação automática: só dá para explicar o caminho. */
const visible = ref(false);

function isIos(): boolean {
  // iPad em modo desktop se apresenta como Mac, mas tem toque.
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

onMounted(() => {
  const installed = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (Capacitor.isNativePlatform() || installed || !isIos()) return;
  try {
    visible.value = localStorage.getItem(STORAGE_KEYS.pwaHintDismissed) !== '1';
  } catch {
    visible.value = true;
  }
});

function dismiss(): void {
  visible.value = false;
  try {
    localStorage.setItem(STORAGE_KEYS.pwaHintDismissed, '1');
  } catch {
    /* sem storage: volta a aparecer na próxima visita */
  }
}
</script>
