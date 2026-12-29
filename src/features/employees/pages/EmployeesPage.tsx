import { useEffect, useState, useMemo, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  UserCog,
  Plus,
  Pencil,
  Trash2,
  LogOut,
  Loader2,
  X,
  Search,
  LayoutGrid,
  List,
  Building2,
  Clock,
  Camera,
  KeyRound,
  ShieldCheck,
  UserRound,
  Users,
  UserX,
  MonitorSmartphone,
  PowerOff,
  CheckCircle2,
  RotateCcw,
} from "lucide-react"
import {
  useEmployees,
  useCreateEmployee,
  useUpdateEmployee,
  useDeleteEmployee,
  useLogoutEmployee,
  usePermissionsList,
  useSetUserPermissions,
  useUserPermissions,
  uploadEmployeePhoto,
  useEmployeePhotos,
  EMPLOYEE_PHOTO_ACCEPT,
  EMPLOYEE_PHOTO_MAX_BYTES,
} from "../api/employees"
import {
  PERMISSION_TEMPLATES,
  templatePermissionIds,
  findMatchingTemplate,
} from "../permissionTemplates"
import { useBranches } from "@/features/rooms/api/rooms"
import { useWorkHoursSettings } from "@/features/settings/api/workHours"
import type { Employee } from "@/types/api"
import { usePermissions } from "@/lib/permissions"
import { FaceUsersCard } from "@/features/auth/components/FaceUsersCard"
import { AdminsCard } from "../components/AdminsCard"
import {
  DeleteIconButton,
  EditIconButton,
  EmployeeAvatar,
  EmployeeCard,
  LogoutButton,
  SessionBadge,
  StatusBadge,
} from "../components/EmployeeCard"
import { ROLE_LABELS, STATUS_LABELS, riseDelay } from "../lib/labels"
import { matchesFilter, signedIn, type EmployeeFilter } from "../lib/session"
import { useAuthStore } from "@/store/auth"
import { apiErrorMessage } from "@/lib/apiError"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { tr } from "@/i18n"

const selectClass =
  "w-full flex h-10 items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"

// Dialog ichidagi forma bo'limi: kichik sarlavha (ikonka bilan) + maydonlar
const FormSection = ({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof UserCog
  title: string
  children: ReactNode
}) => (
  <section className="space-y-2.5">
    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
      <Icon className="h-3.5 w-3.5 text-primary-500" />
      {title}
    </p>
    {children}
  </section>
)

