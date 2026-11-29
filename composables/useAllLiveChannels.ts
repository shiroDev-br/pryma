import { watch } from 'vue';
import { getRepositories } from '~/repositories';
import { isAdultCategory } from '~/utils/adult';
import { channelGroupName, compareChannelTitles, compareLiveGroups } from '~/utils/live';
import type { PaginatedFetcher } from '~/composables/usePaginatedQuery';
import type { Category, MediaSummary } from '~/types';

/** Posição em "Todos": índice do grupo e o cursor dentro dele. */
interface AllCursor {
  group: number;
  inner: string | null;
}

function decode(cursor: string | null): AllCursor {
  if (!cursor) return { group: 0, inner: null };
  try {
    const parsed = JSON.parse(cursor) as AllCursor;
    return { group: Number(parsed.group) || 0, inner: parsed.inner ?? null };
  } catch {
    return { group: 0, inner: null };
  }
}

/**
 * Páginas de "Todos os canais": todos os grupos da coluna da esquerda, na mesma
 * ordem dela (abertos, esportes… adulto fora), cada um em ordem alfabética.
 *
 * Em ordem alfabética única, os canais de evento ("05/11 14:30 …", "(04) ⏰ …")
 * vinham antes de tudo e a lista parecia ter só Disney/ESPN. Continua paginado:
 * desenhar milhares de linhas de uma vez trava o Fire Stick.
 */
export function useAllLiveChannels(options: {
  groups: () => Category[];
  /** Categorias já chegaram (antes disso a ordem dos grupos não existe). */
  ready: () => boolean;
  pageSize: number;
}): PaginatedFetcher<MediaSummary> {
  const repository = getRepositories().media;

  function orderedGroups(): Category[] {
    return options
      .groups()
      .filter((category) => !isAdultCategory(category.slug) && category.itemCount > 0)
      .map((category) => ({ category, name: channelGroupName(category.name) }))
      .sort((a, b) => compareLiveGroups({ name: a.name, adult: false }, { name: b.name, adult: false }))
      .map(({ category }) => category);
  }

  function whenReady(signal: AbortSignal): Promise<void> {
    if (options.ready()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const stop = watch(options.ready, (ready) => {
        if (!ready) return;
        stop();
        resolve();
      });
      signal.addEventListener('abort', () => {
        stop();
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  }

  /** Canal em vários grupos (o painel manda `category_ids`) aparece uma vez só em "Todos". */
  let listed = new Set<string>();

  return async (cursor, signal) => {
    await whenReady(signal);
    if (!cursor) listed = new Set();
    const groups = orderedGroups();
    const total = groups.reduce((sum, category) => sum + category.itemCount, 0);
    let { group, inner } = decode(cursor);
    const items: MediaSummary[] = [];

    // Grupo pequeno (1–5 canais) não enche a página: segue para os próximos, senão
    // o sentinela da rolagem continua visível e não pede de novo.
    while (group < groups.length && items.length < options.pageSize) {
      const page = await repository.listMedia(
        {
          type: 'live',
          category: groups[group]!.slug,
          sort: 'title',
          limit: options.pageSize,
          cursor: inner,
        },
        { signal },
      );
      const fresh = page.items.filter((item) => !listed.has(item.id));
      for (const item of fresh) listed.add(item.id);
      items.push(...fresh.sort((a, b) => compareChannelTitles(a.title, b.title)));
      if (page.nextCursor) {
        inner = page.nextCursor;
      } else {
        group += 1;
        inner = null;
      }
    }

    const nextCursor = group < groups.length ? JSON.stringify({ group, inner }) : null;
    return { items, nextCursor, total };
  };
}
