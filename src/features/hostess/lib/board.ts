import { tr } from "@/i18n"
import { apiErrorMessage } from "@/lib/apiError"
import { wallClock } from "@/lib/hotelTime"
import type { HostessGuest, HostessRoom, HostessStay } from "../api/hostess"

const norm = (value: string | null | undefined) => (value ?? "").toLowerCase().trim()

/** Xona raqami yoki mehmon ismi bo'yicha qidiruv; bo'sh so'rov — hammasi. */
export function searchRows<T extends { room_number: string; guest_name?: string | null }>(
  rows: T[],
  query: string
): T[] {
  const q = norm(query)
  if (!q) return rows
  return rows.filter((r) => norm(r.room_number).includes(q) || norm(r.guest_name).includes(q))
}

/** "26.12 → 28.12" yoki soatlik bronda "26.12 14:00 → 18:00". */
export function stayPeriod(stay: HostessStay): string {
  const from = wallClock(stay.check_in_datetime ?? stay.check_in_date)
  const to = wallClock(stay.check_out_datetime ?? stay.check_out_date)
  if (!from || !to) return ""
  const start = from.time ? `${from.short} ${from.time}` : from.short
  if (from.ymd === to.ymd) return to.time ? `${start} → ${to.time}` : start
  return `${start} → ${to.time ? `${to.short} ${to.time}` : to.short}`
}

/** 135 → "2 soat 15 daqiqa"; manfiy qiymat ham musbat ko'rsatiladi. */
export function durationText(minutes: number): string {
  const total = Math.abs(Math.trunc(minutes))
  const days = Math.floor(total / 1440)
  const hours = Math.floor((total % 1440) / 60)
  const mins = total % 60
  if (days > 0) return tr("{{d}} kun {{h}} soat", { d: days, h: hours })
  if (hours > 0) return tr("{{h}} soat {{m}} daqiqa", { h: hours, m: mins })
  return tr("{{m}} daqiqa", { m: mins })
}

/** Mehmon qachon chiqishi kerak — kechikkan bo'lsa qancha o'tgani. */
export function checkoutText(guest: HostessGuest): string {
  const moment = wallClock(guest.expected_checkout)
  const time = moment?.time ?? ""
  if (guest.is_overdue) {
    return tr("Chiqish vaqti o'tgan: {{v}}", { v: durationText(guest.minutes_until_checkout) })
  }
  if (guest.minutes_until_checkout < 1440) {
    return tr("Chiqishga {{v}} qoldi ({{time}})", {
      v: durationText(guest.minutes_until_checkout),
      time,
    })
  }
  return tr("Chiqish: {{v}}", { v: `${moment?.short ?? ""} ${time}`.trim() })
}

const ROOM_STATUS: Record<string, string> = {
  AVAILABLE: tr("Bo'sh"),
  OCCUPIED: tr("Band"),
  RESERVED: tr("Bron qilingan"),
  CLEANING: tr("Tozalanmoqda"),
  MAINTENANCE: tr("Ta'mirda"),
  OUT_OF_SERVICE: tr("Xizmatdan tashqari"),
}

export const roomStatusText = (status: string): string => ROOM_STATUS[status] ?? status

/** Tozalash qayerga yetgani — farrosh va vazifa holati. */
export function cleaningText(room: HostessRoom): string {
  if (!room.task_status) return tr("Tozalash vazifasi yo'q")
  const who = room.cleaner_name || tr("Farrosh biriktirilmagan")
  if (room.task_status === "IN_PROGRESS") {
    return tr("{{who}} — tozalamoqda ({{p}}%)", { who, p: room.progress ?? 0 })
  }
  return tr("{{who}} — hali boshlamagan", { who })
}

/** Server rad etgan amal sababi — foydalanuvchi tilida. */
export function actionErrorText(error: unknown): string {
  const response = (error as { response?: { status?: number; data?: { error_code?: string } } })
    ?.response
  switch (response?.data?.error_code) {
    case "ROOM_NOT_READY":
      return tr("Xona hali tayyor emas: oldingi mehmon chiqmagan yoki xona tozalanmoqda.")
    case "NOT_CHECK_IN_DATE":
      return tr("Kirish sanasi hali kelmagan.")
    case "INVALID_STATUS":
    case "NOT_CHECKED_IN":
      return tr("Bron holati o'zgargan — ro'yxat yangilandi.")
    case "CHECKOUT_ALREADY_REQUESTED":
      return tr("Mehmonning chiqishi allaqachon belgilangan.")
    case "ROOM_NOT_CLEANING":
      return tr("Xona tozalash holatida emas — ro'yxat yangilandi.")
    case "RESERVATION_NOT_FOUND":
    case "ROOM_NOT_FOUND":
      return tr("Yozuv topilmadi — ro'yxat yangilandi.")
  }
  if (response?.status === 403) return tr("Bu amal uchun ruxsatingiz yo'q.")
  return apiErrorMessage(error)
}
