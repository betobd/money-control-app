import type { CategoryTree } from '@/features/categories/category.types';

/**
 * Tiles the grid shows before "View all" takes over.
 *
 * Three rows of two. The grid used to render every category: at 76pt a tile and
 * two per row, twenty categories pushed the date and note fields some eight
 * hundred points down the form. Six covers the ordinary day once the order
 * follows use, and the picker — which has search — covers the rest.
 */
const VISIBLE_TILES = 6;

/**
 * The categories worth showing, most used first, with the chosen one always
 * among them.
 *
 * Keeping the selection visible matters more than the cap: a selected tile that
 * scrolled out of the grid reads as nothing being selected at all, and the form
 * always has a category chosen.
 */
export function orderCategoriesForGrid(
  categories: readonly CategoryTree[],
  priorityIds: readonly string[],
  selectedId: string | null,
  limit = VISIBLE_TILES,
): readonly CategoryTree[] {
  const rank = new Map(priorityIds.map((id, index) => [id, index]));
  const ordered = [...categories].sort((a, b) => {
    const left = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const right = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    // Categories nobody has used keep the order the list already had, which is
    // the user's own ordering of their categories.
    if (left === right) return 0;
    return left - right;
  });
  const visible = ordered.slice(0, limit);
  if (!selectedId || visible.some((category) => category.id === selectedId)) return visible;
  const selected = ordered.find((category) => category.id === selectedId);
  // The selection takes the last slot rather than extending the grid, so the
  // number of rows never changes as the user picks around.
  return selected ? [...visible.slice(0, Math.max(0, limit - 1)), selected] : visible;
}
