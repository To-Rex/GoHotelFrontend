import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"

/** Mehmonxona administratori va uning filial mas'uliyati.
 *  `all_branches` — barcha filial (keyin ochilganlari ham); aks holda faqat
 *  `branch_ids`. Faqat sozlovchi va tizim ma'muri boshqaradi. */
export interface HotelAdmin {
  id: string
  username: string
  first_name: string
  last_name: string
  phone: string | null
  email: string | null
  status: string
  last_login_at: string | null
  all_branches: boolean
  branch_ids: string[]
}

export interface HotelAdminPayload {
  username?: string
  password?: string
  first_name?: string
  last_name?: string
  phone?: string | null
  status?: string
  all_branches?: boolean
  branch_ids?: string[]
}

export const useHotelAdmins = (enabled = true) =>
  useQuery({
    queryKey: ["hotelAdmins"],
    queryFn: async () => {
      const { data } = await api.get<HotelAdmin[]>("/admins/")
      return Array.isArray(data) ? data : []
    },
    enabled,
  })

/** `id` bo'lsa — tahrirlash, bo'lmasa — yangi administrator. */
export const useSaveHotelAdmin = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...body }: HotelAdminPayload & { id?: string }) => {
      const { data } = id
        ? await api.put<HotelAdmin>(`/admins/${id}`, body)
        : await api.post<HotelAdmin>("/admins/", body)
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hotelAdmins"] }),
  })
}
