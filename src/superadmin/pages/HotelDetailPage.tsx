import { useState } from "react"
import { Link, useParams } from "react-router-dom"
import {
  Activity,
  ArrowLeft,
  BedDouble,
  Building2,
  Check,
  Copy,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  MapPin,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  ScrollText,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { panelError } from "../api/client"
import {
  useBranches,
  useCreateStaff,
  useDeactivateHotel,
  useEnterHotel,
  useMoveStaffBranch,
  useDeleteBranch,
  useHotelRooms,
  useHotelStaff,
  useHotels,
  useResetStaffPassword,
  useSaveBranch,
  useSaveHotel,
  useSetAdminBranches,
  useSetStaffStatus,
  type HotelStaff,
  type PanelBranch,
  type PanelHotel,
} from "../api/panel"
import { HotelPurgeDialog } from "../components/HotelPurgeDialog"
import {
  PanelBadge,
  PanelButton,
  PanelCard,
  PanelDialog,
  PanelEmpty,
  PanelInput,
  PanelNotice,
  PanelSelect,
  PanelSection,
  PanelStat,
  PanelTabs,
} from "../components/ui"
import { tr } from "@/i18n"
import {
  branchChoiceError,
  branchSummary,
  toggleBranch,
} from "@/features/employees/lib/adminForm"

const STAFF_STATUS: Record<string, string> = {
  ACTIVE: tr("Faol"),
  INACTIVE: tr("To'xtatilgan"),
  TERMINATED: tr("Ishdan bo'shatilgan"),
}

/** Xodim rollari — backend qabul qiladigan qiymatlar. */
const USER_TYPES: [string, string][] = [
  ["ADMIN", tr("Administrator")],
  ["MANAGER", tr("Menejer")],
  ["RECEPTIONIST", tr("Qabulxona")],
  ["HOUSEKEEPER", tr("Farrosh")],
  ["MAINTENANCE", tr("Usta")],
  ["ACCOUNTANT", tr("Buxgalter")],
]

const ROOM_STATUS: Record<string, string> = {
  AVAILABLE: tr("Bo'sh"),
  OCCUPIED: tr("Band"),
  RESERVED: tr("Bron qilingan"),
  CLEANING: tr("Tozalanmoqda"),
  MAINTENANCE: tr("Ta'mirda"),
  OUT_OF_ORDER: tr("Ishlamaydi"),
}

/** Bitta mehmonxona: umumiy ko'rinish, filiallar, xonalar va xodimlar. */
type HotelTab = "overview" | "branches" | "rooms" | "staff"

const LINK_BUTTON =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.09] px-3.5 text-[13px] font-medium text-slate-300 transition-colors hover:bg-white/[0.04] hover:text-slate-100"

