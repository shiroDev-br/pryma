import { ref, shallowRef } from 'vue';
import { STORAGE_KEYS } from '~/constants';
import { getRepositories } from '~/repositories';
import type { Announcement } from '~/types';

/** Não é tempo real: o aviso chega em até 15 min com o app aberto, ou ao voltar para ele. */
const CHECK_MS = 15 * 60 * 1000;
/** A abertura do app vem primeiro: a 1ª consulta espera a tela inicial assentar. */
const FIRST_CHECK_DELAY_MS = 8_000;
/** Aviso velho não aparece em aparelho novo/reinstalado. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Estado único do app (muda só no cliente, depois de montar). */
const announcement = shallowRef<Announcement | null>(null);
const unseen = ref(false);

let timer: ReturnType<typeof setTimeout> | null = null;
let checkedAt = 0;
let active: () => boolean = () => false;
let started = false;

function readSeen(): number {
  try {
    return Number(window.localStorage.getItem(STORAGE_KEYS.announcementSeen)) || 0;
  } catch {
    return 0;
  }
}

function markSeen(): void {
  unseen.value = false;
  const id = announcement.value?.id;
  if (!id) return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.announcementSeen, String(id));
  } catch {
    // Sem armazenamento: o ponto volta só na próxima abertura do app.
  }
}

async function check(): Promise<void> {
  if (!active() || document.hidden) return;
  checkedAt = Date.now();
  try {
    const latest = await getRepositories().announcements.latest();
    const fresh = latest && Date.now() - Date.parse(latest.createdAt) < MAX_AGE_MS ? latest : null;
    announcement.value = fresh;
    unseen.value = !!fresh && fresh.id > readSeen();
  } catch {
    checkedAt = 0; // rede caída: tenta de novo na próxima volta ao app
  }
}

function schedule(delay: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void check().finally(() => schedule(CHECK_MS));
  }, delay);
}

function onVisibility(): void {
  // Em segundo plano o relógio continua, mas `check` não pergunta nada.
  if (!document.hidden && Date.now() - checkedAt > CHECK_MS) schedule(0);
}

/** Plugin `announcements`: liga a consulta para quem está logado no app (não staff). */
export function startAnnouncements(isActive: () => boolean): void {
  active = isActive;
  if (started) return;
  started = true;
  document.addEventListener('visibilitychange', onVisibility);
  schedule(FIRST_CHECK_DELAY_MS);
}

/** Entrou numa conta: pergunta já, sem esperar a próxima volta. */
export function refreshAnnouncements(): void {
  announcement.value = null;
  unseen.value = false;
  schedule(FIRST_CHECK_DELAY_MS);
}

export function useAnnouncements() {
  return { announcement, unseen, markSeen };
}
