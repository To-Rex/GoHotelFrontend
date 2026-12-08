import { PAYMENT_METHOD_LABELS } from "@/lib/paymentMethods"
import type { XlsxSheet } from "@/lib/excelExport"
import type { Expense } from "@/types/api"
import { tr } from "@/i18n"
import { editsOf } from "./expenseEdit"
import { categoryOf, methodLabelOf } from "./expenseFilters"
import { partsLabel, type ExpenseGroup } from "./expenseGroups"

/* Xarajatlarning Excel hisoboti — ekrandagi ro'yxatdan (filtr, qidiruv va
   saralash bilan): xarajatlar ro'yxati va ikki yig'ma — toifalar va to'lov
   turlari bo'yicha. Yig'malar aynan eksport qilingan qatorlardan
   hisoblanadi, shuning uchun uch varaqning jami bir xil chiqadi. */

type Group = ExpenseGroup<Expense>

/** Xarajatlar ro'yxati varag'i (bitta xarajat — bitta qator). */
export function expenseListSheet(groups: readonly Group[]): XlsxSheet {
  return {
    name: tr("Xarajatlar"),
    columns: [
      { key: "date", label: tr("Sana"), kind: "date" },
      { key: "title", label: tr("Xarajat"), kind: "text" },
      { key: "category", label: tr("Kategoriya"), kind: "text" },
      { key: "method", label: tr("To'lov turi"), kind: "text" },
      { key: "amount", label: tr("Summa"), kind: "money" },
      { key: "notes", label: tr("Izoh"), kind: "text" },
      { key: "user", label: tr("Kim kiritgan"), kind: "text" },
      { key: "created", label: tr("Kiritilgan vaqt"), kind: "datetime" },
      { key: "edited", label: tr("Tahrirlangan"), kind: "text" },
    ],
    rows: groups.map((g) => ({
      date: String(g.main.expense_date || "").slice(0, 10) || null,
      title: g.main.title,
      category: tr(categoryOf(g.main)),
      // Qisman to'lovda bo'laklar summasi bilan: "Naqd pul 60,000 + Online to'lov 40,000"
      method: g.isSplit ? partsLabel(g) : methodLabelOf(g),
      amount: g.amount,
      notes: g.main.notes || null,
      user: g.main.created_by_name || null,
      created: g.main.created_at || null,
      edited: editsOf(g.main).length > 0 ? tr("Ha") : null,
    })),
  }
}

function totalsSheet(name: string, label: string, totals: Map<string, { count: number; amount: number }>): XlsxSheet {
  return {
    name,
    columns: [
      { key: "name", label, kind: "text" },
      { key: "count", label: tr("Soni"), kind: "number" },
      { key: "amount", label: tr("Summa"), kind: "money" },
    ],
    rows: [...totals.entries()]
      .sort(([, a], [, b]) => b.amount - a.amount)
      .map(([key, row]) => ({ name: key, ...row })),
  }
}

/** Uch varaq: ro'yxat, toifalar bo'yicha, to'lov turlari bo'yicha. */
export function expenseSheets(groups: readonly Group[]): XlsxSheet[] {
  const byCategory = new Map<string, { count: number; amount: number }>()
  const byMethod = new Map<string, { count: number; amount: number }>()
  const add = (map: typeof byCategory, key: string, amount: number) => {
    const row = map.get(key) ?? { count: 0, amount: 0 }
    row.count += 1
    row.amount += amount
    map.set(key, row)
  }
  for (const g of groups) {
    add(byCategory, tr(categoryOf(g.main)), g.amount)
    // Qisman to'lov — har bo'lak o'z to'lov turiga
    for (const part of g.parts) {
      const method = part.payment_method || ""
      add(byMethod, PAYMENT_METHOD_LABELS[method] || method || "—", Number(part.amount || 0))
    }
  }
  return [
    expenseListSheet(groups),
    totalsSheet(tr("Toifalar bo'yicha"), tr("Kategoriya"), byCategory),
    totalsSheet(tr("To'lov turlari bo'yicha"), tr("To'lov turi"), byMethod),
  ]
}