export function HotelDetailPage() {
  const { hotelId = "" } = useParams()
  const [tab, setTab] = useState<HotelTab>("overview")
  const { data: hotels = [] } = useHotels()
  const hotel = hotels.find((h) => h.id === hotelId) || null
  const enter = useEnterHotel()
  const save = useSaveHotel()
  const deactivate = useDeactivateHotel()
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [purging, setPurging] = useState<PanelHotel | null>(null)

  const openFull = async () => {
    if (!hotel) return
    setError(null)
    try {
      await enter.mutateAsync({ hotelId: hotel.id })
    } catch (e) {
      setError(panelError(e))
    }
  }

  const copyId = async () => {
    if (!hotel) return
    try {
      await navigator.clipboard.writeText(hotel.id)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // clipboard ruxsati bo'lmasa — hech narsa
    }
  }

  const stop = async () => {
    if (!hotel) return
    if (
      !confirm(
        tr("\"{{name}}\" to'xtatiladi.\n\n", { name: hotel.name }) +
          tr("Xodimlar tizimga kira olmaydi — ular sabab yozilgan ekranni ") +
          tr("ko'radi. Ochiq turgan sessiyalar ham darhol to'xtaydi.\n\n") +
          tr("Barcha ma'lumot va tarix saqlanadi, xohlagan payt qayta ") +
          tr("faollashtirasiz. Davom etasizmi?")
      )
    )
      return
    setError(null)
    try {
      await deactivate.mutateAsync(hotel.id)
    } catch (e) {
      setError(panelError(e))
    }
  }

  const resume = async () => {
    if (!hotel) return
    setError(null)
    try {
      await save.mutateAsync({ id: hotel.id, status: "ACTIVE" })
    } catch (e) {
      setError(panelError(e))
    }
  }

  const statusTone =
    hotel?.status === "ACTIVE"
      ? "success"
      : hotel?.status === "SUSPENDED"
        ? "warning"
        : "danger"

  return (
    <div>
      <Link
        to="/panel/hotels"
        className="mb-3 inline-flex items-center gap-1.5 text-xs text-slate-500 transition-colors hover:text-slate-200"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {tr("Mehmonxonalar")}
      </Link>

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-slate-100">
              {hotel?.name || tr("Mehmonxona")}
            </h1>
            {hotel && (
              <PanelBadge tone={statusTone}>
                {hotel.status === "ACTIVE"
                  ? tr("Faol")
                  : hotel.status === "SUSPENDED"
                    ? tr("Vaqtincha to'xtatilgan")
                    : tr("To'xtatilgan")}
              </PanelBadge>
            )}
          </div>
          <p className="mt-0.5 text-[13px] text-slate-500">
            {hotel
              ? `${hotel.code}${hotel.city ? ` · ${hotel.city}` : ""} · ${hotel.stars}★`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <PanelButton onClick={() => void openFull()} disabled={enter.isPending || !hotel}>
            <LogIn className="h-4 w-4" />
            {tr("To'liq boshqarish")}
          </PanelButton>
          <Link className={LINK_BUTTON} to={`/panel/api-logs?hotel_id=${hotelId}`}>
            <Activity className="h-4 w-4" />
            {tr("Jurnal")}
          </Link>
          <Link className={LINK_BUTTON} to={`/panel/audit?hotel_id=${hotelId}`}>
            <ScrollText className="h-4 w-4" />
            {tr("Tarix")}
          </Link>
          <PanelButton
            variant="ghost"
            onClick={() => void copyId()}
            disabled={!hotel}
            title={tr("Nusxalash")}
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </PanelButton>
          {hotel &&
            (hotel.status === "ACTIVE" ? (
              <PanelButton
                variant="danger"
                onClick={() => void stop()}
                disabled={deactivate.isPending}
              >
                <PauseCircle className="h-4 w-4" />
                {tr("To'xtatish")}
              </PanelButton>
            ) : (
              <PanelButton onClick={() => void resume()} disabled={save.isPending}>
                <PlayCircle className="h-4 w-4" />
                {tr("Faollashtirish")}
              </PanelButton>
            ))}
          {hotel && (
            <PanelButton
              variant="danger"
              onClick={() => setPurging(hotel)}
              title={tr("Mehmonxonani butunlay o'chirish")}
            >
              <Trash2 className="h-4 w-4" />
            </PanelButton>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4">
          <PanelNotice>{error}</PanelNotice>
        </div>
      )}

      <PanelTabs<HotelTab>
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "overview", label: tr("Umumiy") },
          { key: "branches", label: tr("Filiallar"), count: hotel?.branch_count },
          { key: "rooms", label: tr("Xonalar"), count: hotel?.room_count },
          { key: "staff", label: tr("Xodimlar"), count: hotel?.user_count },
        ]}
      />

      {tab === "overview" && (
        <OverviewTab
          hotel={hotel}
          hotelId={hotelId}
          onTab={setTab}
          onEnter={openFull}
          entering={enter.isPending}
        />
      )}
      {tab === "branches" && <BranchesTab hotelId={hotelId} />}
      {tab === "rooms" && <RoomsTab hotelId={hotelId} />}
      {tab === "staff" && <StaffTab hotelId={hotelId} />}

      <HotelPurgeDialog hotel={purging} onClose={() => setPurging(null)} />
    </div>
  )
}

