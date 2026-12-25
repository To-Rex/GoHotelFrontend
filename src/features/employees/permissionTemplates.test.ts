import { describe, expect, it } from "vitest"

import type { Permission } from "@/types/api"
import {
  PERMISSION_TEMPLATES,
  findMatchingTemplate,
  resolveTemplatePermissions,
} from "./permissionTemplates"

const CODES = [
  "reservation.create", "reservation.update", "reservation.view", "guest.view",
  "room.view", "room.status.update", "housekeeping.task.update",
  "housekeeping.cleaning.complete", "finance.payment.create", "finance.view",
  "hostess.check_in", "hostess.check_out", "hostess.room_clean",
]
const LIST = CODES.map((code, i) => ({ id: `p${i}`, code, name: code, module: code.split(".")[0] })) as Permission[]
const template = (id: string) => PERMISSION_TEMPLATES.find((t) => t.id === id)!
const codesOf = (id: string) => resolveTemplatePermissions(template(id), LIST).map((p) => p.code)

describe("Hostes shabloni", () => {
  it("faqat uchta tasdiq ruxsatini beradi — pul va bron tahririsiz", () => {
    expect(codesOf("hostess")).toEqual(["hostess.check_in", "hostess.check_out", "hostess.room_clean"])
  })

  it("boshqa rollarga hostes ruxsati qo'shilib ketmaydi", () => {
    for (const id of ["housekeeper", "housekeepingLead", "receptionist", "manager", "accountant", "maintenance", "viewer"]) {
      expect([id, codesOf(id).filter((c) => c.startsWith("hostess."))]).toEqual([id, []])
    }
  })

  it("xodim ruxsatlari shablonga mos bo'lsa rol nomi topiladi", () => {
    const ids = LIST.filter((p) => p.code.startsWith("hostess.")).map((p) => p.id)
    expect(findMatchingTemplate(ids, LIST)?.id).toBe("hostess")
  })
})
