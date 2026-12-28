import { PANEL_PARAM } from "@/features/assistant/lib/panels"
import type { StaffNotification } from "../api/notifications"

const kind = (n: StaffNotification) => n.entity_type || n.type || ""

/** Saytda o'z eslatmasi bor xabarlar: qarz — navbardagi "Qarzlar", yordamchi
    rejasi — o'z eslatma kartasi. Ular ro'yxatda turadi, lekin ikkinchi marta
    qalqib chiqmaydi. */
const shownElsewhere = (n: StaffNotification) => kind(n).startsWith("debt") || kind(n) === "ai_plan"

/** Yangi kelganlar: oldingi so'rovda yo'q bo'lgan o'qilmagan xabarlar.
    Birinchi yuklashda (`seen` yo'q) bo'sh — eski xabarlar qayta qalqimaydi. */
export function freshNotifications(
  seen: Set<string> | null,
  items: StaffNotification[]
): StaffNotification[] {
  if (!seen) return []
  return items.filter((n) => !n.is_read && !seen.has(n.id) && !shownElsewhere(n))
}

/** Xabar bosilganda ochiladigan sahifa; aniq joyi bo'lmasa — null. */
export function notificationLink(n: StaffNotification): string | null {
  const type = n.entity_type || ""
  if (type === "room_cleaned") return "/hostess"
  if (type === "feedback") return "/feedback"
  if (type === "ai_plan") return `/assistant?${PANEL_PARAM}=plans`
  if (type.startsWith("debt") && n.entity_id)
    return `/booking?reservation=${encodeURIComponent(n.entity_id)}`
  return null
}