function OverviewTab({
  hotel,
  hotelId,
  onTab,
  onEnter,
  entering,
}: {
  hotel: PanelHotel | null
  hotelId: string
  onTab: (tab: HotelTab) => void
  onEnter: () => Promise<void>
  entering: boolean
}) {
  if (!hotel) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-5 w-5 animate-spin text-slate-600" />
      </div>
    )
  }

  const address = [hotel.address_line1, hotel.city, hotel.country]
    .filter(Boolean)
    .join(", ")

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <PanelStat label={tr("Filiallar")} value={hotel.branch_count} icon={MapPin} />
        <PanelStat label={tr("Xonalar")} value={hotel.room_count} icon={BedDouble} />
        <PanelStat label={tr("Xodimlar")} value={hotel.user_count} icon={Users} />
        <PanelStat label={tr("Yulduz")} value={`${hotel.stars}★`} icon={Building2} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <PanelCard>
          <PanelSection title={tr("Aloqa")}>
            <div className="space-y-2">
              <Info icon={Phone} label={tr("Telefon")} value={hotel.phone} />
              <Info icon={Mail} label={tr("Pochta")} value={hotel.email} />
              <Info icon={MapPin} label={tr("Manzil")} value={address} />
            </div>
            {hotel.description && (
              <p className="mt-3 border-t border-white/[0.06] pt-3 text-[12px] leading-relaxed text-slate-500">
                {hotel.description}
              </p>
            )}
          </PanelSection>
        </PanelCard>

        <PanelCard>
          <PanelSection title={tr("Tezkor amallar")}>
            <div className="grid gap-1.5">
              <PanelButton
                variant="ghost"
                className="justify-start"
                onClick={() => onTab("branches")}
              >
                <MapPin className="h-4 w-4" />
                {tr("Filiallar")} · {hotel.branch_count ?? 0}
              </PanelButton>
              <PanelButton
                variant="ghost"
                className="justify-start"
                onClick={() => onTab("rooms")}
              >
                <BedDouble className="h-4 w-4" />
                {tr("Xonalar")} · {hotel.room_count ?? 0}
              </PanelButton>
              <PanelButton
                variant="ghost"
                className="justify-start"
                onClick={() => onTab("staff")}
              >
                <Users className="h-4 w-4" />
                {tr("Xodimlar")} · {hotel.user_count ?? 0}
              </PanelButton>
              <PanelButton
                className="mt-1 justify-start"
                disabled={entering}
                onClick={() => void onEnter()}
              >
                <LogIn className="h-4 w-4" />
                {tr("To'liq boshqarish")}
              </PanelButton>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <Link
                  className={cn(LINK_BUTTON, "justify-center px-2")}
                  to={`/panel/api-logs?hotel_id=${hotelId}`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  {tr("Jurnal")}
                </Link>
                <Link
                  className={cn(LINK_BUTTON, "justify-center px-2")}
                  to={`/panel/audit?hotel_id=${hotelId}`}
                >
                  <ScrollText className="h-3.5 w-3.5" />
                  {tr("Tarix")}
                </Link>
              </div>
            </div>
          </PanelSection>
        </PanelCard>
      </div>
    </div>
  )
}

function Info({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Phone
  label: string
  value?: string | null
}) {
  return (
    <div className="flex items-start gap-2 text-[13px]">
      <Icon className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-slate-600" />
      <span className="w-20 flex-shrink-0 text-slate-500">{label}</span>
      <span className="min-w-0 break-words text-slate-300">{value || "—"}</span>
    </div>
  )
}

