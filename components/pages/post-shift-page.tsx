"use client"

import { useEffect, useMemo, useState } from "react"
import { CalendarClock, Check, Loader2, MapPin, PoundSterling, Plus, Search, StickyNote, Users, X } from "lucide-react"
import { PortalTopbar } from "@/components/portal-topbar"
import type { Page } from "@/components/portal-sidebar"
import { cn } from "@/lib/utils"
import type { ShiftProps } from "@/app/schemas/shift_schema"
import { usePortal } from "@/components/portal-store"

function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-sm font-medium text-foreground">{label}</span>
      {children}
      {error ? (
        <span className="text-xs font-medium text-destructive">{error}</span>
      ) : (
        hint && <span className="text-xs text-muted-foreground">{hint}</span>
      )}
    </label>
  )
}

function Section({ icon: Icon, title, children }: { icon: React.ElementType; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex items-center gap-2.5 border-b border-border px-5 py-3.5">
        <Icon size={17} className="text-primary" />
        <h2 className="font-display text-[15px] font-bold text-foreground">{title}</h2>
      </div>
      <div className="grid grid-cols-1 gap-5 p-5 sm:grid-cols-2">{children}</div>
    </section>
  )
}

const inputCls =
  "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/25 placeholder:text-muted-foreground disabled:opacity-60"

const CATEGORIES = ["Healthcare"]
const STATUS_VALUES: ShiftProps["status"][] = ["active", "completed", "cancelled"]
const STATUS_LABELS: Record<ShiftProps["status"], string> = {
  active: "Active",
  completed: "Completed: close it now (no-shows marked incomplete)",
  incomplete: "Incomplete",
  cancelled: "Cancelled: workers are told not to attend",
}
const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i
const US_ZIP = /^\d{5}(?:-?\d{4})?$/
const isPostcode = (v: string) => UK_POSTCODE.test(v.trim()) || US_ZIP.test(v.trim())
const POSTCODE_HELP = "Enter a full postcode or ZIP code, like L4 6UD or 78701"

const round2 = (n: number) => Math.round(n * 100) / 100
const money = (n: number) => `£${n.toFixed(2)}`

// minutes between two "HH:MM" times; an end at or before the start runs past midnight
function shiftMinutes(start: string, end: string) {
  if (!start || !end) return 0
  const [sh, sm] = start.split(":").map(Number)
  const [eh, em] = end.split(":").map(Number)
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0
  const s = sh * 60 + sm
  let e = eh * 60 + em
  if (e <= s) e += 24 * 60
  return e - s
}
const formatDuration = (m: number) => (m % 60 ? `${Math.floor(m / 60)} h ${m % 60} m` : `${m / 60} h`)

function calculateYearWeek(dateString: string) {
  const date = new Date(dateString)
  const year = date.getFullYear()
  const firstDayOfYear = new Date(year, 0, 1)
  const pastDaysOfYear = (date.valueOf() - firstDayOfYear.valueOf()) / 86400000
  const weekNumber = Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7)
  return `${year}-W${String(weekNumber).padStart(2, "0")}`
}
const calculateYearMonth = (d: string) => d.slice(0, 7)

// ---- Address: pick a saved one, or type a new one (saved for next time when the shift is published) ----

type SavedAddress = { id: string; location: string; postCode: string; client: string; useCount: number }

