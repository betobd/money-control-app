import { budgetColorKeys } from '@/constants/theme';
import type { CategoryRepository } from '@/features/categories/category.repository';
import type { Category } from '@/features/categories/category.types';
import {
  defaultPremiumCheck,
  requirePremiumBeyondLimit,
  withinFreeAllowance,
  type PremiumCheck,
} from '@/features/premium/premium-guard';
import { freeLimits } from '@/features/premium/premium.types';
import { notifyFinancialDataChanged } from '@/features/transactions/financial-data-events';
import { getMessages } from '@/i18n/messages';
import type { FinancialDataChange } from '@/features/transactions/financial-data-events';
import { isValidBudgetMonth } from './budget-month';
import type { BudgetRepository } from './budget.repository';
import type { BudgetRuleRepository } from './budget-rule.repository';
import type { BudgetRule } from './budget-rule.types';
import type { MonthlyBudgetRepository } from './monthly-budget.repository';
import type {
  MonthlyBudget,
  MonthlyBudgetInput,
  MonthlyBudgetValidationErrors,
  MonthlyBudgetView,
} from './monthly-budget.types';
import type {
  Budget,
  BudgetGroup,
  BudgetInput,
  BudgetStatus,
  BudgetMonthView,
  BudgetRecord,
  BudgetSpendingRecord,
  BudgetSummary,
  BudgetValidationErrors,
  BudgetView,
  ProgressWidth,
} from './budget.types';

export type BudgetEditModel = BudgetRecord & { isRecurring: boolean };

export class BudgetValidationError extends Error {
  constructor(public readonly fields: BudgetValidationErrors) {
    super('Budget validation failed.');
  }
}

export class MonthlyBudgetValidationError extends Error {
  constructor(public readonly fields: MonthlyBudgetValidationErrors) {
    super('Monthly budget validation failed.');
  }
}

export class BudgetActionError extends Error {
  constructor(
    public readonly code: 'not_found',
    message: string,
  ) {
    super(message);
  }
}

type BudgetServiceOptions = {
  createId?: () => string;
  now?: () => string;
  notifyChanged?: (change: FinancialDataChange) => void;
  /** Whether Premium is active. Injected like the other process-global reads. */
  isPremium?: PremiumCheck;
};

