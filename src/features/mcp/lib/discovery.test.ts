import { describe, expect, it } from "vitest"

import { discoveryDocument } from "./discovery"

const SITE = "https://gohotels.uz"

describe("discoveryDocument", () => {
  it("avtorizatsiya serveri hujjati sayt manzilidan tuziladi", () => {
    const doc = discoveryDocument("/.well-known/oauth-authorization-server", SITE + "/")
    expect(doc).toMatchObject({
      issuer: SITE,
      authorization_endpoint: SITE + "/oauth/authorize",
      token_endpoint: SITE + "/api/v1/oauth/token",
      registration_endpoint: SITE + "/api/v1/oauth/register",
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    })
  })

  it("himoyalangan manba hujjati ikkala yo'lda ham bir xil", () => {
    const short = discoveryDocument("/.well-known/oauth-protected-resource", SITE)
    const full = discoveryDocument("/.well-known/oauth-protected-resource/api/v1/mcp?x=1", SITE)
    expect(short).toEqual(full)
    expect(short).toMatchObject({ resource: SITE + "/api/v1/mcp", authorization_servers: [SITE] })
  })

  it("boshqa yo'llarga tegmaydi", () => {
    for (const url of ["/", "/oauth/authorize", "/.well-known/assetlinks.json", "/.well-known/oauth-protected-resource/other", "/api/v1/mcp"]) {
      expect(discoveryDocument(url, SITE)).toBeNull()
    }
  })
})
