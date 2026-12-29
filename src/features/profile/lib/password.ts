import { tr } from "@/i18n"

/** Serverdagi chegara bilan bir xil — qisqarog'i bilan kirib ham bo'lmaydi. */
export const PASSWORD_MIN_LENGTH = 6

/** Formadagi birinchi xato yoki null — yuborish mumkin. */
export function passwordFormError(current: string, next: string, repeat: string): string | null {
  if (!current) return tr("Joriy parolni kiriting")
  if (next.length < PASSWORD_MIN_LENGTH)
    return tr("Yangi parol kamida {{count}} belgidan iborat bo'lsin", { count: PASSWORD_MIN_LENGTH })
  if (next === current) return tr("Yangi parol joriy paroldan farq qilishi kerak")
  if (next !== repeat) return tr("Yangi parol ikki marta bir xil kiritilmadi")
  return null
}

/** Server rad etgan sabab (kod bo'yicha — tanlangan tilda) yoki null. */
export function passwordServerError(code: unknown): string | null {
  if (code === "WRONG_PASSWORD") return tr("Joriy parol noto'g'ri")
  if (code === "SAME_PASSWORD") return tr("Yangi parol joriy paroldan farq qilishi kerak")
  if (code === "PASSWORD_TOO_LONG") return tr("Parol juda uzun")
  return null
}
