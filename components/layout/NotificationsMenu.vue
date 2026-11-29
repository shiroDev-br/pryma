<template>
  <div ref="root" class="relative">
    <button
      type="button"
      class="header-btn relative mr-1.5 sm:mr-2.5"
      :aria-label="hasNews ? 'Notificações, há novidades' : 'Notificações'"
      title="Notificações"
      :aria-expanded="open"
      @click="toggle"
    >
      <Icon name="material-symbols:notifications-outline-rounded" class="h-5 w-5" aria-hidden="true" />
      <span v-if="hasNews" class="notify-dot" aria-hidden="true" />
    </button>

    <div v-if="open" class="notify-menu" role="dialog" aria-label="Notificações">
      <p class="mb-2 text-[0.85rem] font-semibold text-ink">Notificações</p>
      <!-- Aviso do sistema (mandado pelo admin): sempre no topo. -->
      <div v-if="announcement" class="notify-news" :class="{ 'mb-3': events.length }">
        <Icon name="material-symbols:new-releases" class="h-5 w-5 shrink-0 text-blue" aria-hidden="true" />
        <span>
          <span class="block text-[0.85rem] font-semibold text-ink">{{ announcement.message }}</span>
          <span class="block text-[0.72rem] text-ink-muted">{{ announcementDate }}</span>
        </span>
      </div>
      <ul v-if="events.length" class="space-y-2" role="list">
        <li v-for="event in events" :key="event.id">
          <p class="text-[0.85rem] font-semibold text-ink">{{ event.title }}</p>
          <p class="text-[0.75rem] text-ink-muted">{{ event.detail }}</p>
        </li>
      </ul>
      <template v-else-if="!announcement">
        <p class="text-[0.8rem] text-ink-muted">
          {{ hasTeam ? 'Os avisos dos jogos do seu time aparecem aqui.' : 'Escolha um time para receber avisos dos jogos.' }}
        </p>
        <NuxtLink v-if="!hasTeam" to="/team" class="notify-link" @click="open = false">Escolher time</NuxtLink>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useFootballStore } from '~/stores/football';

const { events, unread } = useGameMode();
const { announcement, unseen, markSeen } = useAnnouncements();
const hasNews = computed(() => unread.value || unseen.value);
const announcementDate = computed(() => {
  const value = announcement.value;
  if (!value) return '';
  return new Date(value.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
});
const football = useFootballStore();
const hasTeam = computed(() => football.team !== null);

const open = ref(false);
const root = ref<HTMLElement | null>(null);

function toggle(): void {
  open.value = !open.value;
  if (open.value) {
    unread.value = false;
    markSeen();
  }
}

function onOutside(event: PointerEvent): void {
  if (!root.value?.contains(event.target as Node)) open.value = false;
}

// Só com o menu aberto: fechado, ele não custa nenhum listener.
watch(open, (value) => {
  document.removeEventListener('pointerdown', onOutside);
  if (value) document.addEventListener('pointerdown', onOutside);
});

useBackLayer(() => open.value, () => {
  open.value = false;
});

onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside));
</script>

<style scoped>
.notify-dot {
  position: absolute;
  top: 0.45rem;
  right: 0.45rem;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--color-danger);
}

.notify-menu {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  z-index: 50;
  width: 18rem;
  padding: 0.9rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: 0.75rem;
  background: var(--color-surface-elevated);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
}

.notify-news {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: 0.6rem 0.7rem;
  border-radius: 0.6rem;
  background: rgba(var(--color-blue-rgb), 0.12);
}

.notify-link {
  display: inline-block;
  margin-top: 0.6rem;
  padding: 0.35rem 0.9rem;
  border-radius: 9999px;
  background: var(--color-blue-dark);
  color: #fff;
  font-size: 0.8rem;
  font-weight: 600;
}

.notify-link:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}
</style>
