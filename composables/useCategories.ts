import { computed } from 'vue';
import { useAsyncData } from '#imports';
import { getRepositories } from '~/repositories';
import { adultCategoriesLast } from '~/utils/adult';
import type { Category } from '~/types';

export interface CategoriesResult {
  categories: ComputedRef<Category[]>;
  isLoading: ComputedRef<boolean>;
  error: Ref<Error | null>;
  refresh: () => Promise<void>;
}

/** Categorias são poucas e estáveis — cacheadas em sessão (payload/SSR + hidratação). */
export function useCategories(): CategoriesResult {
  const repository = getRepositories().media;

  const { data, status, error, refresh } = useAsyncData(
    'categories',
    () => repository.listCategories(),
    // `server: false`: exige login, e o token só existe no cliente (no servidor: 401).
    { transform: (result) => result.items, server: false },
  );

  // Adulto sempre por último. Abrir a categoria é que pede senha (useAdultLock).
  const categories = computed(() => adultCategoriesLast(data.value ?? []));
  // `idle` = ainda no servidor/hidratação: o pedido sai logo depois de montar. Só conta
  // sem lista na mão: cada tela que usa as categorias pede de novo (mesma chave), e a tela
  // que estava saindo trocava o trilho por "Carregando categorias…" ao abrir uma categoria.
  const isLoading = computed(
    () => (status.value === 'pending' || status.value === 'idle') && !data.value?.length,
  );

  return { categories, isLoading, error, refresh };
}