function AddressPicker({
  postCode,
  location,
  client,
  onPick,
  onPostCode,
  onLocation,
  errors,
}: {
  postCode: string
  location: string
  client: string
  onPick: (a: SavedAddress) => void
  onPostCode: (v: string) => void
  onLocation: (v: string) => void
  errors: Record<string, string>
}) {
  const [saved, setSaved] = useState<SavedAddress[] | null>(null)
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [removeError, setRemoveError] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/saved_addresses")
      .then((r) => (r.ok ? r.json() : { addresses: [] }))
      .then((d) => setSaved(d.addresses ?? []))
      .catch(() => setSaved([]))
  }, [])

  // matches the search; with nothing typed, this client's addresses come first
  const matches = useMemo(() => {
    const list = saved ?? []
    const q = query.trim().toLowerCase()
    if (q) {
      const words = q.split(/\s+/)
      return list.filter((a) => {
        const text = `${a.location} ${a.postCode} ${a.postCode.replace(/\s+/g, "")} ${a.client}`.toLowerCase()
        return words.every((w) => text.includes(w))
      })
    }
    const c = client.trim().toLowerCase()
    return c ? [...list].sort((a, b) => Number(b.client.toLowerCase() === c) - Number(a.client.toLowerCase() === c)) : list
  }, [saved, query, client])

  const isCurrent = (a: SavedAddress) =>
    a.location === location && a.postCode.replace(/\s+/g, "") === postCode.replace(/\s+/g, "").toUpperCase()

  function pick(a: SavedAddress) {
    onPick(a)
    setQuery("")
    setOpen(false)
  }

  async function remove(a: SavedAddress) {
    setRemoveError(null)
    const res = await fetch(`/api/saved_addresses?id=${encodeURIComponent(a.id)}`, { method: "DELETE" }).catch(() => null)
    if (res?.ok) setSaved((list) => (list ?? []).filter((x) => x.id !== a.id))
    else setRemoveError("Couldn't remove that address. Try again.")
  }

  const hasSaved = (saved?.length ?? 0) > 0

  return (
    <>
      <div className="relative flex flex-col gap-1.5 sm:col-span-2">
        <span className="text-sm font-medium text-foreground">Saved addresses</span>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            className={cn(inputCls, "pl-9")}
            value={query}
            disabled={!hasSaved}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
              setActive(0)
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault()
                setOpen(true)
                setActive((i) => Math.min(i + 1, matches.length - 1))
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                setActive((i) => Math.max(i - 1, 0))
              } else if (e.key === "Enter") {
                e.preventDefault() // pick the address, don't submit the form
                if (open && matches[active]) pick(matches[active])
              } else if (e.key === "Escape") {
                setOpen(false)
              }
            }}
            placeholder={
              saved === null
                ? "Loading saved addresses…"
                : hasSaved
                  ? `Search ${saved.length} saved ${saved.length === 1 ? "address" : "addresses"} by street, postcode or client`
                  : "No saved addresses yet. Addresses are saved when you publish a shift"
            }
            role="combobox"
            aria-expanded={open}
            aria-controls="saved-addresses"
            aria-label="Saved addresses"
            autoComplete="off"
          />
        </div>

        {open && hasSaved && (
          <ul
            id="saved-addresses"
            role="listbox"
            className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-popover py-1 shadow-lg"
          >
            {matches.map((a, i) => (
              <li
                key={a.id}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()} // keep focus so the click lands
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(a)}
                className={cn(
                  "group flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm",
                  i === active ? "bg-muted" : "",
                )}
              >
                <MapPin size={15} className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">{a.location}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {a.postCode}
                    {a.client && ` · ${a.client}`}
                    {a.useCount > 1 && ` · used ${a.useCount} times`}
                  </span>
                </span>
                {isCurrent(a) && <Check size={16} className="shrink-0 text-primary" />}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    remove(a)
                  }}
                  className="shrink-0 rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-background hover:text-destructive focus:opacity-100 group-hover:opacity-100"
                  aria-label={`Remove ${a.location} from saved addresses`}
                  title="Remove from saved addresses"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
            {matches.length === 0 && (
              <li className="px-3 py-3 text-sm text-muted-foreground">
                No saved address matches “{query}”. Type it below as a new address.
              </li>
            )}
          </ul>
        )}
        {removeError ? (
          <span className="text-xs font-medium text-destructive">{removeError}</span>
        ) : (
          <span className="text-xs text-muted-foreground">
            Pick one to fill in the postcode and address, or type a new address below.
          </span>
        )}
      </div>

      <Field label="Postcode / ZIP code" error={errors.postCode} className="sm:col-span-2">
        <input
          className={cn(inputCls, "max-w-48 uppercase")}
          value={postCode}
          onChange={(e) => onPostCode(e.target.value)}
          placeholder="78701"
          autoComplete="postal-code"
          aria-label="Postcode"
        />
      </Field>

      <Field
        label="Address"
        error={errors.location}
        hint="Workers see this on the shift. New addresses are saved for next time when you publish."
        className="sm:col-span-2"
      >
        <input
          className={inputCls}
          value={location}
          onChange={(e) => onLocation(e.target.value)}
          placeholder="e.g. 1100 Congress Ave, Austin, TX"
          autoComplete="street-address"
        />
      </Field>
    </>
  )
}