function BranchesTab({ hotelId }: { hotelId: string }) {
  const { data: branches = [], isLoading } = useBranches(hotelId)
  const save = useSaveBranch()
  const remove = useDeleteBranch()
  const enter = useEnterHotel()
  const [editing, setEditing] = useState<Partial<PanelBranch> | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Filiallar ajratilgan: har filial o'z sozlamalari bilan — asosiy tizim
  // shu filialda (xohlasa to'g'ridan-to'g'ri Sozlamalar sahifasida) ochiladi
  const open = async (branch: PanelBranch, path?: string) => {
    setError(null)
    try {
      await enter.mutateAsync({ hotelId, branchId: branch.id, path })
    } catch (e) {
      setError(panelError(e))
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!editing) return
    setError(null)
    try {
      await save.mutateAsync({ ...editing, hotelId })
      setEditing(null)
    } catch (e) {
      setError(panelError(e))
    }
  }

  const drop = async (branch: PanelBranch) => {
    if (!confirm(tr("\"{{name}}\" filiali o'chiriladi. Davom etasizmi?", { name: branch.name }))) return
    setError(null)
    try {
      await remove.mutateAsync(branch.id)
    } catch (e) {
      setError(panelError(e))
    }
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <PanelButton onClick={() => setEditing({})}>
          <Plus className="h-4 w-4" />
          {tr("Filial qo'shish")}
        </PanelButton>
      </div>

      {error && <PanelNotice>{error}</PanelNotice>}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-5 w-5 animate-spin text-slate-600" />
        </div>
      ) : branches.length === 0 ? (
        <PanelEmpty>{tr("Filial yo'q")}</PanelEmpty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {branches.map((branch) => (
            <PanelCard key={branch.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-100">
                    <span className="truncate">{branch.name}</span>
                    {branch.is_main_branch && (
                      <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                        {tr("asosiy")}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {tr("{{code}}{{v}} · {{v2}} xona", { code: branch.code, v: branch.city ? ` · ${branch.city}` : "", v2: branch.room_count ?? 0 })}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <PanelButton
                  className="h-8 text-xs"
                  disabled={enter.isPending}
                  title={tr("Asosiy tizimni shu filialda ochish")}
                  onClick={() => open(branch)}
                >
                  {tr("Kirish")}
                </PanelButton>
                <PanelButton
                  variant="ghost"
                  className="h-8 text-xs"
                  disabled={enter.isPending}
                  title={tr("Shu filialning sozlamalarini ochish")}
                  onClick={() => open(branch, "/settings")}
                >
                  {tr("Sozlamalar")}
                </PanelButton>
                <PanelButton
                  variant="ghost"
                  className="h-8 text-xs"
                  onClick={() => setEditing(branch)}
                >
                  {tr("Tahrirlash")}
                </PanelButton>
                <PanelButton
                  variant="danger"
                  className="h-8 text-xs"
                  onClick={() => drop(branch)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {tr("O'chirish")}
                </PanelButton>
              </div>
            </PanelCard>
          ))}
        </div>
      )}

      <PanelDialog
        open={!!editing}
        title={editing?.id ? tr("Filialni tahrirlash") : tr("Yangi filial")}
        onClose={() => setEditing(null)}
      >
        <form onSubmit={submit} className="space-y-3">
          <PanelInput
            label={tr("Nomi")}
            value={editing?.name || ""}
            onChange={(e) => setEditing((b) => ({ ...b, name: e.target.value }))}
            required
          />
          <PanelInput
            label={tr("Kod")}
            value={editing?.code || ""}
            onChange={(e) => setEditing((b) => ({ ...b, code: e.target.value }))}
            maxLength={20}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <PanelInput
              label={tr("Shahar")}
              value={editing?.city || ""}
              onChange={(e) =>
                setEditing((b) => ({ ...b, city: e.target.value }))
              }
            />
            <PanelInput
              label={tr("Telefon")}
              value={editing?.phone || ""}
              onChange={(e) =>
                setEditing((b) => ({ ...b, phone: e.target.value }))
              }
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={!!editing?.is_main_branch}
              onChange={(e) =>
                setEditing((b) => ({ ...b, is_main_branch: e.target.checked }))
              }
            />
            {tr("Asosiy filial")}
          </label>

          {error && <PanelNotice>{error}</PanelNotice>}

          <div className="flex justify-end gap-2 pt-1">
            <PanelButton
              type="button"
              variant="ghost"
              onClick={() => setEditing(null)}
            >
              {tr("Bekor qilish")}
            </PanelButton>
            <PanelButton type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Saqlash")}
            </PanelButton>
          </div>
        </form>
      </PanelDialog>
    </div>
  )
}

function StaffTab({ hotelId }: { hotelId: string }) {
  const { data: staff = [], isLoading } = useHotelStaff(hotelId)
  const { data: branches = [] } = useBranches(hotelId)
  const setStatus = useSetStaffStatus()
  const resetPassword = useResetStaffPassword()
  const createStaff = useCreateStaff()
  const moveBranch = useMoveStaffBranch()
  const setAdminBranches = useSetAdminBranches()
  // Administratorning mas'ul filiallari (dialog): kim va hozirgi tanlov
  const [scope, setScope] = useState<{
    person: HotelStaff
    all: boolean
    ids: string[]
  } | null>(null)

  const submitScope = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!scope) return
    const problem = branchChoiceError(scope.all, scope.ids)
    if (problem) return setError(problem)
    setError(null)
    try {
      await setAdminBranches.mutateAsync({
        id: scope.person.id,
        allBranches: scope.all,
        branchIds: scope.ids,
      })
      setNotice(tr("{{username}} uchun mas'ul filiallar saqlandi", { username: scope.person.username }))
      setScope(null)
      window.setTimeout(() => setNotice(null), 4000)
    } catch (e) {
      setError(panelError(e))
    }
  }

  // Filiallar ajratilgan: xodim qaysi filialda ishlashi shu yerdan o'zgaradi
  const move = async (person: HotelStaff, branchId: string) => {
    if (!branchId || branchId === person.branch_id) return
    setError(null)
    try {
      const r = await moveBranch.mutateAsync({ id: person.id, branchId })
      setNotice(tr("{{username}} → {{branch}} filialiga o'tkazildi", { username: person.username, branch: r.branch_name }))
      window.setTimeout(() => setNotice(null), 4000)
    } catch (e) {
      setError(panelError(e))
    }
  }
  const [target, setTarget] = useState<HotelStaff | null>(null)
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [draft, setDraft] = useState<{
    username: string
    password: string
    first_name: string
    last_name: string
    user_type: string
    // Administrator uchun: bo'sh — barcha filial
    branch_ids: string[]
  } | null>(null)

  const submitNew = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft) return
    setError(null)
    try {
      await createStaff.mutateAsync({
        hotelId,
        ...draft,
        branch_ids: draft.user_type === "ADMIN" ? draft.branch_ids : [],
      })
      setNotice(tr("{{username}} qo'shildi", { username: draft.username }))
      setDraft(null)
      window.setTimeout(() => setNotice(null), 4000)
    } catch (e) {
      setError(panelError(e))
    }
  }

  const submitPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!target) return
    setError(null)
    try {
      await resetPassword.mutateAsync({ id: target.id, password })
      setNotice(tr("{{username}} uchun parol almashtirildi", { username: target.username }))
      setTarget(null)
      setPassword("")
      window.setTimeout(() => setNotice(null), 4000)
    } catch (e) {
      setError(panelError(e))
    }
  }

  const toggle = async (person: HotelStaff) => {
    const next = person.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"
    setError(null)
    try {
      await setStatus.mutateAsync({ id: person.id, status: next })
    } catch (e) {
      setError(panelError(e))
    }
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <PanelButton
          onClick={() =>
            setDraft({
              username: "",
              password: "",
              first_name: "",
              last_name: "",
              user_type: "RECEPTIONIST",
              branch_ids: [],
            })
          }
        >
          <UserPlus className="h-4 w-4" />
          {tr("Xodim qo'shish")}
        </PanelButton>
      </div>

      {error && <PanelNotice>{error}</PanelNotice>}
      {notice && <PanelNotice tone="success">{notice}</PanelNotice>}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-5 w-5 animate-spin text-slate-600" />
        </div>
      ) : staff.length === 0 ? (
        <PanelEmpty>{tr("Xodim yo'q")}</PanelEmpty>
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#101216]">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.02] text-left text-[11px] text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">{tr("Xodim")}</th>
                <th className="px-3 py-2 font-medium">{tr("Login")}</th>
                <th className="px-3 py-2 font-medium">{tr("Roli")}</th>
                <th className="px-3 py-2 font-medium">{tr("Filial")}</th>
                <th className="px-3 py-2 font-medium">{tr("Holat")}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {staff.map((person) => (
                <tr key={person.id} className="hover:bg-white/[0.02]">
                  <td className="px-3 py-2 text-slate-200">
                    {person.first_name} {person.last_name}
                  </td>
                  <td className="px-3 py-2 text-slate-400">{person.username}</td>
                  <td className="px-3 py-2 text-slate-400">{person.user_type}</td>
                  <td className="px-3 py-2">
                    {branches.length > 1 && person.user_type !== "SUPER_ADMIN" ? (
                      <select
                        className="h-7 max-w-[160px] rounded-md border border-white/10 bg-slate-950/60 px-1.5 text-xs text-slate-200 focus:border-emerald-500/60 focus:outline-none"
                        value={person.branch_id || ""}
                        disabled={moveBranch.isPending}
                        onChange={(e) => move(person, e.target.value)}
                        title={tr("Filialga o'tkazish")}
                      >
                        {!person.branch_id && <option value="">—</option>}
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-slate-400">{person.branch_name || "—"}</span>
                    )}
                    {/* Administrator: qaysi filiallarga mas'ul */}
                    {person.user_type === "ADMIN" && branches.length > 1 && (
                      <button
                        type="button"
                        className={cn(
                          "mt-1 block max-w-[200px] truncate text-left text-[11px] underline decoration-dotted underline-offset-2",
                          person.all_branches === false ? "text-amber-300" : "text-slate-500"
                        )}
                        title={tr("Mas'ul filiallarni o'zgartirish")}
                        onClick={() => {
                          setError(null)
                          setScope({
                            person,
                            all: person.all_branches !== false,
                            ids: person.branch_ids || [],
                          })
                        }}
                      >
                        {branchSummary(
                          {
                            all_branches: person.all_branches !== false,
                            branch_ids: person.branch_ids || [],
                          },
                          branches
                        )}
                      </button>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px]",
                        person.status === "ACTIVE"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-white/5 text-slate-400"
                      )}
                    >
                      {STAFF_STATUS[person.status] || person.status}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1.5">
                      <PanelButton
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => setTarget(person)}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        {tr("Parol")}
                      </PanelButton>
                      <PanelButton
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => toggle(person)}
                      >
                        {person.status === "ACTIVE" ? tr("To'xtatish") : tr("Faollashtirish")}
                      </PanelButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PanelDialog
        open={!!draft}
        title={tr("Yangi xodim")}
        onClose={() => setDraft(null)}
      >
        <form onSubmit={submitNew} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <PanelInput
              label={tr("Ism")}
              value={draft?.first_name || ""}
              onChange={(e) =>
                setDraft((d) => d && { ...d, first_name: e.target.value })
              }
              required
            />
            <PanelInput
              label={tr("Familiya")}
              value={draft?.last_name || ""}
              onChange={(e) =>
                setDraft((d) => d && { ...d, last_name: e.target.value })
              }
              required
            />
          </div>
          <PanelInput
            label={tr("Login")}
            value={draft?.username || ""}
            onChange={(e) =>
              setDraft((d) => d && { ...d, username: e.target.value })
            }
            autoComplete="off"
            required
          />
          <PanelInput
            label={tr("Parol")}
            type="text"
            value={draft?.password || ""}
            onChange={(e) =>
              setDraft((d) => d && { ...d, password: e.target.value })
            }
            minLength={6}
            autoComplete="new-password"
            required
          />
          <PanelSelect
            label={tr("Roli")}
            value={draft?.user_type || "RECEPTIONIST"}
            onChange={(e) =>
              setDraft((d) => d && { ...d, user_type: e.target.value })
            }
          >
            {USER_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </PanelSelect>
          {draft?.user_type === "ADMIN" && branches.length > 1 && (
            <div>
              <p className="mb-1.5 text-xs text-slate-400">{tr("Mas'ul filiallar")}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {branches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      className="accent-emerald-500"
                      checked={draft.branch_ids.includes(b.id)}
                      onChange={() =>
                        setDraft((d) => d && { ...d, branch_ids: toggleBranch(d.branch_ids, b.id) })
                      }
                    />
                    <span className="truncate">{b.name}</span>
                  </label>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                {tr("Hech biri belgilanmasa — administrator barcha filialga mas'ul bo'ladi.")}
              </p>
            </div>
          )}
          <p className="text-[11px] text-slate-500">
            {tr("Xodim asosiy filialga biriktiriladi va shu login bilan tizimga kiradi.")}
          </p>
          {error && <PanelNotice>{error}</PanelNotice>}
          <div className="flex justify-end gap-2 pt-1">
            <PanelButton
              type="button"
              variant="ghost"
              onClick={() => setDraft(null)}
            >
              {tr("Bekor qilish")}
            </PanelButton>
            <PanelButton type="submit" disabled={createStaff.isPending}>
              {createStaff.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {tr("Qo'shish")}
            </PanelButton>
          </div>
        </form>
      </PanelDialog>

      <PanelDialog
        open={!!scope}
        title={tr("{{v}} — mas'ul filiallar", { v: scope?.person.username || "" })}
        onClose={() => setScope(null)}
      >
        <form onSubmit={submitScope} className="space-y-3">
          <label className="flex items-start gap-2 text-sm text-slate-200">
            <input
              type="radio"
              name="panel-admin-scope"
              className="mt-1 accent-emerald-500"
              checked={!!scope?.all}
              onChange={() => setScope((s) => s && { ...s, all: true })}
            />
            <span>
              {tr("Barcha filiallar")}
              <span className="block text-[11px] text-slate-500">
                {tr("Keyin ochiladigan filiallar ham kiradi")}
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-slate-200">
            <input
              type="radio"
              name="panel-admin-scope"
              className="mt-1 accent-emerald-500"
              checked={!!scope && !scope.all}
              onChange={() => setScope((s) => s && { ...s, all: false })}
            />
            <span>
              {tr("Faqat tanlangan filiallar")}
              <span className="block text-[11px] text-slate-500">
                {tr("Boshqa filiallarning ma'lumoti va xabarnomalari unga ko'rinmaydi")}
              </span>
            </span>
          </label>
          {scope && !scope.all && (
            <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pl-6">
              {branches.map((b) => (
                <label key={b.id} className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    className="accent-emerald-500"
                    checked={scope.ids.includes(b.id)}
                    onChange={() =>
                      setScope((s) => s && { ...s, ids: toggleBranch(s.ids, b.id) })
                    }
                  />
                  <span className="truncate">{b.name}</span>
                </label>
              ))}
            </div>
          )}
          {error && <PanelNotice>{error}</PanelNotice>}
          <div className="flex justify-end gap-2">
            <PanelButton type="button" variant="ghost" onClick={() => setScope(null)}>
              {tr("Bekor qilish")}
            </PanelButton>
            <PanelButton type="submit" disabled={setAdminBranches.isPending}>
              {setAdminBranches.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Saqlash")}
            </PanelButton>
          </div>
        </form>
      </PanelDialog>

      <PanelDialog
        open={!!target}
        title={tr("{{v}} — yangi parol", { v: target?.username || "" })}
        onClose={() => setTarget(null)}
      >
        <form onSubmit={submitPassword} className="space-y-3">
          <PanelInput
            label={tr("Yangi parol")}
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />
          <p className="text-[11px] text-slate-500">
            {tr("Parolni xodimga o'zingiz yetkazasiz — tizim uni hech qayerga yubormaydi.")}
          </p>
          {error && <PanelNotice>{error}</PanelNotice>}
          <div className="flex justify-end gap-2">
            <PanelButton
              type="button"
              variant="ghost"
              onClick={() => setTarget(null)}
            >
              {tr("Bekor qilish")}
            </PanelButton>
            <PanelButton type="submit" disabled={resetPassword.isPending}>
              {resetPassword.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {tr("Almashtirish")}
            </PanelButton>
          </div>
        </form>
      </PanelDialog>
    </div>
  )
}

/** Mehmonxonaning barcha xonalari — faqat ko'rish uchun. */
function RoomsTab({ hotelId }: { hotelId: string }) {
  const { data: rooms = [], isLoading } = useHotelRooms(hotelId)

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-5 w-5 animate-spin text-slate-600" />
      </div>
    )
  }

  if (rooms.length === 0) return <PanelEmpty>{tr("Xona yo'q")}</PanelEmpty>

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#101216]">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-white/[0.02] text-left text-[11px] text-slate-500">
            <tr>
              <th className="px-3 py-2.5 font-medium">{tr("Xona")}</th>
              <th className="px-3 py-2.5 font-medium">{tr("Qavat")}</th>
              <th className="px-3 py-2.5 font-medium">{tr("Turi")}</th>
              <th className="px-3 py-2.5 font-medium">{tr("Sig'imi")}</th>
              <th className="px-3 py-2.5 text-right font-medium">{tr("Narxi")}</th>
              <th className="px-3 py-2.5 font-medium">{tr("Holat")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {rooms.map((room) => (
              <tr key={room.id} className="hover:bg-white/[0.02]">
                <td className="px-3 py-2.5 font-medium text-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <BedDouble className="h-3.5 w-3.5 text-slate-600" />
                    {room.room_number}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-slate-400">{room.floor}</td>
                <td className="px-3 py-2.5 text-slate-400">{room.room_type}</td>
                <td className="px-3 py-2.5 text-slate-400">
                  {room.capacity ?? "—"}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">
                  {room.base_price.toLocaleString("uz-UZ", {
                    maximumFractionDigits: 0,
                  })}
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px]",
                      room.status === "AVAILABLE"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-white/5 text-slate-400"
                    )}
                  >
                    {ROOM_STATUS[room.status] || room.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
