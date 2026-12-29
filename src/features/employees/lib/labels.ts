// Xodimlar sahifasi yozuvlari va holat ranglari
import { tr } from "@/i18n"

export const STATUS_LABELS: Record<string, string> = {
  ACTIVE: tr("Faol"),
  INACTIVE: tr("Nofaol"),
  TERMINATED: tr("Ishdan bo'shatilgan"),
}

export const statusBadge: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-700",
  INACTIVE: "bg-amber-100 text-amber-700",
  TERMINATED: "bg-red-100 text-red-600",
}

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: tr("Super admin"),
  CONFIGURATOR: tr("Sozlovchi"),
  ADMIN: tr("Administrator"),
  EMPLOYEE: tr("Xodim"),
}

/** Ro'yxat elementlari birin-ketin ko'tarilib chiqadi (birinchi 12 tasi navbat bilan) */
export const riseDelay = (index: number) => ({ animationDelay: `${Math.min(index, 12) * 35}ms` })
