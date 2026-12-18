import { describe, expect, it } from "vitest"

import { PRESENCE_PING_MS, throttledPing } from "./presence"

describe("faollik signali", () => {
  it("harakat ko'p bo'lsa ham daqiqada bir marta ketadi", () => {
    let clock = 1_000
    let sent = 0
    const onActivity = throttledPing(() => sent++, () => clock)

    onActivity() // birinchi harakat — darhol
    onActivity()
    clock += PRESENCE_PING_MS - 1
    onActivity()
    expect(sent).toBe(1)

    clock += 1
    onActivity()
    expect(sent).toBe(2)
  })
})