export const EmployeesPage = () => {
  const { can, isAdmin, permissions, canManageSettings } = usePermissions()
  /* Menejer belgisi — `shift.force_close` ruxsati (loyihada menejer aynan
     shu bilan ajratiladi). Administrator ham kiradi. */
  const canResetFaces = isAdmin || permissions.includes("shift.force_close")
  const canCreate = can("employee.create")
  const canEdit = can("employee.update")
  const canDelete = can("employee.delete")
  const user = useAuthStore((s) => s.user)

  // Har 15 soniyada yangilanadi: kim tizimga kirgani va «Hisobdan chiqarish»
  // tugmasi faolligi eskirib qolmasin
  const { data: employees = [], isLoading } = useEmployees(15_000)
  const { data: branches = [] } = useBranches()
  const { data: allPermissions = [] } = usePermissionsList()
  // Xodim suratlari (user id -> URL) — jadval avatarlari uchun
  const { data: photosMap = {} } = useEmployeePhotos()
  // Ish vaqti nazorati yoqilganmi — faqat admin uchun izoh (belgi qachon
  // ahamiyatga ega bo'lishini ko'rsatish)
  const { data: workHoursSettings } = useWorkHoursSettings(isAdmin)
  const queryClient = useQueryClient()

  const createMutation = useCreateEmployee()
  const updateMutation = useUpdateEmployee()
  const deleteMutation = useDeleteEmployee()
  const logoutMutation = useLogoutEmployee()
  const setPermsMutation = useSetUserPermissions()

  // Rol shablonlari: menejer (admin emas) faqat "Farrosh", "Texnik xizmat",
  // "Qabulxona xodimi" va "Hostes" rollarini bera oladi — backend ham xuddi
  // shuni tekshiradi; ADMIN/SUPER_ADMIN istalgan rolni tanlashi mumkin.
  const roleOptions = useMemo(
    () =>
      PERMISSION_TEMPLATES.filter(
        (t) =>
          isAdmin ||
          t.id === "housekeeper" ||
          t.id === "maintenance" ||
          t.id === "receptionist" ||
          t.id === "hostess"
      ),
    [isAdmin]
  )

  const branchMap = useMemo(() => {
    const m: Record<string, string> = {}
    for (const b of branches) m[b.id] = b.name
    return m
  }, [branches])

  const [search, setSearch] = useState("")

  // Ko'rinish: grid (standart) yoki jadval — tanlov brauzerda saqlanadi
  const [viewMode, setViewModeState] = useState<"table" | "grid">(() => {
    try {
      return localStorage.getItem("employees_view_mode") === "table" ? "table" : "grid"
    } catch {
      return "grid"
    }
  })
  const setViewMode = (m: "table" | "grid") => {
    setViewModeState(m)
    try {
      localStorage.setItem("employees_view_mode", m)
    } catch {}
  }

  // Yuqoridagi sanoq kartalari filtr ham: bosilsa faqat o'sha xodimlar qoladi
  const [filter, setFilter] = useState<EmployeeFilter>("all")

  const filtered = employees.filter((e) => {
    if (!matchesFilter(e, filter)) return false
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      e.first_name?.toLowerCase().includes(q) ||
      e.last_name?.toLowerCase().includes(q) ||
      e.username?.toLowerCase().includes(q) ||
      (e.phone || "").includes(q) ||
      (e.email || "").toLowerCase().includes(q)
    )
  })

  // --- Dialog holati (yaratish/tahrirlash bitta dialogda) ---
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Employee | null>(null)
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [branchId, setBranchId] = useState("")
  const [hireDate, setHireDate] = useState("")
  const [status, setStatus] = useState("ACTIVE")
  // Ish jadvali: soat nechadan nechagacha va kuniga necha soat (default 8)
  const [workStart, setWorkStart] = useState("09:00")
  const [workEnd, setWorkEnd] = useState("18:00")
  const [workHours, setWorkHours] = useState("8")
  // Ish vaqti nazorati yoqilgan bo'lsa ham istalgan vaqtda ishlay oladi.
  // Faqat administrator ko'radi va o'zgartiradi (server ham tekshiradi).
  const [allowOutside, setAllowOutside] = useState(false)
  // Administrator hisoblari hech qachon cheklanmaydi — ularga belgi kerak emas
  const canSetOutside = isAdmin && (!editing || editing.user_type === "EMPLOYEE")

  // Boshlanish vaqti va kunlik soat kiritiladi — tugash vaqti avtomatik
  // hisoblanadi (tungi smenada yarim tundan oshib ketishi ham mumkin).
  const computeWorkEnd = (start: string, hours: string): string => {
    const [sh, sm] = start.split(":").map(Number)
    const h = parseInt(hours, 10)
    if (Number.isNaN(sh) || Number.isNaN(sm) || Number.isNaN(h)) return workEnd
    const total = (sh * 60 + sm + h * 60) % (24 * 60)
    const eh = Math.floor(total / 60)
    const em = total % 60
    return `${String(eh).padStart(2, "0")}:${String(em).padStart(2, "0")}`
  }
  const applyWorkStart = (start: string) => {
    setWorkStart(start)
    setWorkEnd(computeWorkEnd(start, workHours))
  }
  const applyWorkHours = (hours: string) => {
    setWorkHours(hours)
    setWorkEnd(computeWorkEnd(workStart, hours))
  }
  // Rol shabloni: yaratishda — biriktiriladigan rol (bo'sh — rolsiz),
  // tahrirlashda — yangi rol (bo'sh — o'zgartirilmaydi)
  const [roleTemplateId, setRoleTemplateId] = useState("")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Tahrirlanayotgan xodimning joriy ruxsatlari — joriy rolni aniqlash va
  // rol almashtirilganda to'liq almashtirish uchun
  const { data: editingPerms = [] } = useUserPermissions(editing?.id)
  const editingRole = useMemo(
    () =>
      editing
        ? findMatchingTemplate(
            (editingPerms as any[]).map((p: any) => p.id),
            allPermissions
          )
        : null,
    [editing, editingPerms, allPermissions]
  )

  // Xodim surati (yaratishda ham, tahrirlashda ham tanlash mumkin)
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)

  const handlePhoto = (file: File | null) => {
    if (photoPreview) URL.revokeObjectURL(photoPreview)
    if (!file) {
      setPhoto(null)
      setPhotoPreview(null)
      return
    }
    if (!EMPLOYEE_PHOTO_ACCEPT.split(",").includes(file.type)) {
      setErrorMsg(tr("Faqat JPG, PNG yoki WEBP rasm yuklash mumkin."))
      return
    }
    if (file.size > EMPLOYEE_PHOTO_MAX_BYTES) {
      setErrorMsg(tr("Rasm hajmi 5 MB dan oshmasligi kerak."))
      return
    }
    setErrorMsg(null)
    setPhoto(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  // Suratni yuklash — xodim saqlangach; xato bersa jarayonni buzmaydi
  const uploadPhotoFor = async (userId: string): Promise<string | null> => {
    if (!photo) return null
    try {
      setUploading(true)
      await uploadEmployeePhoto(userId, photo, user?.hotel_id)
      queryClient.invalidateQueries({ queryKey: ["employeePhotos"] })
      return null
    } catch (err) {
      return apiErrorMessage(err)
    } finally {
      setUploading(false)
    }
  }

  const openCreate = () => {
    setEditing(null)
    setFirstName("")
    setLastName("")
    setUsername("")
    setPassword("")
    setEmail("")
    setPhone("")
    setBranchId(user?.branch_id || branches[0]?.id || "")
    setHireDate(new Date().toISOString().slice(0, 10))
    setStatus("ACTIVE")
    setWorkStart("09:00")
    setWorkEnd("17:00")
    setWorkHours("8")
    setAllowOutside(false)
    // Menejer uchun standart — Farrosh; Qabulxona/Texnik xizmatni ham tanlashi
    // mumkin, admin xohlasa keyin tanlaydi
    setRoleTemplateId(isAdmin ? "" : "housekeeper")
    handlePhoto(null)
    setErrorMsg(null)
    setModalOpen(true)
  }

  const openEdit = (e: Employee) => {
    setEditing(e)
    setFirstName(e.first_name)
    setLastName(e.last_name)
    setUsername(e.username)
    setPassword("")
    setEmail(e.email || "")
    setPhone(e.phone || "")
    setBranchId(e.branch_id || "")
    setHireDate(e.hire_date || "")
    setStatus(e.status)
    setWorkStart(e.work_start || "09:00")
    setWorkEnd(e.work_end || "18:00")
    setWorkHours(String(e.work_hours_per_day ?? 8))
    setAllowOutside(e.allow_outside_work_hours === true)
    // Tahrirlashda rol standart "o'zgartirilmaydi" — tanlansagina almashadi
    setRoleTemplateId("")
    handlePhoto(null)
    setErrorMsg(null)
    setModalOpen(true)
  }

  const onSubmit = async () => {
    if (!firstName.trim() || !lastName.trim()) {
      setErrorMsg(tr("Ism va familiyani kiriting"))
      return
    }
    const hoursNum = parseInt(workHours, 10)
    if (Number.isNaN(hoursNum) || hoursNum < 1 || hoursNum > 24) {
      setErrorMsg(tr("Kunlik ish soati 1 dan 24 gacha bo'lishi kerak"))
      return
    }
    try {
      if (editing) {
        // Admin login/parolni ham almashtira oladi (bo'sh parol — o'zgarmaydi)
        const newUsername =
          isAdmin && username.trim() && username.trim() !== editing.username
            ? username.trim()
            : undefined
        const newPassword = isAdmin && password ? password : undefined
        if (newUsername && newUsername.length < 3) {
          setErrorMsg(tr("Login kamida 3 belgidan iborat bo'lishi kerak"))
          return
        }
        if (newPassword && newPassword.length < 6) {
          setErrorMsg(tr("Yangi parol kamida 6 belgidan iborat bo'lishi kerak"))
          return
        }
        await updateMutation.mutateAsync({
          id: editing.id,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          branch_id: branchId || undefined,
          status,
          work_hours_per_day: hoursNum,
          work_start: workStart,
          work_end: workEnd,
          username: newUsername,
          password: newPassword,
          // Faqat admin yuboradi — menejer bu belgini o'zgartira olmaydi
          allow_outside_work_hours: canSetOutside ? allowOutside : undefined,
        })
        // Yangi surat tanlangan bo'lsa — yuklaymiz (xato saqlashni buzmaydi)
        const photoErr = await uploadPhotoFor(editing.id)
        if (photoErr) {
          setModalOpen(false)
          alert(tr("Ma'lumotlar saqlandi, lekin surat yuklanmadi:\n") + photoErr)
          return
        }

        // Rol almashtirilgan bo'lsa — shablon ruxsatlari TO'LIQ almashtiriladi.
        // Menejer Farrosh/Texnik xizmat/Qabulxona doirasida — backend tekshiradi.
        if (roleTemplateId && editing.user_type !== "ADMIN") {
          const template = PERMISSION_TEMPLATES.find((t) => t.id === roleTemplateId)
          const permissionIds = template
            ? templatePermissionIds(template, allPermissions)
            : []
          if (permissionIds.length > 0) {
            try {
              await setPermsMutation.mutateAsync({
                userId: editing.id,
                permissionIds,
                currentIds: (editingPerms as any[]).map((p: any) => p.id),
              })
            } catch (permError) {
              setModalOpen(false)
              alert(
                tr("Ma'lumotlar saqlandi, lekin rolni almashtirishda xatolik:\n") +
                  apiErrorMessage(permError)
              )
              return
            }
          }
        }
      } else {
        if (username.trim().length < 3) {
          setErrorMsg(tr("Login kamida 3 belgidan iborat bo'lishi kerak"))
          return
        }
        if (password.length < 6) {
          setErrorMsg(tr("Parol kamida 6 belgidan iborat bo'lishi kerak"))
          return
        }
        if (!branchId) {
          setErrorMsg(tr("Filialni tanlang"))
          return
        }
        const branch = branches.find((b) => b.id === branchId)
        const hotelId = user?.hotel_id || branch?.hotel_id
        if (!hotelId) {
          setErrorMsg(tr("Mehmonxona aniqlanmadi"))
          return
        }
        const created = await createMutation.mutateAsync({
          hotel_id: hotelId,
          branch_id: branchId,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          username: username.trim(),
          password,
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          hire_date: hireDate || undefined,
          work_hours_per_day: hoursNum,
          work_start: workStart,
          work_end: workEnd,
          // Faqat admin yuboradi — menejer bu belgini qo'ya olmaydi
          allow_outside_work_hours: canSetOutside ? allowOutside : undefined,
        })

        // Surat tanlangan bo'lsa — yuklaymiz. Xodim allaqachon yaratilgan,
        // shuning uchun surat xatosi yaratishni bekor qilmaydi
        const photoErr = await uploadPhotoFor(created.id)
        if (photoErr) {
          alert(tr("Xodim qo'shildi, lekin surat yuklanmadi:\n") + photoErr)
        }

        // Rol tanlangan bo'lsa — shablon ruxsatlarini avtomatik biriktiramiz.
        // Xodim allaqachon yaratilgan, shuning uchun bu bosqich xato bersa ham
        // yaratish bekor bo'lmaydi — faqat ogohlantiramiz.
        const template = PERMISSION_TEMPLATES.find((t) => t.id === roleTemplateId)
        const permissionIds = template
          ? templatePermissionIds(template, allPermissions)
          : []
        if (permissionIds.length > 0) {
          try {
            await setPermsMutation.mutateAsync({
              userId: created.id,
              permissionIds,
              currentIds: [],
            })
          } catch (permError) {
            setModalOpen(false)
            alert(
              tr("Xodim qo'shildi, lekin rol ruxsatlarini biriktirishda xatolik yuz berdi:\n") +
                apiErrorMessage(permError) +
                tr("\nRolni keyinroq \"Ruxsatnomalar\" sahifasidan belgilashingiz mumkin.")
            )
            return
          }
        }
      }
      setModalOpen(false)
    } catch (e) {
      setErrorMsg(apiErrorMessage(e))
    }
  }

  // --- Tasdiqlash oynasi: hisobdan chiqarish yoki o'chirish ---
  // `open` alohida: oyna yopilayotganda (animatsiya) matni yo'qolib qolmaydi
  const [ask, setAsk] = useState<{
    kind: "logout" | "delete"
    employee: Employee
    open: boolean
  } | null>(null)
  const [askError, setAskError] = useState<string | null>(null)
  const openAsk = (kind: "logout" | "delete", employee: Employee) => {
    setAskError(null)
    setAsk({ kind, employee, open: true })
  }
  const closeAsk = () => setAsk((a) => a && { ...a, open: false })

  // Amal natijasi — pastda bir necha soniya ko'rinadigan xabar
  const [notice, setNotice] = useState<{ name: string; text: string } | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  const asking = deleteMutation.isPending || logoutMutation.isPending
  const onConfirm = async () => {
    if (!ask) return
    const { kind, employee: e } = ask
    setAskError(null)
    try {
      let text: string
      if (kind === "delete") {
        await deleteMutation.mutateAsync(e.id)
        text = tr("Xodim o'chirildi.")
      } else {
        // Xodimni barcha qurilmalarida hisobdan chiqarish (o'zini emas)
        const sessions = await logoutMutation.mutateAsync(e.id)
        text = sessions > 0 ? tr("Xodim hisobdan chiqarildi.") : tr("Xodim hozir tizimga kirmagan.")
      }
      closeAsk()
      setNotice({ name: `${e.first_name} ${e.last_name}`, text })
    } catch (err) {
      setAskError(apiErrorMessage(err))
    }
  }

  const saving =
    createMutation.isPending ||
    updateMutation.isPending ||
    setPermsMutation.isPending ||
    uploading

  const gridClass = "grid gap-3 sm:gap-4 grid-cols-[repeat(auto-fill,minmax(250px,1fr))]"

  if (isLoading) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">{tr("Xodimlar")}</h1>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[68px] rounded-2xl" />
          ))}
        </div>
        <div className={gridClass}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <Skeleton key={i} className="h-[320px] rounded-2xl" />
          ))}
        </div>
      </div>
    )
  }

  const activeCount = employees.filter((e) => e.status === "ACTIVE").length
  // Server kirish holatini faqat xodimni hisobdan chiqara oladiganlarga aytadi
  const sessionsKnown = employees.some((e) => signedIn(e) !== null)
  const tiles: { id: EmployeeFilter; label: string; icon: typeof Users; tone: string }[] = [
    { id: "all", label: tr("Hammasi"), icon: Users, tone: "bg-primary-50 text-primary-700" },
    ...(sessionsKnown
      ? [
          {
            id: "signed" as const,
            label: tr("Tizimga kirgan"),
            icon: MonitorSmartphone,
            tone: "bg-emerald-100 text-emerald-700",
          },
          {
            id: "unsigned" as const,
            label: tr("Tizimga kirmagan"),
            icon: PowerOff,
            tone: "bg-gray-100 text-gray-500",
          },
        ]
      : []),
    { id: "inactive", label: tr("Nofaol"), icon: UserX, tone: "bg-amber-100 text-amber-700" },
  ]

  const emptyState = (
    <div className="animate-dash-rise flex flex-col items-center gap-2 rounded-2xl border border-dashed py-14 text-gray-400">
      <UserCog className="h-8 w-8" />
      <p className="text-sm">{tr("Xodimlar topilmadi")}</p>
      {(search.trim() || filter !== "all") && (
        <button
          type="button"
          onClick={() => {
            setSearch("")
            setFilter("all")
          }}
          className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {tr("Filtrni tozalash")}
        </button>
      )}
    </div>
  )

  // Xodim kartalari (grid) — "grid" rejimida asosiy ko'rinish, "table"
  // rejimida esa mobil ekranda jadval o'rniga shu kartalar chiqadi
  // (kod dublikat bo'lmasligi uchun bitta konstantaga ajratilgan)
  const gridCards =
    filtered.length === 0 ? (
      emptyState
    ) : (
      /* auto-fill: ustunlar soni displayga qarab o'zi moslashadi */
      <div className={gridClass}>
        {filtered.map((e, i) => (
          <EmployeeCard
            key={e.id}
            employee={e}
            index={i}
            photo={photosMap[e.id]}
            branchName={e.branch_id ? branchMap[e.branch_id] : undefined}
            isSelf={e.id === user?.id}
            canEdit={canEdit}
            canDelete={canDelete}
            onEdit={() => openEdit(e)}
            onLogout={() => openAsk("logout", e)}
            onDelete={() => openAsk("delete", e)}
          />
        ))}
      </div>
    )

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-600 shadow-lg shadow-primary-500/25">
            <UserCog className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{tr("Xodimlar")}</h1>
            <p className="text-sm text-gray-500">
              {tr("Jami {{count}} ta xodim ·", { count: employees.length })}{" "}
              <span className="font-medium text-emerald-600">{tr("{{activeCount}} faol", { activeCount })}</span>
              {filtered.length !== employees.length && (
                <span className="font-medium text-primary-700">
                  {" "}{tr("· natija: {{count}} ta", { count: filtered.length })}
                </span>
              )}
            </p>
          </div>
        </div>
        {canCreate && (
          <Button onClick={openCreate} className="transition-transform active:scale-[0.97]">
            <Plus className="h-4 w-4 mr-2" />
            {tr("Xodim qo'shish")}
          </Button>
        )}
      </div>

      {/* Sanoq kartalari — bir qarashda holat, bosilsa filtr */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t, i) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={filter === t.id}
            onClick={() => setFilter(t.id)}
            style={riseDelay(i)}
            className={cn(
              "animate-dash-rise flex items-center gap-3 rounded-2xl border bg-white p-3.5 text-left transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md",
              filter === t.id
                ? "border-primary-400 shadow-md shadow-primary-500/10 ring-2 ring-primary-500/20"
                : "hover:border-primary-200"
            )}
          >
            <span
              className={cn(
                "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl",
                t.tone
              )}
            >
              <t.icon className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-2xl font-bold leading-none tabular-nums text-gray-900">
                {employees.filter((e) => matchesFilter(e, t.id)).length}
              </span>
              <span className="mt-1 block truncate text-xs text-gray-500">{t.label}</span>
            </span>
          </button>
        ))}
      </div>

      {/* Qidiruv + ko'rinish almashtirgich */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative max-w-xs flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            className="pl-9"
            placeholder={tr("Ism, login, telefon bo'yicha qidirish...")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="ml-auto flex rounded-lg border border-gray-200 bg-white p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("table")}
            title={tr("Jadval ko'rinishi")}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              viewMode === "table"
                ? "bg-primary-50 text-primary-700"
                : "text-gray-500 hover:text-gray-700"
            )}
          >
            <List className="h-4 w-4" />
            {tr("Jadval")}
          </button>
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            title={tr("Grid ko'rinishi")}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              viewMode === "grid"
                ? "bg-primary-50 text-primary-700"
                : "text-gray-500 hover:text-gray-700"
            )}
          >
            <LayoutGrid className="h-4 w-4" />
            {tr("Grid")}
          </button>
        </div>
      </div>

      {/* YUZ BILAN KIRISH — menejer va administrator uchun.

          Yuz tanilmay qolsa (soqol, ko'zoynak, jarohat yoki sifatsiz kadr)
          xodim tizimga umuman kira olmaydi: kirish uchun yuz kerak, yuzni
          almashtirish uchun esa kirish kerak. Bu yopiq halqani faqat
          tashqaridan uzish mumkin. */}
      {canResetFaces && (
        <details className="rounded-2xl border bg-white p-4">
          <summary className="cursor-pointer select-none text-sm font-semibold text-gray-900">
            {tr("Yuz bilan kirish — xodimlar holati")}
            <span className="ml-2 font-normal text-gray-500">
              {tr("yuzi tanilmay qolgan xodimning yuzini bekor qilish")}
            </span>
          </summary>
          <div className="mt-3">
            <FaceUsersCard />
          </div>
        </details>
      )}

      {/* ADMINISTRATORLAR — faqat sozlovchi va tizim ma'muri: administrator
          qo'shish va uni bir nechta filialga mas'ul qilish */}
      {canManageSettings && (
        <details className="rounded-2xl border bg-white p-4">
          <summary className="cursor-pointer select-none text-sm font-semibold text-gray-900">
            {tr("Administratorlar")}
            <span className="ml-2 font-normal text-gray-500">
              {tr("administrator qo'shish va filiallarga mas'ul qilish")}
            </span>
          </summary>
          <div className="mt-3">
            <AdminsCard branches={branches} />
          </div>
        </details>
      )}

      {/* GRID ko'rinishi — xodim kartalari */}
      {viewMode === "grid" && gridCards}

      {viewMode === "table" && (
      <>
      {/* MOBIL: jadval rejimida telefonda mavjud grid kartalar ko'rsatiladi */}
      <div className="md:hidden">{gridCards}</div>

      {/* DESKTOP/PLANSHET: jadval ko'rinishi */}
      <div className="animate-dash-rise hidden rounded-2xl border bg-white overflow-hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tr("F.I.Sh")}</TableHead>
              <TableHead>{tr("Roli")}</TableHead>
              <TableHead>{tr("Holat")}</TableHead>
              {sessionsKnown && <TableHead>{tr("Kirish holati")}</TableHead>}
              <TableHead>{tr("Telefon")}</TableHead>
              <TableHead>{tr("Filial")}</TableHead>
              <TableHead>{tr("Ishga olingan")}</TableHead>
              <TableHead>{tr("Ish vaqti")}</TableHead>
              {(canEdit || canDelete) && (
                <TableHead className="text-right">{tr("Amallar")}</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-6 text-gray-400">
                  {tr("Xodimlar topilmadi")}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>
                    <div className="flex items-center gap-2.5 pl-1">
                      <EmployeeAvatar employee={e} photo={photosMap[e.id]} />
                      <div>
                        <p className="font-medium leading-tight">
                          {e.first_name} {e.last_name}
                          {e.id === user?.id && (
                            <span className="ml-1.5 rounded-full bg-primary-50 px-1.5 py-0.5 text-[10px] font-semibold text-primary-700">
                              {tr("Siz")}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-gray-400 leading-tight">
                          @{e.username}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-gray-600">
                    {ROLE_LABELS[e.user_type] || e.user_type}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={e.status} />
                  </TableCell>
                  {sessionsKnown && (
                    <TableCell>
                      <SessionBadge employee={e} />
                    </TableCell>
                  )}
                  <TableCell className="text-gray-600">{e.phone || "—"}</TableCell>
                  <TableCell className="text-gray-600">
                    {(e.branch_id && branchMap[e.branch_id]) || "—"}
                  </TableCell>
                  <TableCell className="text-gray-600">{e.hire_date || "—"}</TableCell>
                  <TableCell className="text-gray-600 whitespace-nowrap">
                    {e.work_start || "09:00"}–{e.work_end || "18:00"}
                    <span className="text-xs text-gray-400">
                      {" "}
                      · {tr("{{count}} soat", { count: e.work_hours_per_day ?? 8 })}
                    </span>
                    {e.user_type === "EMPLOYEE" && e.allow_outside_work_hours === true && (
                      <span
                        title={tr("Ish vaqti nazorati yoqilgan bo'lsa ham bu xodim istalgan vaqtda tizimda ishlay oladi.")}
                        className="ml-1.5 inline-flex rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700"
                      >
                        {tr("Ish vaqtidan tashqari ham")}
                      </span>
                    )}
                  </TableCell>
                  {(canEdit || canDelete) && (
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {canEdit && e.id !== user?.id && (
                          <LogoutButton employee={e} onClick={() => openAsk("logout", e)} className="h-8" />
                        )}
                        {canEdit && <EditIconButton onClick={() => openEdit(e)} />}
                        {canDelete && e.id !== user?.id && (
                          <DeleteIconButton onClick={() => openAsk("delete", e)} />
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      </>
      )}

      {/* Amal natijasi — pastda, ro'yxat qayerga aylantirilgan bo'lsa ham ko'rinadi */}
      {notice && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
          <div
            role="status"
            className="animate-dash-rise pointer-events-auto flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 shadow-lg"
          >
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
            <span>
              <b className="font-semibold">{notice.name}</b> — {notice.text}
            </span>
          </div>
        </div>
      )}

      {/* Tasdiqlash: hisobdan chiqarish (sariq) yoki o'chirish (qizil) */}
      <Dialog open={!!ask?.open} onOpenChange={(open) => !open && !asking && closeAsk()}>
        <DialogContent
          className="gap-0 p-0 sm:max-w-[420px]"
          showCloseButton={false}
          aria-describedby={undefined}
        >
          {ask && (
            <>
              <div className="flex flex-col items-center px-6 pt-6 text-center">
                <span
                  className={cn(
                    "flex h-12 w-12 items-center justify-center rounded-full",
                    ask.kind === "delete" ? "bg-red-50 text-red-600" : "bg-amber-100 text-amber-700"
                  )}
                >
                  {ask.kind === "delete" ? <Trash2 className="h-5 w-5" /> : <LogOut className="h-5 w-5" />}
                </span>
                <DialogTitle className="mt-3 text-base font-bold">
                  {ask.kind === "delete" ? tr("Xodimni o'chirish") : tr("Hisobdan chiqarish")}
                </DialogTitle>
                <div className="mt-3 flex max-w-full items-center gap-2.5 rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-left">
                  <EmployeeAvatar employee={ask.employee} photo={photosMap[ask.employee.id]} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-900">
                      {ask.employee.first_name} {ask.employee.last_name}
                    </p>
                    <p className="truncate text-xs text-gray-400">@{ask.employee.username}</p>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-gray-600">
                  {ask.kind === "delete"
                    ? tr("{{first_name}} {{last_name}} xodimini o'chirasizmi?", { first_name: ask.employee.first_name, last_name: ask.employee.last_name })
                    : tr("{{first_name}} {{last_name}} hisobdan chiqarilsinmi? U sayt va mobil ilovadan chiqadi, lekin paroli bilan qayta kira oladi.", { first_name: ask.employee.first_name, last_name: ask.employee.last_name })}
                </p>
                {ask.kind === "logout" && (ask.employee.active_sessions ?? 0) > 0 && (
                  <p className="mt-1.5 text-xs text-gray-400">
                    {tr("Ochiq kirishlar: {{count}} ta", { count: ask.employee.active_sessions ?? 0 })}
                  </p>
                )}
                {askError && (
                  <div
                    role="alert"
                    className="mt-3 w-full whitespace-pre-line rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-left text-sm text-red-600"
                  >
                    {askError}
                  </div>
                )}
              </div>
              <div className="mt-5 flex gap-2 border-t px-6 py-4">
                <Button variant="outline" className="flex-1" onClick={closeAsk} disabled={asking}>
                  {tr("Bekor qilish")}
                </Button>
                <Button
                  onClick={onConfirm}
                  disabled={asking}
                  className={cn(
                    "flex-1",
                    ask.kind === "delete"
                      ? "bg-red-600 text-white hover:bg-red-700"
                      : "bg-amber-400 text-amber-950 hover:bg-amber-500"
                  )}
                >
                  {asking && <Loader2 className="h-4 w-4 animate-spin" />}
                  {ask.kind === "delete" ? tr("O'chirish") : tr("Hisobdan chiqarish")}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        {/* overflow-hidden QO'YILMAYDI — dialog asosidagi overflow-y-auto
            ishlashi kerak, aks holda pastdagi Rol bo'limi kichik ekranlarda
            ko'rinmay qoladi (scroll bo'lmaydi) */}
        <DialogContent className="gap-0 p-0 sm:max-w-[580px]">
          {/* Sarlavha — ikonka kartochkasi bilan, scrollda tepada qoladi */}
          <div className="sticky top-0 z-10 flex items-center gap-3 rounded-t-lg border-b bg-white px-5 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-600 shadow-lg shadow-primary-500/25">
              {editing ? (
                <Pencil className="h-4 w-4 text-white" />
              ) : (
                <Plus className="h-5 w-5 text-white" />
              )}
            </div>
            <div>
              <DialogTitle className="text-base font-bold">
                {editing ? tr("Xodimni tahrirlash") : tr("Yangi xodim")}
              </DialogTitle>
              <p className="mt-0.5 text-xs text-gray-500">
                {editing
                  ? `${editing.first_name} ${editing.last_name} · @${editing.username}`
                  : tr("Ma'lumotlarni to'ldiring — surat va rol ixtiyoriy")}
              </p>
            </div>
          </div>

          <div className="space-y-6 px-5 py-5">
            {/* Surat — bosib tanlanadi, ustiga borganda kamera chiqadi */}
            <div className="flex flex-col items-center gap-1.5">
              <label className="group/photo relative block cursor-pointer" title={tr("Surat tanlash")}>
                {photoPreview ? (
                  <img
                    src={photoPreview}
                    alt={tr("Surat")}
                    className="h-24 w-24 rounded-full border-2 border-primary-100 object-cover shadow-sm"
                  />
                ) : editing && photosMap[editing.id] ? (
                  <img
                    src={photosMap[editing.id]}
                    alt={tr("Joriy surat")}
                    className="h-24 w-24 rounded-full border-2 border-primary-100 object-cover shadow-sm"
                  />
                ) : (
                  <span className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-dashed border-gray-300 bg-gray-50 text-gray-300">
                    <UserRound className="h-10 w-10" />
                  </span>
                )}
                <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 opacity-0 transition-opacity group-hover/photo:opacity-100">
                  <Camera className="h-6 w-6 text-white" />
                </span>
                <span className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-primary-600 text-white shadow ring-2 ring-white">
                  <Camera className="h-3.5 w-3.5" />
                </span>
                <input
                  type="file"
                  accept={EMPLOYEE_PHOTO_ACCEPT}
                  className="hidden"
                  onChange={(ev) => {
                    handlePhoto(ev.target.files?.[0] ?? null)
                    ev.target.value = ""
                  }}
                />
              </label>
              {photoPreview ? (
                <button
                  type="button"
                  onClick={() => handlePhoto(null)}
                  className="flex items-center gap-1 text-xs text-gray-400 transition-colors hover:text-red-500"
                >
                  <X className="h-3 w-3" />
                  {tr("Suratni olib tashlash")}
                </button>
              ) : (
                <p className="text-xs text-gray-400">
                  {tr("Surat qo'shish uchun bosing (ixtiyoriy)")}
                </p>
              )}
            </div>

            <FormSection icon={UserRound} title={tr("Shaxsiy ma'lumotlar")}>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-600">{tr("Ism *")}</label>
                  <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-600">{tr("Familiya *")}</label>
                  <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-600">{tr("Telefon")}</label>
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+998..."
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-600">{tr("Email")}</label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>
            </FormSection>

            {/* Kirish hisobi: yaratishda hammaga, tahrirlashda faqat adminga */}
            {(!editing || isAdmin) && (
              <FormSection icon={KeyRound} title={tr("Kirish hisobi")}>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-gray-600">
                      {tr("Login")}{" "}{!editing && "*"}
                    </label>
                    <Input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={tr("Kamida 3 belgi")}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-gray-600">
                      {editing ? tr("Yangi parol") : tr("Parol *")}
                    </label>
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        editing ? tr("O'zgartirmaslik uchun bo'sh qoldiring") : tr("Kamida 6 belgi")
                      }
                    />
                  </div>
                </div>
                {editing && (
                  <p className="text-xs text-gray-400">
                    {tr("Login yoki parol o'zgartirilsa, xodim keyingi kirishda yangi ma'lumotlardan foydalanadi.")}
                  </p>
                )}
              </FormSection>
            )}

            <FormSection icon={Building2} title={tr("Ish joyi")}>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-600">{tr("Filial *")}</label>
                  <select
                    className={selectClass}
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                  >
                    <option value="">{tr("Filialni tanlang")}</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                {editing ? (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-gray-600">{tr("Holat")}</label>
                    <select
                      className={selectClass}
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      {Object.entries(STATUS_LABELS).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-gray-600">
                      {tr("Ishga olish sanasi")}
                    </label>
                    <Input
                      type="date"
                      value={hireDate}
                      onChange={(e) => setHireDate(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </FormSection>
            {/* Boshlanish vaqti + kunlik soat kiritiladi, tugashi avto hisoblanadi */}
            <FormSection icon={Clock} title={tr("Ish vaqti")}>
              <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-3">
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-gray-600">
                      {tr("Boshlanishi")}
                    </label>
                    <Input
                      type="time"
                      className="bg-white"
                      value={workStart}
                      onChange={(e) => applyWorkStart(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-gray-600">
                      {tr("Kuniga (soat)")}
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={24}
                      className="bg-white"
                      value={workHours}
                      onChange={(e) => applyWorkHours(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-gray-600">
                      {tr("Tugashi (avto)")}
                    </label>
                    <Input
                      type="time"
                      value={workEnd}
                      readOnly
                      tabIndex={-1}
                      className="pointer-events-none bg-gray-100 text-gray-500"
                    />
                  </div>
                </div>
                <p className="mt-2 text-xs text-gray-400">
                  {tr("Boshlanish vaqti va kunlik soatni kiriting — tugash vaqti avtomatik hisoblanadi.")}
                </p>
              </div>
              {/* Ish vaqti nazoratidan ozod qilish — faqat administrator */}
              {canSetOutside && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-gray-200 p-3">
                  <Checkbox
                    checked={allowOutside}
                    onCheckedChange={(v) => setAllowOutside(v === true)}
                    className="mt-0.5"
                  />
                  <span className="text-sm">
                    <b className="font-medium text-gray-900">
                      {tr("Ish vaqtidan tashqari ham ishlay oladi")}
                    </b>
                    <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">
                      {tr("Ish vaqti nazorati yoqilgan bo'lsa ham bu xodim istalgan vaqtda tizimda ishlay oladi.")}
                      {workHoursSettings && !workHoursSettings.enforce && (
                        <>
                          {" "}
                          {tr("Hozir nazorat o'chirilgan (uni sozlovchi yoqadi) — belgi u yoqilgandagina ahamiyatga ega.")}
                        </>
                      )}
                    </span>
                  </span>
                </label>
              )}
            </FormSection>
            {/* Rol — yaratishda biriktiriladi, tahrirlashda almashtiriladi.
                Menejer Farrosh, Texnik xizmat, Qabulxona xodimi va Hostesni tanlay oladi,
                admin barcha rollarni (backend ham xuddi shuni tekshiradi) */}
            {!editing ? (
              <FormSection icon={ShieldCheck} title={tr("Rol{{v}}", { v: !isAdmin ? " *" : "" })}>
                <select
                  className={selectClass}
                  value={roleTemplateId}
                  onChange={(e) => setRoleTemplateId(e.target.value)}
                >
                  {isAdmin && <option value="">{tr("Rolsiz (keyin belgilanadi)")}</option>}
                  {roleOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-gray-400">
                  {tr("Tanlangan rolga mos ruxsatlar xodimga avtomatik biriktiriladi.")}
                </p>
              </FormSection>
            ) : (
              editing.user_type !== "ADMIN" && (
                <FormSection icon={ShieldCheck} title={tr("Rol")}>
                  <select
                    className={selectClass}
                    value={roleTemplateId}
                    onChange={(e) => setRoleTemplateId(e.target.value)}
                  >
                    <option value="">
                      {tr("O'zgartirilmasin (joriy: {{v}})", { v: editingRole?.name ||
                        ((editingPerms as any[]).length > 0
                          ? tr("maxsus to'plam")
                          : tr("rolsiz")) })}
                    </option>
                    {roleOptions.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-400">
                    {tr("Yangi rol tanlansa, xodim ruxsatlari shu rol shabloni bilan TO'LIQ almashtiriladi.")}
                    {!isAdmin &&
                      tr(" Menejer faqat Farrosh, Texnik xizmat, Qabulxona xodimi va Hostes rollarini biriktira oladi.")}
                  </p>
                </FormSection>
              )
            )}

            {errorMsg && (
              <div className="whitespace-pre-line rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-600">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Futer — scrollda pastda qoladi */}
          <div className="sticky bottom-0 z-10 flex justify-end gap-2 rounded-b-lg border-t bg-white px-5 py-3.5">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              {tr("Bekor qilish")}
            </Button>
            <Button onClick={onSubmit} disabled={saving} className="min-w-[120px]">
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editing ? tr("Saqlash") : tr("Qo'shish")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
