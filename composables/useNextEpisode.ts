import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { STORAGE_KEYS } from '~/constants';
import { getRepositories } from '~/repositories';
import type { MediaDetail, MediaSummary } from '~/types';

/** O card "Próximo episódio" aparece a isto do fim. */
const UP_NEXT_BEFORE_END_SEC = 180;

/**
 * "Ainda está assistindo?": passaram tantos episódios seguidos sem ninguém mexer no controle
 * (nem toque), o seguinte abre pausado. Vale entre telas (cada episódio é uma página nova).
 */
const IDLE_EPISODES_LIMIT = 2;
/** Episódios seguidos que acabaram sem interação. */
let idleEpisodes = 0;
/** Episódio aberto sozinho pelo fim do anterior (outro = a pessoa escolheu: zera a conta). */
let autoOpenedId: string | null = null;
/** Episódio que deve abrir pausado. */
let holdId: string | null = null;

function readAutoPause(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.autoPauseEpisodes) !== '0';
  } catch {
    return true;
  }
}

/** Chave "Pausa automática" (ligada por padrão; fica salva no aparelho). */
export const autoPauseEpisodes = ref(typeof window !== 'undefined' ? readAutoPause() : true);

export function setAutoPauseEpisodes(enabled: boolean): void {
  autoPauseEpisodes.value = enabled;
  try {
    localStorage.setItem(STORAGE_KEYS.autoPauseEpisodes, enabled ? '1' : '0');
  } catch {
    // Sem storage: vale até fechar o app.
  }
}
export interface UseNextEpisodeOptions {
  currentTime: () => number;
  duration: () => number;
  /**
   * Solta o stream atual antes de abrir o próximo. A tela nova monta antes da
   * antiga desmontar: com a conexão do episódio anterior aberta, o provedor
   * (uma conexão por conta) recusava o próximo e ele não tocava.
   */
  beforeLeave: () => void;
}

/**
 * Próximo episódio da coletânea — card no overlay pausado e, 3 min antes do fim,
 * o aviso ("Assistir agora" / "Cancelar"). Passa sozinho só quando o episódio
 * acaba de vez; "Cancelar" fica no episódio.
 *
 * `media` é a mídia atual; o watcher zera o card a cada troca e só preenche se
 * a página ainda estiver na mesma mídia (guarda contra corrida de requests).
 */
export function useNextEpisode(media: () => MediaDetail | null, playback: UseNextEpisodeOptions) {
  const nextEpisode = ref<MediaSummary | null>(null);
  /** "Cancelar" vale até o fim deste episódio. */
  const cancelled = ref(false);
  /** Alguém mexeu no controle (ou tocou na tela) durante este episódio. */
  let interacted = false;

  function onInteraction(): void {
    interacted = true;
  }

  onMounted(() => {
    window.addEventListener('keydown', onInteraction, true);
    window.addEventListener('pointerdown', onInteraction, true);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onInteraction, true);
    window.removeEventListener('pointerdown', onInteraction, true);
  });

  /**
   * Episódio seguinte da coletânea (`?series=` ordenado por temporada/episódio).
   * Segue o cursor quando a série tem mais que uma página de episódios.
   */
  async function findNextEpisode(seriesId: string, currentId: string): Promise<MediaSummary | null> {
    const repository = getRepositories().media;
    let cursor: string | null = null;

    for (let page = 0; page < 5; page += 1) {
      const result = await repository.listMedia({ series: seriesId, sort: 'episode', limit: 100, cursor });
      const index = result.items.findIndex((item) => item.id === currentId);

      if (index >= 0) {
        if (index + 1 < result.items.length) return result.items[index + 1];
        if (!result.nextCursor) return null;
        const next = await repository.listMedia({ series: seriesId, sort: 'episode', limit: 100, cursor: result.nextCursor });
        return next.items[0] ?? null;
      }

      if (!result.nextCursor) return null;
      cursor = result.nextCursor;
    }

    return null;
  }

  watch(
    () => media()?.id,
    (id) => {
      // Ainda carregando o detalhe: espera o id (senão perdia o "abriu sozinho").
      if (!id) return;
      interacted = false;
      if (id !== autoOpenedId) {
        idleEpisodes = 0;
        holdId = null;
      }
      autoOpenedId = null;
    },
    { immediate: true },
  );

  watch(media, async (value) => {
    nextEpisode.value = null;
    cancelled.value = false;
    if (!value?.seriesId) return;

    const requestedId = value.id;

    try {
      const next = await findNextEpisode(value.seriesId, requestedId);
      if (media()?.id === requestedId) nextEpisode.value = next;
    } catch {
      /* série inexistente/erro — sem card de próximo episódio */
    }
  });

  /** Faltam 3 min (ou menos): o card aparece — some se a pessoa voltar o vídeo. */
  const nearEnd = computed(() => {
    const duration = playback.duration();
    return duration > 0 && duration - playback.currentTime() <= UP_NEXT_BEFORE_END_SEC;
  });

  const upNextVisible = computed(() => !!nextEpisode.value && nearEnd.value && !cancelled.value);

  function cancelUpNext(): void {
    cancelled.value = true;
  }

  /**
   * Acabou o episódio: passa para o próximo (a menos que tenha cancelado). Depois de
   * `IDLE_EPISODES_LIMIT` episódios sem ninguém mexer, o próximo abre pausado.
   */
  function onEnded(): void {
    const next = nextEpisode.value;
    if (!next || cancelled.value) return;
    idleEpisodes = interacted ? 0 : idleEpisodes + 1;
    if (autoPauseEpisodes.value && idleEpisodes >= IDLE_EPISODES_LIMIT) {
      idleEpisodes = 0;
      holdId = next.id;
    }
    autoOpenedId = next.id;
    go(next);
  }

  /** A pessoa escolheu o próximo (card de pausa, "Assistir agora"): toca na hora. */
  function openNext(): void {
    if (!nextEpisode.value) return;
    idleEpisodes = 0;
    holdId = null;
    go(nextEpisode.value);
  }

  /** Este episódio abriu sozinho depois de episódios sem interação: começa pausado (uma vez). */
  function takeHold(id: string): boolean {
    if (holdId !== id) return false;
    holdId = null;
    return true;
  }

  function go(next: MediaSummary): void {
    playback.beforeLeave();
    // Troca no lugar: com push, cada episódio aberto pelo card de pausa virava
    // uma entrada no histórico e o Voltar ia desfilando os episódios anteriores
    // em vez de voltar pra página da série.
    navigateTo(`/medias/${next.slug}`, { replace: true });
  }

  return { nextEpisode, openNext, upNextVisible, cancelUpNext, onEnded, takeHold };
}
