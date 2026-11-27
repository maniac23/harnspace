import { computed, ref } from 'vue'

/**
 * The filter state both browse lists share: the field's text, the casefolded
 * query it becomes, and the label its no-match action wears. The chips and the
 * rows stay with each section because they filter different things.
 */
export const useSearchFilter = () => {
  const filter = ref('')
  const query = computed(() => filter.value.trim().toLowerCase())
  const clearLabel = computed(() => (query.value === '' ? 'Show all' : 'Clear the filter'))

  return { filter, query, clearLabel }
}

export const searchInputIn = (wrap: HTMLElement | null): HTMLInputElement | null => wrap?.querySelector('input') ?? null
