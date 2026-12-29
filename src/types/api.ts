export interface Guest {
  id: string;
  hotel_id: string;
  first_name: string;
  last_name: string;
  /** POST /guests: passport/telefon bo'yicha MAVJUD mehmon qaytarildi
   *  (yangisi yaratilmadi) */
  existing?: boolean;
  /** GET /guests/lookup: nima bo'yicha mos kelgani */
  matched_by?: "passport" | "phone" | null;
  email?: string;
  phone?: string;
  // Backend maydon nomlari (app/application/dto/guest.py)
  passport_number?: string;
  id_document_type?: string;
  id_document_number?: string;
  birth_date?: string;
  notes?: string;
  nationality?: string;
  address?: string;
  city?: string;
  country?: string;
  preferences?: string;
  /* QORA RO'YXAT.

     Ilgari bu yerda ishlatilmaydigan `is_blacklisted: boolean` turgan edi —
     backendda bunday maydon yo'q edi va hech qayerda o'qilmasdi. Endi
     haqiqiy maydonlar: sana qo'yilgan bo'lsa mehmon ro'yxatda, sabab esa
     "nega?" degan savolga javob beradi. */
  blacklisted_at?: string | null;
  blacklist_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoomType {
  id: string;
  name: string;
  description?: string;
  capacity: number;
  base_price: number;
  amenities: any[];
  is_active: boolean;
  created_at: string;
}

export interface Floor {
  id: string;
  hotel_id: string;
  branch_id: string;
  floor_number: number;
  name?: string;
  created_at: string;
}

export interface Room {
  id: string;
  hotel_id: string;
  branch_id: string;
  floor_id: string;
  room_type_id: string;
  room_number: string;
  base_price: number;
  capacity?: number;
  current_status: 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'CLEANING' | 'MAINTENANCE' | 'INSPECTION' | 'OUT_OF_SERVICE';
  notes?: string;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  /** Joriy holatga qachon o'tgani. `updated_at` bu ish uchun yaramaydi —
   *  u narx yoki izoh tahrirlansa ham yangilanadi. */
  status_changed_at?: string | null;
}

export interface RoomDetail extends Room {
  room_type?: RoomType;
  floor?: Floor;
}

export interface Reservation {
  id: string;
  hotel_id: string;
  branch_id: string;
  reservation_number: string;
  guest_id: string;
  room_id: string;
  booking_type: string;
  check_in_date: string;
  check_out_date: string;
  check_in_datetime?: string;
  check_out_datetime?: string;
  adults: number;
  children: number;
  status: 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED' | 'NO_SHOW';
  total_amount: number;
  paid_amount: number;
  payment_status: string;
  discount_amount: number;
  discount_percent: number;
  /** Qimmatroq xonaga ko'chirishda berilgan chegirma (so'm), bron
      chegirmasidan alohida. Eski server javobida bo'lmasligi mumkin */
  move_discount_amount?: number;
  /** Faol jarimalar (kech chiqish, shikast) yig'indisi — jamiga kirgan.
      Eski server javobida bo'lmasligi mumkin */
  penalty_amount?: number;
  /** Kunlik hisob: "12h" — 1 kecha = narx, "24h" — 1 kun = narx × 2.
      Bron yaratilganda yoziladi; eski server javobida bo'lmasligi mumkin */
  daily_unit?: string;
  notes?: string;
  cancelled_reason?: string;
  cancelled_at?: string;
  /** Resepsiya "mehmon chiqmoqda" deb belgilagan vaqt (chiqish jarayonida) */
  checkout_requested_at?: string | null;
  /** Xona ko'chirishlar auditi — kim, qachon, qaysi xonadan qaysinisiga */
  room_moves?: RoomMove[] | null;
  /** Hamrohlar — bron yaratilganda va turish davomida qo'shilganlar.
      Yozuv o'chirilmaydi: ketgani `left_at` bilan belgilanadi. */
  companions?: ReservationCompanion[] | null;
  /** Kechikib keladigan hamrohlar (joy band, hali kelmagan) */
  expected_companions?: ExpectedCompanion[] | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** Bron hamrohi. Kirish rasmiylashtirilgach xonadagilar o'zgarishi mumkin:
    `left_at` — ketdi (yozuv tarix uchun qoladi), `added_at` — turish
    davomida qo'shildi, `returned_at` — ketib yana qaytdi. Eski yozuvlarda
    faqat guest_id va name bor — ular "ichkarida" deb hisoblanadi. */
export interface ReservationCompanion {
  guest_id: string;
  name?: string | null;
  added_at?: string | null;
  added_by?: string | null;
  left_at?: string | null;
  left_by?: string | null;
  returned_at?: string | null;
  returned_by?: string | null;
  /** Kechikib kelishi kutilgan hamroh edi (keldi va biriktirildi) */
  arrived_late?: boolean | null;
  expected_since?: string | null;
  expected_name?: string | null;
}

/** Kechikib keladigan hamroh — hali mehmon emas, joy band qilingan.
    Kelganda bron oynasida "Keldi" bilan haqiqiy hamrohga aylanadi. */
export interface ExpectedCompanion {
  id: string;
  name?: string | null;
  phone?: string | null;
  note?: string | null;
  created_at?: string | null;
  created_by?: string | null;
}

export interface RoomMove {
  from_room_id: string;
  from_room_number?: string | null;
  to_room_id: string;
  to_room_number?: string | null;
  old_total: number;
  new_total: number;
  /** Shu ko'chirishning narx farqi (eski yozuvlarda yo'q) */
  price_increase?: number;
  /** Shu ko'chirishda berilgan chegirma, so'm (eski yozuvlarda yo'q) */
  discount_amount?: number;
  /** Ko'chirishdan keyingi jami ko'chirish chegirmasi (eski yozuvlarda yo'q) */
  move_discount_total?: number;
  /** Chegirma qaysi (arzon) xona narxidan hisoblangani — undan kam to'lanmaydi */
  discount_baseline_price?: number | null;
  moved_by: string;
  moved_by_name?: string | null;
  moved_at: string;
}

export interface ReservationDetail extends Reservation {
  guest?: Guest;
  room?: Room;
  services: any[];
  invoice?: any;
}

// --- Boshqaruv bo'limlari (admin/menejer) uchun tiplar ---

export interface Amenity {
  id: string;
  name: string;
  icon?: string | null;
  is_active: boolean;
  created_at: string;
}

// Global xizmatlar katalogi (GET /services/)
export interface ServiceCatalogItem {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  category: string;
  is_active: boolean;
  created_at?: string | null;
}

// Mehmonxona xizmatlari — narx bilan (GET /hotel-services/ yassi javob qaytaradi)
export interface HotelServiceItem {
  id: string;
  service_id: string;
  name: string;
  code: string;
  category: string;
  price: number;
  is_active: boolean;
}

export type HousekeepingTaskType =
  | 'CLEANING'
  | 'DEEP_CLEANING'
  | 'MAINTENANCE'
  | 'INSPECTION'
  | 'TURN_DOWN';
export type HousekeepingTaskStatus = 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type HousekeepingTaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

/** Vazifadagi bitta ish bandi — farrosh mobil ilovada belgilaydi */
export interface TaskChecklistItem {
  id: string;
  title: string;
  is_completed: boolean;
  sort_order: number;
}

export interface HousekeepingTask {
  id: string;
  hotel_id: string;
  branch_id: string;
  room_id: string;
  task_type: HousekeepingTaskType;
  status: HousekeepingTaskStatus;
  priority: HousekeepingTaskPriority;
  assigned_to?: string | null;
  notes?: string | null;
  scheduled_date?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  /** Scheduler tomonidan avtomatik yakunlangan (qo'lda emas) */
  auto_completed?: boolean;
  created_by: string;
  created_at: string;
  photo_count: number;
  /** Farrosh belgilaydigan ish bandlari — veb ekranida faqat ko'rsatiladi */
  checklist?: TaskChecklistItem[];
  checklist_done?: number;
  checklist_total?: number;
  room?: { id: string; room_number: string } | null;
  assigned_user?: { id: string; first_name: string; last_name: string } | null;
  branch?: { id: string; name: string } | null;
}

// Xo'jalik vazifasi fotohisoboti (GET /tasks/{id}/photos)
export interface TaskPhoto {
  id: string;
  file_name: string;
  mime_type?: string;
  file_size?: number;
  uploaded_by?: string | null;
  created_at?: string | null;
  download_url?: string;
}

// Xodim (GET /employees/ — backend UserResponse)
export interface Employee {
  id: string;
  user_type: 'SUPER_ADMIN' | 'ADMIN' | 'EMPLOYEE';
  hotel_id?: string | null;
  branch_id?: string | null;
  username: string;
  first_name: string;
  last_name: string;
  email?: string | null;
  phone?: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'TERMINATED';
  hire_date?: string | null;
  // Ish jadvali: kunlik soat va ish vaqti oralig'i ("HH:MM")
  work_hours_per_day?: number;
  work_start?: string;
  work_end?: string;
  // Ish vaqti nazorati yoqilgan bo'lsa ham istalgan vaqtda ishlay oladi
  // (faqat administrator belgilaydi). Eski serverda kelmaydi — `false`.
  allow_outside_work_hours?: boolean;
  termination_date?: string | null;
  is_deleted: boolean;
  last_login_at?: string | null;
  created_at: string;
  // Ochiq kirishlar soni (sayt, mobil ilova). null/undefined — server aytmadi:
  // so'ragan odam xodimni hisobdan chiqara olmaydi (yoki eski server).
  active_sessions?: number | null;
}

export interface Permission {
  id: string;
  code: string;
  name: string;
  module: string;
  description?: string | null;
}

// Xarajat (chiqim) yozuvi (GET /expenses/) — kim kiritgani bilan birga
export interface Expense {
  id: string;
  hotel_id: string;
  branch_id?: string | null;
  title: string;
  category?: string | null;
  amount: number;
  payment_method: string;
  expense_date: string;
  notes?: string | null;
  created_by: string;
  created_by_name?: string | null;
  created_at?: string | null;
  /** Qisman (aralash) to'lov: bir xarajatning bo'laklari shu kalit bilan
   *  bog'langan — har bo'lak alohida qator, o'z to'lov turi bilan */
  split_group?: string | null;
  /** Tahrirlar tarixi (eng eskisi birinchi). Bo'sh — tahrirlanmagan.
   *  Bo'lingan xarajatda barcha bo'laklarda bir xil. */
  edit_history?: ExpenseEdit[] | null;
}

/** Xarajat to'lov tarkibining bir bo'lagi (tarixda) */
export interface ExpensePaymentLayoutPart {
  payment_method: string;
  amount: number;
}

export interface ExpenseEditChange<T> {
  old: T;
  new: T;
}

/** Xarajatning bitta tahriri (`expenses.edit_history` yozuvi) */
export interface ExpenseEdit {
  /** ISO vaqt (UTC) */
  at: string;
  by?: string | null;
  by_name?: string | null;
  /** ADMIN / SUPER_ADMIN / CONFIGURATOR */
  by_role?: string | null;
  /** Tahrir sababi */
  note?: string | null;
  changes: {
    amount?: ExpenseEditChange<number>;
    payment?: ExpenseEditChange<ExpensePaymentLayoutPart[]>;
    category?: ExpenseEditChange<string | null>;
    title?: ExpenseEditChange<string>;
    expense_date?: ExpenseEditChange<string>;
    notes?: ExpenseEditChange<string | null>;
  };
}

/** To'lov usuli bo'yicha bir qator (GET /finance/summary) */
export interface FinanceMethodRow {
  key: string;
  pay: number;
  shop: number;
  expense: number;
}

/** Xarajat toifasi bo'yicha bir qator (GET /finance/summary) */
export interface FinanceCategoryRow {
  name: string;
  total: number;
  count: number;
}

/**
 * Moliya sahifasining yig'ma ko'rsatkichlari (GET /finance/summary).
 *
 * Jadvallar sahifalab olinadi — davrning to'liq ro'yxati brauzerga
 * kelmaydi, shuning uchun yig'indi serverda hisoblanadi.
 */
export interface FinanceSummary {
  income: number;
  payment_count: number;
  refunds: number;
  invoice_total: number;
  invoice_discount: number;
  invoice_paid: number;
  invoice_count: number;
  debt: number;
  expense_total: number;
  expense_count: number;
  expense_categories: FinanceCategoryRow[];
  shop_revenue: number;
  shop_paid_count: number;
  shop_debt: number;
  shop_debt_count: number;
  methods: FinanceMethodRow[];
  /** Davrda yozilgan faol jarimalar (kech chiqish, shikast). Eski server
      javobida bo'lmasligi mumkin */
  penalty_total?: number;
  penalty_count?: number;
  /** Davrda jarima uchun OLINGAN pul — `income` ichida allaqachon bor,
      faqat ajratib ko'rsatish uchun. Eski serverda bo'lmasligi mumkin */
  penalty_paid?: number;
}

// To'lov yozuvi (GET /finance/payments)
/** To'lov turi tahriri tarixi yozuvi (payments.method_changes). */
export interface PaymentMethodChange {
  old: string | null;
  new: string;
  by?: string | null;
  by_name?: string | null;
  /** Qaysi vazifada tahrirlagan: ADMIN / SUPER_ADMIN / MANAGER / RECEPTION
      (2026-11-09 dan oldingi yozuvlarda yo'q) */
  by_role?: string | null;
  at: string;
  note?: string | null;
  /** "full" — butun summa almashdi; "partial" — qismi yangi qatorga o'tdi
      (asl qatordagi yozuv); "split_from" — shu qator boshqa to'lovdan
      ajralgan (ajralgan qatordagi yozuv) */
  kind?: "full" | "partial" | "split_from" | null;
  /** Boshqa turga o'tgan summa (kind="partial" / "split_from") */
  amount?: number | null;
  /** Qisman o'tkazishda yaratilgan yangi to'lov raqami */
  new_payment_number?: string | null;
  /** Shu qator summasi tahrirdan oldin / keyin. Eski yozuvlarda yo'q —
      hozirgi summadan hisoblab olinadi (`paymentEdits`) */
  total_before?: number | null;
  total_after?: number | null;
  /** split_from: qaysi to'lovdan ajralgan va u tahrirdan oldin qancha edi */
  from_payment_number?: string | null;
  from_total?: number | null;
}

/** To'lovning bir qismi nima uchun: ROOM / PENALTY / SERVICE / EXTRA / REFUND / SHOP */
export interface PaymentPurposePart {
  kind: string;
  amount: number;
  /** Jarima turi ("Jarima: Kech chiqish") yoki do'konda mahsulotlar */
  label?: string | null;
}

export interface PaymentRecord {
  id: string;
  hotel_id: string;
  /** Do'kon to'lovida (`source: "SHOP"`) bo'sh */
  invoice_id?: string | null;
  payment_number?: string | null;
  amount: number;
  payment_method: string;
  payment_date: string;
  reference?: string | null;
  notes?: string | null;
  created_at: string;
  /** To'lov turi tahrirlari tarixi (butun yoki qisman). Tahrir pul
      olingan vaqtni (`created_at`) va sanani o'zgartirmaydi */
  method_changes?: PaymentMethodChange[] | null;

  /* --- To'lov nima uchun (GET /finance/payments; eski server bermaydi) --- */
  /** RESERVATION — bron to'lovi, SHOP — do'kon to'lovi */
  source?: 'RESERVATION' | 'SHOP' | null;
  /** Asosiy tur: ROOM / PENALTY / SERVICE / MIXED / REFUND / SHOP / EXTRA */
  kind?: string | null;
  parts?: PaymentPurposePart[] | null;
  /** Qarz to'lovi — mehmon chiqib ketgandan keyingi kunlarda olingan */
  after_checkout?: boolean | null;
  /** Pulni qabul qilgan xodim (id — filtr uchun; eski serverda yo'q) */
  created_by?: string | null;
  created_by_name?: string | null;
  reservation_id?: string | null;
  reservation_number?: string | null;
  reservation_status?: string | null;
  booking_type?: string | null;
  check_in_date?: string | null;
  check_out_date?: string | null;
  /** Soatlik bronda aniq soatlar */
  check_in_datetime?: string | null;
  check_out_datetime?: string | null;
  room_number?: string | null;
  guest_name?: string | null;
  sale_id?: string | null;
  /** Do'kon to'lovida — chekdagi mahsulotlar */
  items?: Array<{ product_name: string; quantity: number }> | null;
}

export interface Invoice {
  id: string;
  hotel_id: string;
  reservation_id: string;
  guest_id: string;
  invoice_number: string;
  invoice_date?: string;
  due_date?: string;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  status: 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'VOID' | 'REFUNDED';
  notes?: string;
  created_at: string;
  updated_at: string;
  /** Qaysi bron / mehmon / xona (ro'yxatda; eski serverda yo'q) */
  reservation_number?: string | null;
  guest_name?: string | null;
  room_number?: string | null;
}

// --- Talab, taklif va shikoyatlar (GET /feedback/) ---
// Qiymatlar backend app/domain/enums.py (FeedbackType/Status/Priority) bilan bir xil
export type FeedbackType = 'REQUEST' | 'SUGGESTION' | 'COMPLAINT';
export type FeedbackStatus = 'NEW' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';
export type FeedbackPriority = 'LOW' | 'MEDIUM' | 'HIGH';

/** Mehmon murojaati — kitobdagi bitta yozuv */
export interface GuestFeedback {
  id: string;
  hotel_id: string;
  branch_id?: string | null;
  guest_id?: string | null;
  reservation_id?: string | null;
  reservation_number?: string | null;
  room_id?: string | null;
  /** Nusxa — xona qayta nomlansa ham yozuvda eski raqam qoladi */
  room_number?: string | null;
  feedback_type: FeedbackType;
  status: FeedbackStatus;
  priority: FeedbackPriority;
  subject: string;
  body: string;
  guest_name?: string | null;
  guest_phone?: string | null;
  assigned_to?: string | null;
  assigned_to_name?: string | null;
  /** Javob / qaror — yopishda shart */
  resolution?: string | null;
  resolved_at?: string | null;
  resolved_by?: string | null;
  resolved_by_name?: string | null;
  created_by: string;
  created_by_name?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}