function createFallbackId(): string {
  const randomUUID = globalThis.crypto?.randomUUID;
  if (randomUUID) return randomUUID.call(globalThis.crypto);
  return `budget-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function validateBudgetInput(input: BudgetInput): BudgetValidationErrors {
  const t = getMessages().budgets;
  const errors: BudgetValidationErrors = {};
  if (!input.categoryId.trim()) errors.categoryId = t.errorSelectExpenseCategory;
  if (!isValidBudgetMonth(input.month)) errors.month = t.errorInvalidMonth;
  if (!Number.isSafeInteger(input.limitAmount) || input.limitAmount <= 0) {
    errors.limitAmount = t.errorLimitRange;
  }
  if (input.color != null && !budgetColorKeys.includes(input.color)) {
    errors.color = t.errorInvalidColor;
  }
  return errors;
}

function ensureSafeMoney(value: number, label: string): number {
  if (!Number.isSafeInteger(value)) throw new Error(`${label} exceeds the supported range.`);
  return value;
}

function progressWidth(percentageUsed: number): ProgressWidth {
  return `${Math.max(0, Math.min(percentageUsed, 100))}%`;
}

export function calculateBudget(record: BudgetSpendingRecord, isRecurring = false): BudgetView {
  const limitAmount = ensureSafeMoney(record.limitAmount, 'Budget limit');
  const spent = ensureSafeMoney(record.spent, 'Budget spending');
  const remaining = ensureSafeMoney(limitAmount - spent, 'Budget remaining amount');
  const ratio = spent / limitAmount;
  const percentageUsed = Math.round(ratio * 1000) / 10;
  const status = spent > limitAmount
    ? 'over-budget'
    : spent === limitAmount
      ? 'fully-used'
      : ratio >= 0.8
        ? 'near-limit'
        : 'on-track';
  return {
    ...record,
    remaining,
    percentageUsed,
    progressWidth: progressWidth(percentageUsed),
    status,
    isRecurring,
  };
}

/**
 * The ceiling as one month sees it.
 *
 * `categoryBudgetTotal` is a slice of the ceiling, never an addition to it: the
 * ceiling is a global cap that already includes every category budget, which is
 * what makes `unallocated` meaningful — money inside the cap that no category
 * budget is watching.
 */
export function calculateMonthlyBudget(
  month: string,
  limitAmount: number,
  spent: number,
  inheritedFrom: string | null,
  categoryBudgetTotal: number,
): MonthlyBudgetView {
  const limit = ensureSafeMoney(limitAmount, 'Monthly ceiling');
  const safeSpent = ensureSafeMoney(spent, 'Monthly ceiling spending');
  const remaining = ensureSafeMoney(limit - safeSpent, 'Monthly ceiling remaining amount');
  const ratio = safeSpent / limit;
  const percentageUsed = Math.round(ratio * 1000) / 10;
  const status: BudgetStatus = safeSpent > limit
    ? 'over-budget'
    : safeSpent === limit
      ? 'fully-used'
      : ratio >= 0.8
        ? 'near-limit'
        : 'on-track';
  return {
    month,
    limitAmount: limit,
    spent: safeSpent,
    remaining,
    percentageUsed,
    progressWidth: progressWidth(percentageUsed),
    status,
    inheritedFrom,
    categoryBudgetTotal: ensureSafeMoney(categoryBudgetTotal, 'Category budget total'),
    unallocated: ensureSafeMoney(limit - categoryBudgetTotal, 'Unallocated ceiling'),
  };
}

export function validateMonthlyBudgetInput(input: MonthlyBudgetInput): MonthlyBudgetValidationErrors {
  const t = getMessages().budgets;
  const errors: MonthlyBudgetValidationErrors = {};
  if (!isValidBudgetMonth(input.month)) errors.month = t.errorInvalidMonth;
  if (!Number.isSafeInteger(input.limitAmount) || input.limitAmount <= 0) {
    errors.limitAmount = t.errorCeilingLimit;
  }
  return errors;
}

/**
 * True when this budget is a sub-limit inside another budget in the same set.
 *
 * A budget on a parent already covers its whole subtree, so a budget on one of
 * its subcategories describes a slice of money the parent has already counted.
 */
function isNestedSubLimit(budget: BudgetView, budgetedCategoryIds: ReadonlySet<string>): boolean {
  return budget.categoryParentId !== null && budgetedCategoryIds.has(budget.categoryParentId);
}

/**
 * Month totals over the budgets that describe distinct money.
 *
 * Both the limit and the spending of a nested sub-limit are excluded: they are
 * already inside their parent's figures, and counting them twice would inflate
 * the total and make `percentageUsed` meaningless. Sub-limits stay fully visible
 * on screen — they are shown once as their own limit and once inside the
 * parent's, but they are counted once here.
 */
export function calculateBudgetSummary(budgets: BudgetView[]): BudgetSummary {
  const budgetedCategoryIds = new Set(budgets.map((budget) => budget.categoryId));
  const counted = budgets.filter((budget) => !isNestedSubLimit(budget, budgetedCategoryIds));
  const totalBudget = ensureSafeMoney(
    counted.reduce((sum, budget) => ensureSafeMoney(sum + budget.limitAmount, 'Total monthly budget'), 0),
    'Total monthly budget',
  );
  const totalSpent = ensureSafeMoney(
    counted.reduce((sum, budget) => ensureSafeMoney(sum + budget.spent, 'Total budget spending'), 0),
    'Total budget spending',
  );
  const totalRemaining = ensureSafeMoney(totalBudget - totalSpent, 'Total budget remaining amount');
  const percentageUsed = totalBudget === 0 ? 0 : Math.round((totalSpent / totalBudget) * 1000) / 10;
  return {
    totalBudget,
    totalSpent,
    totalRemaining,
    percentageUsed,
    progressWidth: progressWidth(percentageUsed),
    nestedCount: budgets.length - counted.length,
  };
}

/**
 * Groups budgets for display: top-level budgets with their sub-limits inside.
 *
 * A subcategory budget whose parent is **not** budgeted this month is not nested
 * anywhere — it is a budget in its own right and stays at the top level, which is
 * also how the summary counts it.
 */
export function groupBudgets(budgets: readonly BudgetView[]): BudgetGroup[] {
  const budgetedCategoryIds = new Set(budgets.map((budget) => budget.categoryId));
  const children = new Map<string, BudgetView[]>();
  for (const budget of budgets) {
    if (!isNestedSubLimit(budget, budgetedCategoryIds)) continue;
    const parentId = budget.categoryParentId!;
    children.set(parentId, [...(children.get(parentId) ?? []), budget]);
  }
  return budgets
    .filter((budget) => !isNestedSubLimit(budget, budgetedCategoryIds))
    .map((budget) => ({ budget, children: children.get(budget.categoryId) ?? [] }));
}

export class BudgetService {
  private readonly createId: () => string;
  private readonly now: () => string;
  private readonly notifyChanged: (change: FinancialDataChange) => void;
  private readonly isPremium: PremiumCheck;

  constructor(
    private readonly repository: BudgetRepository,
    private readonly categories: CategoryRepository,
    private readonly rules: BudgetRuleRepository,
    private readonly monthly: MonthlyBudgetRepository,
    options: BudgetServiceOptions = {},
  ) {
    this.createId = options.createId ?? createFallbackId;
    this.now = options.now ?? (() => new Date().toISOString());
    this.notifyChanged = options.notifyChanged ?? notifyFinancialDataChanged;
    this.isPremium = options.isPremium ?? defaultPremiumCheck;
  }

  async listMonth(month: string): Promise<BudgetMonthView> {
    if (!isValidBudgetMonth(month)) {
      throw new BudgetValidationError({ month: getMessages().budgets.errorInvalidMonth });
    }
    const rules = await this.rules.listActiveForMonth(month);
    await this.materialize(month, rules);
    const recurringCategories = new Set(rules.map((rule) => rule.categoryId));
    const budgets = (await this.repository.listMonth(month)).map((record) =>
      calculateBudget(record, recurringCategories.has(record.categoryId)),
    );
    const summary = calculateBudgetSummary(budgets);
    return { budgets, summary, ceiling: await this.getCeilingView(month, summary.totalBudget) };
  }

  /**
   * The ceiling governing `month`, or null when none applies.
   *
   * Reads the nearest row at or before the month: a month with no row of its own
   * inherits the last one set, and an inactive row means the user stopped the
   * ceiling from that month onward.
   */
  async getCeilingView(month: string, categoryBudgetTotal: number): Promise<MonthlyBudgetView | null> {
    const record = await this.monthly.findEffective(month);
    if (!record || !record.isActive) return null;
    const spent = await this.monthly.spendingFor(month);
    return calculateMonthlyBudget(
      month,
      record.limitAmount,
      spent,
      record.month === month ? null : record.month,
      categoryBudgetTotal,
    );
  }

  /** The stored ceiling row governing a month, for the edit form. */
  getCeiling(month: string): Promise<MonthlyBudget | null> {
    return this.monthly.findEffective(month);
  }

  /**
   * Sets the ceiling from `month` onward.
   *
   * Later months that never had a ceiling of their own inherit this one. A later
   * month the user set explicitly keeps its own value — an intentional December
   * ceiling is not erased by editing September.
   */
  async setCeiling(input: MonthlyBudgetInput): Promise<MonthlyBudget> {
    const normalized: MonthlyBudgetInput = { month: input.month.trim(), limitAmount: input.limitAmount };
    const errors = validateMonthlyBudgetInput(normalized);
    if (Object.keys(errors).length) throw new MonthlyBudgetValidationError(errors);
    const timestamp = this.now();
    const existing = await this.monthly.findEffective(normalized.month);
    const budget: MonthlyBudget = {
      id: existing?.month === normalized.month ? existing.id : this.createId(),
      month: normalized.month,
      limitAmount: normalized.limitAmount,
      isActive: true,
      createdAt: existing?.month === normalized.month ? existing.createdAt : timestamp,
      updatedAt: timestamp,
    };
    await this.monthly.upsert(budget);
    this.notifyChanged({ kind: 'budget', operation: 'update', budgetId: budget.id });
    return budget;
  }

  /**
   * Stops the ceiling from `month` onward.
   *
   * Writes an inactive row rather than deleting: deleting would let the month
   * inherit an older ceiling again, silently undoing the removal. Later rows are
   * dropped so no future ceiling survives the removal.
   */
  async removeCeiling(month: string): Promise<void> {
    if (!isValidBudgetMonth(month)) {
      throw new MonthlyBudgetValidationError({ month: getMessages().budgets.errorInvalidMonth });
    }
    const existing = await this.monthly.findEffective(month);
    if (!existing) return;
    const timestamp = this.now();
    await this.monthly.upsert({
      id: existing.month === month ? existing.id : this.createId(),
      month,
      // The CHECK requires a positive limit, so the last known limit is kept as
      // the tombstone's payload. `isActive` is what makes it a removal.
      limitAmount: existing.limitAmount,
      isActive: false,
      createdAt: existing.month === month ? existing.createdAt : timestamp,
      updatedAt: timestamp,
    });
    await this.monthly.deleteAfter(month);
    this.notifyChanged({ kind: 'budget', operation: 'remove', budgetId: existing.id });
  }

  async listAll(): Promise<BudgetView[]> {
    return (await this.repository.listAll()).map((record) => calculateBudget(record, record.ruleId !== null));
  }

  get(id: string): Promise<BudgetRecord | null> {
    return this.repository.findById(id);
  }

  async getEditModel(id: string): Promise<BudgetEditModel | null> {
    const budget = await this.repository.findById(id);
    if (!budget) return null;
    let isRecurring = false;
    if (budget.ruleId) {
      const rule = await this.rules.findById(budget.ruleId);
      isRecurring = rule?.isActive ?? false;
    }
    return { ...budget, isRecurring };
  }

  async create(input: BudgetInput, options: { recurring?: boolean } = {}): Promise<Budget> {
    const normalized = await this.validate(input);
    const timestamp = this.now();
    let ruleId: string | null = null;
    if (options.recurring) {
      await this.requireRoomForRule(normalized.month);
      const existing = await this.rules.findActiveByCategory(normalized.categoryId);
      if (existing) throw new BudgetValidationError({ categoryId: getMessages().budgets.errorRecurringExists });
      const rule = this.buildRule(normalized, normalized.month, timestamp);
      await this.rules.create(rule);
      ruleId = rule.id;
    }
    const budget: Budget = {
      id: this.createId(),
      ...normalized,
      ruleId,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await this.repository.create(budget);
    this.notifyChanged({ kind: 'budget', operation: 'create', budgetId: budget.id });
    return budget;
  }

  async update(id: string, input: BudgetInput, options: { recurring?: boolean } = {}): Promise<void> {
    const current = await this.requireBudget(id);
    const normalized = await this.validate(input, current);
    const timestamp = this.now();
    const activeRule = await this.resolveActiveRule(current);
    const recurring = options.recurring ?? activeRule !== null;

    if (!recurring) {
      // One-off going forward: stop any recurrence and unlink this instance.
      if (activeRule) await this.rules.deactivate(activeRule.id, timestamp);
      await this.repository.update(id, { ...normalized, updatedAt: timestamp, ruleId: null });
    } else if (activeRule) {
      // Stays recurring — apply the new limit/color to this month and every future month.
      await this.rules.update(activeRule.id, { limitAmount: normalized.limitAmount, color: normalized.color, updatedAt: timestamp });
      await this.repository.update(id, { ...normalized, updatedAt: timestamp, ruleId: activeRule.id });
      await this.repository.updateForRuleFromMonth(activeRule.id, current.month, {
        limitAmount: normalized.limitAmount,
        color: normalized.color,
        updatedAt: timestamp,
      });
    } else {
      // Turning a one-off into a recurring budget from this month onward.
      await this.requireRoomForRule(current.month);
      const rule = this.buildRule(normalized, current.month, timestamp);
      await this.rules.create(rule);
      await this.repository.update(id, { ...normalized, updatedAt: timestamp, ruleId: rule.id });
    }
    this.notifyChanged({ kind: 'budget', operation: 'update', budgetId: id });
  }

  async remove(id: string): Promise<void> {
    const current = await this.requireBudget(id);
    const activeRule = await this.resolveActiveRule(current);
    if (activeRule) {
      // Removing a recurring budget stops the plan and drops this month + future months.
      await this.rules.deactivate(activeRule.id, this.now());
      await this.repository.deleteForRuleFromMonth(activeRule.id, current.month);
    } else {
      await this.repository.remove(id);
    }
    this.notifyChanged({ kind: 'budget', operation: 'remove', budgetId: id });
  }

  /**
   * Refuse a new recurring budget once the free allowance for `month` is used up.
   * Counted per month because a rule only runs from its start month onward.
   */
  private async requireRoomForRule(month: string): Promise<void> {
    requirePremiumBeyondLimit(
      'recurringBudgets',
      freeLimits.activeBudgetRules,
      (await this.rules.listActiveForMonth(month)).length,
      this.isPremium,
    );
  }

  /**
   * Create this month's budget for each recurring rule.
   *
   * On a free install only the oldest rules within the allowance materialize.
   * Months already materialized keep their budgets: lapsing stops the plan going
   * forward, it never removes what is already there (ADR 0011).
   */
  private async materialize(month: string, rules: BudgetRule[]): Promise<void> {
    for (const rule of withinFreeAllowance(rules, freeLimits.activeBudgetRules, this.isPremium)) {
      const timestamp = this.now();
      await this.repository.materialize({
        id: this.createId(),
        categoryId: rule.categoryId,
        month,
        limitAmount: rule.limitAmount,
        color: rule.color,
        ruleId: rule.id,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
  }

  private async resolveActiveRule(current: BudgetRecord): Promise<BudgetRule | null> {
    if (current.ruleId) {
      const rule = await this.rules.findById(current.ruleId);
      if (rule?.isActive) return rule;
    }
    const active = await this.rules.findActiveByCategory(current.categoryId);
    return active && active.startMonth <= current.month ? active : null;
  }

  private buildRule(input: BudgetInput, startMonth: string, timestamp: string): BudgetRule {
    return {
      id: this.createId(),
      categoryId: input.categoryId,
      limitAmount: input.limitAmount,
      color: input.color,
      startMonth,
      isActive: true,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  }

  private async validate(input: BudgetInput, current?: BudgetRecord): Promise<BudgetInput> {
    const normalized: BudgetInput = {
      categoryId: input.categoryId.trim(),
      month: input.month.trim(),
      limitAmount: input.limitAmount,
      color: input.color ?? null,
    };
    const t = getMessages().budgets;
    const errors = validateBudgetInput(normalized);
    let category: Category | null = null;
    if (!errors.categoryId) {
      category = await this.categories.findById(normalized.categoryId);
      if (!category) {
        errors.categoryId = t.errorSelectExistingCategory;
      } else if (category.type !== 'expense') {
        errors.categoryId = t.errorSelectExpenseCategory;
      } else if (category.isArchived && normalized.categoryId !== current?.categoryId) {
        errors.categoryId = t.errorSelectActiveCategory;
      }
    }
    if (!errors.categoryId && !errors.month) {
      const duplicate = await this.repository.findDuplicate(
        normalized.categoryId,
        normalized.month,
        current?.id,
      );
      if (duplicate) errors.categoryId = t.errorDuplicate;
    }
    if (Object.keys(errors).length > 0) throw new BudgetValidationError(errors);
    return normalized;
  }

  private async requireBudget(id: string): Promise<BudgetRecord> {
    const budget = await this.repository.findById(id);
    if (!budget) throw new BudgetActionError('not_found', getMessages().budgets.notFound);
    return budget;
  }
}
