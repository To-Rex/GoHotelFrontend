import axios from "axios"

import { api } from "./api"
import { apiErrorMessage } from "./apiError"
import { tr } from "@/i18n"

/* Excel (.xlsx) eksport.

   Fayl serverda yasaladi (POST /exports/xlsx): ilova ekrandagi jadval(lar)ni
   — filtr va saralashi bilan — yuboradi, server bezatilgan faylni qaytaradi
   (sarlavha, ustun kengligi, filtr, summa/sana formatlari, "Jami" qatori).
   Shuning uchun brauzerga og'ir kutubxona yuklanmaydi va fayl ko'rinishi
   Yordamchi hisobotlari bilan bir xil. */

export type XlsxKind = "text" | "money" | "number" | "date" | "datetime"
export type XlsxCell = string | number | boolean | null

export interface XlsxColumn {
  key: string
  label: string
  /** Berilmasa server qiymatlarga qarab aniqlaydi */
  kind?: XlsxKind
}

export interface XlsxSheet {
  name: string
  columns: XlsxColumn[]
  rows: Array<Record<string, XlsxCell>>
}

/** Eksport qila oladiganlar: hisobchi (finance.view) va menejer
 *  (shift.force_close); administrator — har doim. Backend `EXPORT_CODES`
 *  bilan bir xil — tugma ko'rinsa, server ham ruxsat beradi. */
export const EXPORT_PERMISSIONS = ["finance.view", "shift.force_close"] as const

/** Bitta varaqdagi qatorlar chegarasi (server ham shuni qabul qiladi). */
export const SHEET_ROWS_MAX = 20000

/** Fayl nomi: fayl tizimi qabul qilmaydigan belgilar olib tashlanadi. */
export const exportFileName = (title: string): string =>
  `${title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "hisobot"}.xlsx`

/** Fayl nomidagi davr: "2026-12-01 — 2026-12-08", bir kun bo'lsa bitta sana. */
export const periodLabel = (from?: string, to?: string): string =>
  from && to ? (from === to ? from : `${from} — ${to}`) : from || to || tr("barcha davr")

/** Server xatosi blob bo'lib keladi — matni o'qilib, odatdagi ko'rinishga keltiriladi. */
async function readBlobError(error: unknown): Promise<void> {
  const response = (error as { response?: { data?: unknown } })?.response
  if (response && typeof Blob !== "undefined" && response.data instanceof Blob) {
    try {
      response.data = JSON.parse(await response.data.text())
    } catch {
      response.data = undefined
    }
  }
}

/** Eksport xatosi matni: server javobi odatdagidek, o'zimizning xato
 *  (masalan, "yozuvlar juda ko'p") — o'z matni bilan. */
export const exportErrorMessage = (error: unknown): string =>
  error instanceof Error && !axios.isAxiosError(error) ? error.message : apiErrorMessage(error)

/** Jadvallarni .xlsx qilib yuklab oladi (saqlash oynasi ochiladi). */
export async function downloadXlsx(title: string, sheets: XlsxSheet[]): Promise<void> {
  const body = {
    title,
    sheets: sheets.map((sheet) => ({ ...sheet, total_label: tr("Jami") })),
  }
  let blob: Blob
  try {
    blob = (await api.post<Blob>("/exports/xlsx", body, { responseType: "blob" })).data
  } catch (error) {
    await readBlobError(error)
    throw error
  }
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = exportFileName(title)
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

/** Sahifalab beriladigan ro'yxatning HAMMASI (skip/limit bilan).
 *
 *  Ekrandagi jadval bitta sahifani ko'rsatadi, hisobotga esa davrning
 *  to'liq ro'yxati kerak. Qatorlar chegaradan oshsa xato — fayl jimgina
 *  chala chiqmasin. */
export async function fetchAllRows<T>(
  path: string,
  params: Record<string, string | number | boolean | undefined>,
  pageSize = 500
): Promise<T[]> {
  const all: T[] = []
  for (;;) {
    const response = await api.get<T[]>(path, { params: { ...params, skip: all.length, limit: pageSize } })
    const rows = Array.isArray(response.data) ? response.data : []
    all.push(...rows)
    const total = Number(response.headers?.["x-total-count"])
    const more = Number.isFinite(total) ? all.length < total : rows.length === pageSize
    if (!more || rows.length === 0) return all
    if (all.length >= SHEET_ROWS_MAX) {
      throw new Error(
        tr("Tanlangan davrda yozuvlar juda ko'p ({{max}} tadan ortiq). Davrni qisqartirib, qayta urinib ko'ring.", {
          max: SHEET_ROWS_MAX.toLocaleString(),
        })
      )
    }
  }
}