// ---- Page ----

export function PostShiftPage({
  editShift,
  clearEdit,
  setPage,
}: {
  editShift: ShiftProps | null
  clearEdit: () => void
  setPage: (p: Page) => void
}) {
  const { addShift, updateShift } = usePortal()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const [form, setForm] = useState({
    client: editShift?.client ?? "",
    postCode: editShift?.shiftPostCode ?? "",
    location: editShift?.shiftLocation ?? "",
    category: editShift?.category ?? CATEGORIES[0],
    date: editShift?.shiftDate ?? "",
    startTime: editShift?.clockIn ?? "",
    endTime: editShift?.clockOut ?? "",
    rate: editShift?.hourlyRate ?? 0,
    needed: editShift ? editShift.number_of_needed_employee : 1,
    status: editShift?.status ?? "active",
    breaktime: editShift?.breakMinutes ?? 30,
    // new shifts default to an unpaid break; older shifts (no setting saved) were paid
    breakPaid: editShift ? editShift.breakPaid !== false : false,
    notes: editShift?.notes ?? "",
  })

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors(({ [key]: _, ...rest }) => rest)
  }

  const minutes = shiftMinutes(form.startTime, form.endTime)
  const hours = round2(minutes / 60)
  const unpaidBreak = form.breakPaid ? 0 : Number(form.breaktime) || 0
  const paidMins = Math.max(0, minutes - unpaidBreak)
  const payPerWorker = round2((Number(form.rate || 0) * paidMins) / 60)
  const totalCost = round2(payPerWorker * Number(form.needed || 0))
  const timeChanged =
    !editShift || form.date !== editShift.shiftDate || form.startTime !== editShift.clockIn || form.endTime !== editShift.clockOut

  function validate() {
    const e: Record<string, string> = {}
    if (!form.client.trim()) e.client = "Enter the client"
    if (!form.postCode.trim()) e.postCode = "Enter the postcode or ZIP code"
    else if (!isPostcode(form.postCode)) e.postCode = POSTCODE_HELP
    if (!form.location.trim()) e.location = "Pick an address or type one"
    if (!form.date) e.date = "Pick a date"
    if (!form.startTime) e.startTime = "Pick a start time"
    if (!form.endTime) e.endTime = "Pick an end time"
    if (form.startTime && form.endTime && form.startTime === form.endTime) e.endTime = "End time must differ from the start"
    else if (minutes && unpaidBreak >= minutes) e.breaktime = "The unpaid break is as long as the shift"
    // workers only see shifts that haven't started, so a new or re-timed shift must start in the future
    if (form.date && form.startTime && timeChanged && (!editShift || editShift.status === "active")) {
      if (new Date(`${form.date}T${form.startTime}`).getTime() <= Date.now()) {
        e.startTime = "This start time has passed. Workers only see shifts that haven't started."
      }
    }
    if (!form.rate || Number(form.rate) <= 0) e.rate = "Enter the hourly rate"
    if (!form.needed || Number(form.needed) <= 0) e.needed = "At least 1 worker"
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault()
    setSaveError(null)
    if (!validate()) return

    const rate = round2(Number(form.rate))
    const base: Omit<ShiftProps, "id"> = {
      client: form.client.trim(),
      shiftLocation: form.location.trim(),
      shiftPostCode: form.postCode.trim().toUpperCase(),
      category: form.category,
      shiftDate: form.date,
      clockIn: form.startTime,
      clockOut: form.endTime,
      regularHours: hours,
      hourlyRate: rate,
      shiftPay: round2((rate * paidMins) / 60), // exact minutes, less any unpaid break
      number_of_needed_employee: Number(form.needed),
      status: form.status as ShiftProps["status"],
      breakMinutes: Number(form.breaktime),
      breakPaid: Number(form.breaktime) === 0 ? true : form.breakPaid,
      yearWeek: calculateYearWeek(form.date),
      yearMonth: calculateYearMonth(form.date),
      userId: editShift?.userId ?? [],
      appliedEmployee: editShift?.appliedEmployee ?? [],
      approvedEmployee: editShift?.approvedEmployee ?? [],
      notes: form.notes.trim(),
    }

    setSaving(true)
    try {
      if (editShift?.id) await updateShift({ ...base, id: editShift.id })
      else await addShift(base)
      clearEdit()
      setPage("shifts")
    } catch (err: any) {
      console.error("Error saving shift:", err)
      setSaveError(err?.message ?? "Couldn't save the shift. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const dateLabel = form.date
    ? new Date(`${form.date}T12:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
    : null

  return (
    <>
      <PortalTopbar
        title={editShift ? `Edit shift${editShift.client ? ` · ${editShift.client}` : ""}` : "Post a shift"}
        subtitle={editShift ? "Changes are shown to workers straight away" : "Workers are notified as soon as you publish"}
      />

      <form onSubmit={handleSubmit} className="mx-auto grid max-w-6xl grid-cols-1 gap-5 p-5 md:p-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Section icon={MapPin} title="Client and location">
            <Field label="Client" error={errors.client}>
              <input
                className={inputCls}
                value={form.client}
                onChange={(e) => set("client", e.target.value)}
                placeholder="e.g. University Hospital Coventry"
              />
            </Field>
            <Field label="Category">
              <select className={inputCls} value={form.category} onChange={(e) => set("category", e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <AddressPicker
              postCode={form.postCode}
              location={form.location}
              client={form.client}
              onPick={(a) => {
                setForm((f) => ({ ...f, postCode: a.postCode, location: a.location, client: f.client.trim() ? f.client : a.client }))
                setErrors(({ postCode: _p, location: _l, client: _c, ...rest }) => rest)
              }}
              onPostCode={(v) => set("postCode", v)}
              onLocation={(v) => set("location", v)}
              errors={errors}
            />
          </Section>

          <Section icon={CalendarClock} title="Date and time">
            <Field label="Date" error={errors.date} className="sm:col-span-2">
              <input type="date" className={cn(inputCls, "sm:max-w-60")} value={form.date} onChange={(e) => set("date", e.target.value)} />
            </Field>
            <Field label="Start time" error={errors.startTime}>
              <input type="time" className={inputCls} value={form.startTime} onChange={(e) => set("startTime", e.target.value)} />
            </Field>
            <Field
              label="End time"
              error={errors.endTime}
              hint={form.startTime && form.endTime && form.endTime < form.startTime ? "Finishes the next day" : undefined}
            >
              <input type="time" className={inputCls} value={form.endTime} onChange={(e) => set("endTime", e.target.value)} />
            </Field>
            <Field
              label="Break"
              error={errors.breaktime}
              hint={
                Number(form.breaktime) === 0
                  ? undefined
                  : form.breakPaid
                    ? "Paid: workers are paid for the whole shift."
                    : "Unpaid: taken off the pay and the hours worked."
              }
            >
              <div className="flex gap-2">
                <select
                  className={cn(inputCls, "min-w-0 flex-1")}
                  value={form.breaktime}
                  onChange={(e) => set("breaktime", Number(e.target.value))}
                  aria-label="Break length"
                >
                  {[0, 15, 20, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>
                      {m === 0 ? "No break" : m === 60 ? "1 hour" : `${m} minutes`}
                    </option>
                  ))}
                </select>
                {Number(form.breaktime) > 0 && (
                  <div className="flex shrink-0 rounded-xl border border-input bg-background p-1" role="radiogroup" aria-label="Is the break paid?">
                    {([false, true] as const).map((paid) => (
                      <button
                        key={String(paid)}
                        type="button"
                        role="radio"
                        aria-checked={form.breakPaid === paid}
                        onClick={() => set("breakPaid", paid)}
                        className={cn(
                          "rounded-lg px-3 text-sm font-semibold transition-colors",
                          form.breakPaid === paid ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {paid ? "Paid" : "Unpaid"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </Field>
            <Field label="Paid time" hint={minutes && unpaidBreak ? `${formatDuration(minutes)} shift less ${unpaidBreak} min unpaid break` : undefined}>
              <div className={cn(inputCls, "bg-muted/50 text-muted-foreground")}>{minutes ? formatDuration(paidMins) : "Set the times"}</div>
            </Field>
          </Section>

          <Section icon={PoundSterling} title="Pay and staffing">
            <Field label="Hourly rate (£)" error={errors.rate}>
              <input
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                className={inputCls}
                value={form.rate || ""}
                onChange={(e) => set("rate", Number(e.target.value))}
                placeholder="13.50"
              />
            </Field>
            <Field label="Workers needed" error={errors.needed}>
              <input
                type="number"
                min="1"
                className={inputCls}
                value={form.needed || ""}
                onChange={(e) => set("needed", Number(e.target.value))}
                placeholder="1"
              />
            </Field>
          </Section>

          <Section icon={StickyNote} title="Notes for workers">
            <Field label="Notes" hint="Dress code, who to report to, parking. Up to 500 characters." className="sm:col-span-2">
              <textarea
                value={form.notes}
                maxLength={500}
                onChange={(e) => set("notes", e.target.value)}
                placeholder="e.g. Report to the ward manager on arrival. Black trousers, no jewellery."
                className={cn(inputCls, "min-h-24")}
              />
            </Field>

            {editShift && (
              <Field label="Status" className="sm:col-span-2">
                {/* status only moves forward: an active shift can be closed or cancelled; a closed one is final */}
                <select
                  className={inputCls}
                  value={form.status}
                  onChange={(e) => set("status", e.target.value as ShiftProps["status"])}
                  disabled={editShift.status !== "active"}
                >
                  {(editShift.status === "active" ? STATUS_VALUES : [editShift.status]).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
                {editShift.status !== "active" && (
                  <span className="text-xs text-muted-foreground">This shift is closed, so its status can&apos;t change.</span>
                )}
              </Field>
            )}
          </Section>
        </div>

        {/* Summary: what workers will see, and what it costs */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
            <h2 className="font-display text-[15px] font-bold text-foreground">Summary</h2>
            <dl className="flex flex-col gap-3 text-sm">
              <div className="flex gap-3">
                <MapPin size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <dt className="sr-only">Where</dt>
                  <dd className="font-semibold text-foreground">{form.client || "Client"}</dd>
                  <dd className="break-words text-muted-foreground">
                    {(form.postCode && form.location.toUpperCase().includes(form.postCode.trim().toUpperCase())
                      ? form.location
                      : [form.location, form.postCode.toUpperCase()].filter(Boolean).join(", ")) || "Address"}
                  </dd>
                </div>
              </div>
              <div className="flex gap-3">
                <CalendarClock size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
                <div>
                  <dt className="sr-only">When</dt>
                  <dd className="font-semibold text-foreground">{dateLabel ?? "Date"}</dd>
                  <dd className="text-muted-foreground">
                    {form.startTime && form.endTime ? `${form.startTime}–${form.endTime} · ${formatDuration(minutes)}` : "Times"}
                  </dd>
                  {Number(form.breaktime) > 0 && (
                    <dd className="text-muted-foreground">
                      {form.breaktime} min break, {form.breakPaid ? "paid" : "unpaid"}
                    </dd>
                  )}
                </div>
              </div>
              <div className="flex gap-3">
                <Users size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
                <div>
                  <dt className="sr-only">Workers</dt>
                  <dd className="text-foreground">
                    {Number(form.needed) || 0} {Number(form.needed) === 1 ? "worker" : "workers"} at {money(Number(form.rate) || 0)}/h
                  </dd>
                </div>
              </div>
            </dl>
            <div className="flex flex-col gap-1.5 border-t border-border pt-4 text-sm tabular-nums">
              <div className="flex justify-between text-muted-foreground">
                <span>Pay per worker</span>
                <span className="text-foreground">{money(payPerWorker)}</span>
              </div>
              <div className="flex justify-between font-semibold text-foreground">
                <span>Total for the shift</span>
                <span>{money(totalCost)}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Based on {minutes ? formatDuration(paidMins) : "the"} paid time. Timesheets pay the hours actually worked{unpaidBreak ? ", less the unpaid break" : ""}.</p>
            </div>

            {saveError && <p className="text-sm font-medium text-destructive">{saveError}</p>}
            {Object.keys(errors).length > 0 && (
              <p className="text-sm font-medium text-destructive">Check the highlighted fields.</p>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Saving…
                  </>
                ) : editShift ? (
                  <>
                    <Check size={16} /> Save changes
                  </>
                ) : (
                  <>
                    <Plus size={16} /> Publish shift
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearEdit()
                  setPage("shifts")
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <X size={16} /> Cancel
              </button>
            </div>
          </div>
        </aside>
      </form>
    </>
  )
}
