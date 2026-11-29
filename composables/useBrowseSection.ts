import { computed } from 'vue';
import { SECTIONS, isSectionKey } from '~/constants';
import { isAdultCategory } from '~/utils/adult';
import { categoryBelongsToSection } from '~/utils/categorySections';
import type { SectionKey } from '~/constants';

/** Senha digitada nesta visita à categoria adulta. Só em memória: ver `useAdultLock`. */
export function useAdultUnlocked() {
  return useState<boolean>('adult.unlocked', () => false);
}

/** Seção de `/browse/[section]` — fora da lista, 404. */
export function useBrowseSection() {
  const param = String(useRoute().params.section);
  if (!isSectionKey(param)) {
    throw createError({ statusCode: 404, statusMessage: 'Seção não encontrada', fatal: true });
  }
  return { section: param, sectionDef: SECTIONS[param] };
}

/** Categorias de uma seção, adulta por último. `regularCount` soma as outras: é o total de "Todos". */
export function useSectionCategories(section: SectionKey) {
  const categories = useCategories();
  const sectionCategories = computed(() =>
    categories.categories.value.filter((category) => categoryBelongsToSection(category, section)),
  );
  const regularCount = computed(() =>
    sectionCategories.value.reduce((sum, category) => (isAdultCategory(category.slug) ? sum : sum + category.itemCount), 0),
  );
  return { categories, sectionCategories, regularCount };
}
