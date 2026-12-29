import type { Employee } from "@/types/api"

export type EmployeeFilter = "all" | "signed" | "unsigned" | "inactive"

/** Xodim tizimga kirganmi (sayt yoki mobil ilovada ochiq kirishi bormi).
 *  `null` — server aytmadi: so'ragan odam xodimni hisobdan chiqara olmaydi. */
export const signedIn = (e: Pick<Employee, "active_sessions">): boolean | null =>
  e.active_sessions == null ? null : e.active_sessions > 0

export const matchesFilter = (
  e: Pick<Employee, "active_sessions" | "status">,
  filter: EmployeeFilter
): boolean =>
  filter === "signed"
    ? signedIn(e) === true
    : filter === "unsigned"
      ? signedIn(e) === false
      : filter === "inactive"
        ? e.status !== "ACTIVE"
        : true
