import { describe, expect, it } from "vitest"

import { authorizeParams, forgetAuthorize, isKnownHost, pendingAuthorize, rememberAuthorize } from "./authorize"

const memory = () => {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

const SEARCH = "?client_id=mcp_1&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&state=s%201&utm=x"

describe("authorizeParams", () => {
  it("faqat OAuth maydonlarini oladi", () => {
    expect(authorizeParams(SEARCH)).toEqual({
      client_id: "mcp_1",
      redirect_uri: "https://claude.ai/cb",
      state: "s 1",
    })
    expect(authorizeParams("")).toEqual({})
  })
})

describe("isKnownHost", () => {
  it("faqat aynan tanish manzillar", () => {
    expect(isKnownHost("claude.ai")).toBe(true)
    expect(isKnownHost("ChatGPT.com")).toBe(true)
    expect(isKnownHost("claude.ai.evil.example")).toBe(false)
    expect(isKnownHost("evil-claude.ai")).toBe(false)
  })
})

describe("pendingAuthorize", () => {
  it("kirgandan keyin o'sha so'rovga qaytaradi", () => {
    const store = memory()
    expect(pendingAuthorize(1000, store)).toBeNull()
    rememberAuthorize(SEARCH, 1000, store)
    expect(pendingAuthorize(1000 + 60_000, store)).toBe("/oauth/authorize" + SEARCH)
    forgetAuthorize(store)
    expect(pendingAuthorize(1000 + 60_000, store)).toBeNull()
  })

  it("eskirgan yoki buzilgan yozuvga qaytarmaydi", () => {
    const store = memory()
    rememberAuthorize(SEARCH, 1000, store)
    expect(pendingAuthorize(1000 + 10 * 60_000 + 1, store)).toBeNull()
    store.setItem("mcp-authorize", "{not json")
    expect(pendingAuthorize(1000, store)).toBeNull()
    store.setItem("mcp-authorize", JSON.stringify({ search: 5, at: 1000 }))
    expect(pendingAuthorize(1000, store)).toBeNull()
  })
})
