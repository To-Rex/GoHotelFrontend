import { describe, expect, it } from "vitest"
import { matchesFilter, signedIn, type EmployeeFilter } from "./session"

const worker = (active_sessions: number | null | undefined, status = "ACTIVE") =>
  ({ active_sessions, status }) as Parameters<typeof matchesFilter>[0]

describe("xodimning kirish holati", () => {
  it("ochiq kirishi bor xodimgina tizimga kirgan; server aytmasa — noma'lum", () => {
    expect([2, 1, 0, null, undefined].map((n) => signedIn(worker(n)))).toEqual([
      true,
      true,
      false,
      null,
      null,
    ])
  })

  it("filtrlar: noma'lum holat na kirgan, na kirmaganlar ro'yxatiga tushadi", () => {
    const rows = [worker(1), worker(0), worker(null), worker(0, "INACTIVE"), worker(3, "TERMINATED")]
    const count = (f: EmployeeFilter) => rows.filter((e) => matchesFilter(e, f)).length
    expect([count("all"), count("signed"), count("unsigned"), count("inactive")]).toEqual([5, 2, 2, 2])
  })
})
