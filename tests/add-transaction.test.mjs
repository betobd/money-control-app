import assert from 'node:assert/strict';
import test from 'node:test';

import { orderCategoriesForGrid } from '../src/features/add-transaction/category-grid-order.ts';

const category = (id, subcategories = []) => ({
  id,
  name: id,
  type: 'expense',
  icon: 'food',
  isArchived: false,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  subcategories,
});

const ids = (list) => list.map((item) => item.id);

test('with no usage the grid keeps the list order and stops at the cap', () => {
  const categories = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => category(id));

  assert.deepEqual(ids(orderCategoriesForGrid(categories, [], null)), ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('the most used categories come first, in that order', () => {
  const categories = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => category(id));

  const visible = ids(orderCategoriesForGrid(categories, ['g', 'c'], null));

  assert.deepEqual(visible, ['g', 'c', 'a', 'b', 'd', 'e']);
});

test('categories nobody has used keep the order the user gave them', () => {
  // Stability is the point: an unused category must not jump around the grid
  // between renders just because the sort had nothing to separate them by.
  const categories = ['zeta', 'alpha', 'mid'].map((id) => category(id));

  assert.deepEqual(ids(orderCategoriesForGrid(categories, [], null, 3)), ['zeta', 'alpha', 'mid']);
});

test('a usage id for a category that no longer exists is ignored', () => {
  const categories = ['a', 'b'].map((id) => category(id));

  assert.deepEqual(ids(orderCategoriesForGrid(categories, ['deleted', 'b'], null)), ['b', 'a']);
});

test('the selected category is shown even when it falls past the cap', () => {
  const categories = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => category(id));

  const visible = ids(orderCategoriesForGrid(categories, [], 'h'));

  // It takes the last slot rather than adding one, so the grid keeps its height.
  assert.equal(visible.length, 6);
  assert.deepEqual(visible, ['a', 'b', 'c', 'd', 'e', 'h']);
});

test('a selected category already in the grid is not moved', () => {
  const categories = ['a', 'b', 'c'].map((id) => category(id));

  assert.deepEqual(ids(orderCategoriesForGrid(categories, [], 'b')), ['a', 'b', 'c']);
});

test('fewer categories than the cap are all shown', () => {
  const categories = ['a', 'b'].map((id) => category(id));

  assert.deepEqual(ids(orderCategoriesForGrid(categories, ['b'], 'a')), ['b', 'a']);
});

test('no categories at all is not an error', () => {
  assert.deepEqual(orderCategoriesForGrid([], ['a'], 'a'), []);
});

test('subcategories travel with their category', () => {
  const categories = [category('a'), category('b', [category('b1')])];

  const [first] = orderCategoriesForGrid(categories, ['b'], null);

  assert.equal(first.id, 'b');
  assert.deepEqual(ids(first.subcategories), ['b1']);
});
