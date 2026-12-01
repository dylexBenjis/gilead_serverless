"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { CalendarClock, Check, CheckCircle2, Loader2, MapPin, PoundSterling, Plus, Search, StickyNote, Users, X } from "lucide-react"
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

// ---- Postcode → address picker ----

type AddressOption = { label: string; line: string; town: string }
type Lookup =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "done"; postcode: string; area: string; addresses: AddressOption[]; addressList: "ok" | "off" | "failed" }

function AddressPicker({
  postCode,
  location,
  onPostCode,
  onLocation,
  errors,
}: {
  postCode: string
  location: string
  onPostCode: (v: string) => void
  onLocation: (v: string) => void
  errors: Record<string, string>
}) {
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" })
  const [filter, setFilter] = useState("")
  const lastLooked = useRef(postCode.trim().toUpperCase()) // don't re-look-up the saved postcode when editing

  async function find(pc = postCode) {
    const value = pc.trim()
    if (!UK_POSTCODE.test(value)) {
      setLookup({ state: "error", message: "Enter a full UK postcode, like L4 6UD." })
      return
    }
    lastLooked.current = value.toUpperCase()
    setLookup({ state: "loading" })
    setFilter("")
    try {
      const res = await fetch(`/api/address_lookup?postcode=${encodeURIComponent(value)}`, { signal: AbortSignal.timeout(15_000) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setLookup({ state: "error", message: data.error ?? "Couldn't look up that postcode. Type the address instead." })
        return
      }
      onPostCode(data.postcode) // tidy spacing and capitals, e.g. "l46ud" → "L4 6UD"
      lastLooked.current = String(data.postcode).toUpperCase()
      setLookup({ state: "done", ...data })
    } catch {
      setLookup({ state: "error", message: "Couldn't look up that postcode. Type the address instead." })
    }
  }

  // look up automatically once a complete postcode has been typed
  useEffect(() => {
    const value = postCode.trim()
    if (!UK_POSTCODE.test(value) || value.toUpperCase() === lastLooked.current) return
    const t = setTimeout(() => find(value), 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postCode])

  const done = lookup.state === "done" ? lookup : null
  const shown = useMemo(() => {
    if (!done) return []
    const q = filter.trim().toLowerCase()
    return q ? done.addresses.filter((a) => a.label.toLowerCase().includes(q)) : done.addresses
  }, [done, filter])

  return (
    <>
      <Field
        label="Postcode"
        error={errors.postCode ?? (lookup.state === "error" ? lookup.message : undefined)}
        hint="Type the postcode first, then pick the address."
        className="sm:col-span-2"
      >
        <div className="flex gap-2">
          <input
            className={cn(inputCls, "max-w-48 uppercase")}
            value={postCode}
            onChange={(e) => {
              onPostCode(e.target.value)
              if (lookup.state !== "idle" && lookup.state !== "loading") setLookup({ state: "idle" })
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault() // find the address, don't submit the form
                find()
              }
            }}
            placeholder="L4 6UD"
            autoComplete="postal-code"
            aria-label="Postcode"
          />
          <button
            type="button"
            onClick={() => find()}
            disabled={lookup.state === "loading"}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60"
          >
            {lookup.state === "loading" ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
            Find address
          </button>
        </div>
      </Field>

      {done && (
        <div className="flex flex-col gap-3 sm:col-span-2">
          <p className="flex items-center gap-2 text-sm text-foreground">
            <CheckCircle2 size={16} className="text-[var(--success)]" />
            <span className="font-semibold">{done.postcode}</span>
            {done.area && <span className="text-muted-foreground">· {done.area}</span>}
          </p>

          {done.addresses.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-border">
              <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/50 px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {done.addresses.length} {done.addresses.length === 1 ? "address" : "addresses"}: pick one
                </span>
                {done.addresses.length > 8 && (
                  <input
                    type="search"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Filter, e.g. house number"
                    className="w-48 rounded-lg border border-input bg-background px-2.5 py-1 text-xs outline-none focus:border-ring"
                    aria-label="Filter addresses"
                  />
                )}
              </div>
              <ul className="max-h-64 overflow-y-auto" role="listbox" aria-label="Addresses at this postcode">
                {shown.map((a) => {
                  const selected = location === a.label
                  return (
                    <li key={a.label}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => onLocation(a.label)}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 border-b border-border px-3 py-2.5 text-left text-sm last:border-b-0 transition-colors",
                          selected ? "bg-primary/10 font-semibold text-foreground" : "text-foreground hover:bg-muted",
                        )}
                      >
                        <span className="min-w-0">
                          {a.line}
                          {a.town && <span className="text-muted-foreground">, {a.town}</span>}
                        </span>
                        {selected && <Check size={16} className="shrink-0 text-primary" />}
                      </button>
                    </li>
                  )
                })}
                {shown.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">No address matches “{filter}”.</li>}
              </ul>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
              <span className="min-w-0 flex-1">
                {done.addressList === "off"
                  ? "The address list isn't switched on yet, so type the address below."
                  : done.addressList === "failed"
                    ? "The address list couldn't load just now. Type the address below."
                    : "No addresses listed for this postcode. Type the address below."}
              </span>
              {done.area && !location && (
                <button
                  type="button"
                  onClick={() => onLocation(done.area)}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Use “{done.area}”
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <Field
        label="Address"
        error={errors.location}
        hint="Workers see this on the shift. Fills in when you pick an address; you can still edit it."
        className="sm:col-span-2"
      >
        <input
          className={inputCls}
          value={location}
          onChange={(e) => onLocation(e.target.value)}
          placeholder="e.g. Ward 4, University Hospital, Clifford Bridge Road, Coventry"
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
    notes: editShift?.notes ?? "",
  })

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors(({ [key]: _, ...rest }) => rest)
  }

  const minutes = shiftMinutes(form.startTime, form.endTime)
  const hours = round2(minutes / 60)
  const payPerWorker = round2(Number(form.rate || 0) * hours)
  const totalCost = round2(payPerWorker * Number(form.needed || 0))
  const timeChanged =
    !editShift || form.date !== editShift.shiftDate || form.startTime !== editShift.clockIn || form.endTime !== editShift.clockOut

  function validate() {
    const e: Record<string, string> = {}
    if (!form.client.trim()) e.client = "Enter the client"
    if (!form.postCode.trim()) e.postCode = "Enter the postcode"
    else if (!UK_POSTCODE.test(form.postCode.trim())) e.postCode = "Enter a full UK postcode, like L4 6UD"
    if (!form.location.trim()) e.location = "Pick an address or type one"
    if (!form.date) e.date = "Pick a date"
    if (!form.startTime) e.startTime = "Pick a start time"
    if (!form.endTime) e.endTime = "Pick an end time"
    if (form.startTime && form.endTime && form.startTime === form.endTime) e.endTime = "End time must differ from the start"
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
      shiftPay: round2(rate * hours),
      number_of_needed_employee: Number(form.needed),
      status: form.status as ShiftProps["status"],
      breakMinutes: Number(form.breaktime),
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
            <Field label="Break">
              <select className={inputCls} value={form.breaktime} onChange={(e) => set("breaktime", Number(e.target.value))}>
                {[0, 20, 30, 45, 60].map((m) => (
                  <option key={m} value={m}>
                    {m === 0 ? "No break" : m === 60 ? "1 hour" : `${m} minutes`}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Shift length">
              <div className={cn(inputCls, "bg-muted/50 text-muted-foreground")}>{minutes ? formatDuration(minutes) : "Set the times"}</div>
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
                    {[form.location, form.postCode.toUpperCase()].filter(Boolean).join(", ") || "Address"}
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
              <p className="mt-1 text-xs text-muted-foreground">Based on the scheduled hours. Timesheets pay the hours actually worked.</p>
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
