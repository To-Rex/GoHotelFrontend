import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api } from "@/lib/api"
import type { AuthorizeParams } from "../lib/authorize"

/* AI ilovalarni ulash (MCP): Claude, ChatGPT va boshqalar tizimga xodim
   nomidan, uning ruxsatlari doirasida ulanadi. Filialda yoqilmagan bo'lsa
   hech kim ulana olmaydi; o'zgartirish alohida ruxsat. Qoidalar serverda
   (mcp_oauth.py, mcp_server.py). */

export interface McpSettings {
  enabled: boolean
  write: boolean
  /** Ilovaga kiritiladigan manzil */
  url: string
  can_manage: boolean
  can_see_all: boolean
}

export interface McpConnection {
  id: string
  client_name: string
  user_id: string
  user_name: string | null
  write: boolean
  created_at: string | null
  last_used_at: string | null
}

export interface ConsentInfo {
  client_name: string
  redirect_host: string
  /** Faqat mehmonxona xodimi ulay oladi */
  staff: boolean
  enabled: boolean
  write: boolean
}

export const useMcpSettings = (enabled = true) =>
  useQuery({
    queryKey: ["mcpSettings"],
    enabled,
    queryFn: async () => (await api.get<McpSettings>("/mcp-connect/settings")).data,
    staleTime: 60_000,
    // Eski serverda endpoint yo'q — karta ko'rinmaydi
    retry: false,
  })

export const useSaveMcpSettings = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (next: { enabled: boolean; write: boolean }) =>
      (await api.put<McpSettings>("/mcp-connect/settings", next)).data,
    onSuccess: (data) => qc.setQueryData(["mcpSettings"], data),
  })
}

export const useMcpConnections = (scope: "mine" | "all", enabled = true) =>
  useQuery({
    queryKey: ["mcpConnections", scope],
    enabled,
    queryFn: async () =>
      (await api.get<McpConnection[]>("/mcp-connect/connections", { params: { scope } })).data,
  })

export const useRevokeMcpConnection = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => void (await api.delete(`/mcp-connect/connections/${id}`)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["mcpConnections"] }),
  })
}

export const previewConsent = async (params: AuthorizeParams) =>
  (await api.post<ConsentInfo>("/mcp-connect/preview", params)).data

/** Rozilik yoki rad: javobda ilovaga qaytish manzili. */
export const decideConsent = async (params: AuthorizeParams, approve: { write: boolean } | null) =>
  (
    await api.post<{ redirect_to: string }>(
      approve ? "/mcp-connect/approve" : "/mcp-connect/deny",
      approve ? { ...params, write: approve.write } : params
    )
  ).data.redirect_to
