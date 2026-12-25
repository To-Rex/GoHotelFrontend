/* MCP (Claude, ChatGPT ulanishi): OAuth "topish" hujjatlari.

   Tashqi AI ilova ularni saytning ILDIZIDAN qidiradi
   (/.well-known/oauth-...), bu yo'llar esa backendga emas, saytga keladi —
   shuning uchun ularni saytning o'zi beradi (vite.config.ts).

   DIQQAT: mazmuni backenddagi bilan AYNAN bir xil bo'lishi shart
   (GoHotelBackend: app/application/services/mcp_oauth.py —
   authorization_server_metadata, protected_resource_metadata). Birini
   o'zgartirsangiz, ikkinchisini ham o'zgartiring. */

const MCP_PATH = "/api/v1/mcp"
const AUTHORIZATION_SERVER = "/.well-known/oauth-authorization-server"
const PROTECTED_RESOURCE = "/.well-known/oauth-protected-resource"

/** Shu yo'l uchun hujjat; bizniki bo'lmasa `null`. `base` — saytning ommaviy manzili. */
export function discoveryDocument(url: string, base: string): Record<string, unknown> | null {
  const path = url.split("?")[0].replace(/\/+$/, "")
  const site = base.replace(/\/+$/, "")
  if (path === AUTHORIZATION_SERVER) {
    return {
      issuer: site,
      authorization_endpoint: `${site}/oauth/authorize`,
      token_endpoint: `${site}/api/v1/oauth/token`,
      registration_endpoint: `${site}/api/v1/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["gohotel.read", "gohotel.write", "offline_access"],
      authorization_response_iss_parameter_supported: true,
    }
  }
  if (path === PROTECTED_RESOURCE || path === PROTECTED_RESOURCE + MCP_PATH) {
    return {
      resource: site + MCP_PATH,
      authorization_servers: [site],
      scopes_supported: ["gohotel.read", "gohotel.write"],
      bearer_methods_supported: ["header"],
      resource_name: "GoHotel",
    }
  }
  return null
}
