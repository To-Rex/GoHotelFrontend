import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"

/* Xodim bildirishnomalari — /notifications/. Mobil ilova bilan bitta ro'yxat:
   telefonga push bo'lib ketgan xabar shu yerda ham turadi va bir joyda
   o'qilgani ikkinchisida ham o'qilgan bo'ladi. */

export interface StaffNotification {
  id: string
  /** Mobil tur: newTask / problemAccepted / critical / inventory / debt / system */
  type: string
  title: string
  message: string
  /** ISO, zonali */
  timestamp: string | null
  is_read: boolean
  /** Xabar nima haqida: room_cleaned, feedback, debt_left, ai_plan ... */
  entity_type?: string | null
  entity_id?: string | null
}

export const NOTIFICATIONS_KEY = ["notifications"]

/** `scope` — kim va qaysi filial: almashganda ro'yxat aralashmaydi. */
export const useNotifications = (scope: string, enabled: boolean) =>
  useQuery({
    queryKey: [...NOTIFICATIONS_KEY, scope],
    queryFn: async () =>
      (await api.get<StaffNotification[]>("/notifications/", { params: { limit: 50 } })).data,
    enabled,
    refetchInterval: 30_000,
  })

/** `id` berilsa — bitta xabar, berilmasa — hammasi o'qilgan bo'ladi. */
export const useMarkNotificationsRead = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id?: string) =>
      api.put(id ? `/notifications/${id}/read` : "/notifications/read-all"),
    // Raqam darhol kamayadi — server javobini kutmaydi
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: NOTIFICATIONS_KEY })
      queryClient.setQueriesData<StaffNotification[]>({ queryKey: NOTIFICATIONS_KEY }, (old) =>
        old?.map((n) => (!id || n.id === id ? { ...n, is_read: true } : n))
      )
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  })
}
