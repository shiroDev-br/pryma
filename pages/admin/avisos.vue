<template>
  <div>
    <AdminPageHeader title="Avisos" subtitle="Notificação no sino do app de todos os clientes" />

    <p v-if="sentMessage" class="adm-alert adm-alert--success mb-6" role="status">{{ sentMessage }}</p>

    <section class="adm-card mb-6 p-5">
      <h2 class="text-base font-bold">Atualização nova</h2>
      <p class="mt-1 max-w-[42rem] text-sm leading-relaxed text-ink-muted">
        Manda <strong class="text-ink">“Atualização nova!”</strong> para o sino de notificações de todos os clientes,
        com o ponto vermelho. Chega em até 15 minutos para quem está com o app aberto, e na hora para quem abrir o app
        depois. Fica no sino por 7 dias.
      </p>
      <button type="button" class="adm-btn adm-btn--primary mt-4" @click="openConfirm">
        <Icon name="material-symbols:campaign-rounded" class="h-4 w-4" aria-hidden="true" />
        Enviar “Atualização nova!”
      </button>
    </section>

    <h2 class="mb-3 text-base font-bold">Enviados</h2>
    <div class="adm-card overflow-x-auto">
      <LoadingState v-if="status === 'pending'" class="px-5" message="Carregando avisos…" />
      <p v-else-if="status === 'error'" class="adm-alert adm-alert--error m-4">{{ errorMessage }}</p>
      <p v-else-if="!items.length" class="px-5 py-10 text-center text-sm text-ink-muted">Nenhum aviso enviado ainda.</p>
      <table v-else class="adm-table adm-table--stack">
        <thead>
          <tr>
            <th>Aviso</th>
            <th>Enviado por</th>
            <th>Quando</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in items" :key="item.id">
            <td data-label="Aviso">{{ item.message }}</td>
            <td class="text-ink-muted" data-label="Enviado por">{{ item.createdBy ?? '—' }}</td>
            <td class="whitespace-nowrap text-ink-muted" data-label="Quando">{{ formatDateTime(item.createdAt) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <AdminConfirmDialog
      :open="confirming"
      title="Enviar para todos os clientes?"
      confirm-label="Sim, enviar para todos"
      :pending="sending"
      :error="sendError"
      @confirm="send"
      @cancel="confirming = false"
    >
      Todos os clientes vão ver <strong>“Atualização nova!”</strong> no sino de notificações. Não dá para desfazer.
    </AdminConfirmDialog>
  </div>
</template>

<script setup lang="ts">
import { getRepositories } from '~/repositories';
import { toApiError } from '~/utils/errors';
import { formatDateTime } from '~/utils/adminFormat';
import type { RequestStatus, SentAnnouncement } from '~/types';

definePageMeta({ layout: 'admin', middleware: 'admin', adminOnly: true });

useHead({ title: 'Avisos — Painel Pryma' });

const items = ref<SentAnnouncement[]>([]);
const status = ref<RequestStatus>('pending');
const errorMessage = ref('');

async function load(): Promise<void> {
  try {
    items.value = (await getRepositories().admin.listAnnouncements()).items;
    status.value = 'success';
  } catch (err) {
    errorMessage.value = toApiError(err).message;
    status.value = 'error';
  }
}

onMounted(() => load());

const confirming = ref(false);
const sending = ref(false);
const sendError = ref('');
const sentMessage = ref('');

function openConfirm(): void {
  sendError.value = '';
  sentMessage.value = '';
  confirming.value = true;
}

async function send(): Promise<void> {
  if (sending.value) return;
  sending.value = true;
  sendError.value = '';
  try {
    const sent = await getRepositories().admin.sendUpdateAnnouncement();
    items.value = [sent, ...items.value];
    status.value = 'success';
    confirming.value = false;
    sentMessage.value = `Enviado às ${formatDateTime(sent.createdAt)}. Os clientes veem no sino em até 15 minutos.`;
  } catch (err) {
    sendError.value = toApiError(err).message;
  } finally {
    sending.value = false;
  }
}
</script>
