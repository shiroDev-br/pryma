import type { MediaSummary } from '~/types';

/**
 * Conteúdo adulto: só aparece na própria categoria, sempre a última da lista, aberta
 * com a senha definida em Sobre (`useAdultLock`). A API já tira esses títulos de
 * "Todos", da busca e dos destaques; os filtros daqui cobrem as listas M3U antigas.
 */

/** "Adult Swim" é desenho. Mesma regra de `title_parse.py`, na API. */
const ADULT_RE = /xxx|adult(?![\s-]*swim)/i;

/** Texto adulto (título, gênero, categoria…). */
export function isAdultText(text: string): boolean {
  return ADULT_RE.test(text);
}

/** Slug de categoria adulta (cobre `xxx-adultos-v9` e `xxx-adultos-xxx-l3`). */
export function isAdultCategory(slug: string): boolean {
  return isAdultText(slug);
}

/** Item de mídia adulto (por categoria). */
export function isAdultItem(item: Pick<MediaSummary, 'categoryId' | 'categoryName'>): boolean {
  return isAdultText(item.categoryId ?? '') || isAdultText(item.categoryName ?? '');
}

/** Mesma ordem, com as categorias adultas no fim. */
export function adultCategoriesLast<T extends { slug: string }>(categories: T[]): T[] {
  return [
    ...categories.filter((category) => !isAdultCategory(category.slug)),
    ...categories.filter((category) => isAdultCategory(category.slug)),
  ];
}

/** Telas que uma categoria adulta aberta chama: fora delas, a trava fecha. */
export function keepsAdultUnlocked(path: string): boolean {
  if (/^\/(medias|detalhes|series)\//.test(path) || path === '/browse/tv') return true;
  const category = path.match(/^\/browse\/[^/]+\/([^/]+)/)?.[1];
  return !!category && isAdultCategory(category);
}
