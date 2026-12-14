import React, { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatApiError } from "@/lib/api";
import { saasApi, type Plan, type Subscription } from "@/lib/saasApi";
import { addMonths, endOfLocalDay, fmtDate, toDateInput } from "./membership";

export interface PlanTarget {
  workspace_id: string;
  /** Member e-mail or team name, shown in the title. */
  label: string;
  plan_key: string;
  subscription: Subscription | null;
}

type Duration = "keep" | "month" | "year" | "date" | "open";

/** Change the plan of a member or team: which plan, and until when. */
export default function PlanDialog({ target, plans, onClose, onSaved }: { target: PlanTarget; plans: Plan[]; onClose: () => void; onSaved: () => void }) {
  const sub = target.subscription?.active ? target.subscription : null;
  const [planKey, setPlanKey] = useState(target.plan_key);
  const [duration, setDuration] = useState<Duration>(sub ? "keep" : "month");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const toDefault = Boolean(plans.find((p) => p.plan_key === planKey)?.is_default);
  // One more month or year on the same plan is added after the time that is left
  const currentEnd = sub?.current_period_end ? new Date(sub.current_period_end) : null;
  const base = sub && sub.plan_key === planKey && currentEnd ? currentEnd : new Date();
  const end: Date | null =
    duration === "keep" ? currentEnd
    : duration === "month" ? addMonths(base, 1)
    : duration === "year" ? addMonths(base, 12)
    : duration === "date" && date ? endOfLocalDay(date)
    : null;
  const missingDate = !toDefault && duration === "date" && !date;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (toDefault) await saasApi.adminClearSubscription(target.workspace_id);
      else await saasApi.adminSetSubscription(target.workspace_id, { plan_key: planKey, period_end: end ? end.toISOString() : null, note: note.trim() || undefined });
      toast.success("Paket güncellendi");
      onSaved();
    } catch (err) {
      toast.error(formatApiError(err));
      setBusy(false);
    }
  }

  const options: Array<[Duration, string]> = [
    ...(sub ? ([["keep", currentEnd ? `Bitişi koru (${fmtDate(currentEnd)})` : "Süresiz kalsın"]] as Array<[Duration, string]>) : []),
    ["month", "1 ay"],
    ["year", "1 yıl"],
    ["date", "Tarih seç"],
    ...(sub && !currentEnd ? [] : ([["open", "Süresiz"]] as Array<[Duration, string]>)),
  ];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" data-testid="admin-plan-dialog">
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Paketi değiştir</DialogTitle>
            <DialogDescription className="break-all">{target.label}</DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="pd-plan">Paket</Label>
            <select id="pd-plan" className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm" value={planKey} onChange={(e) => setPlanKey(e.target.value)} data-testid="admin-plan-select">
              {plans.map((p) => (
                <option key={p.plan_key} value={p.plan_key}>
                  {p.name}
                  {p.is_active ? "" : " (satışta değil)"}
                </option>
              ))}
            </select>
          </div>

          {!toDefault && (
            <>
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Süre</legend>
                <div className="flex flex-wrap gap-1.5">
                  {options.map(([k, label]) => (
                    <label
                      key={k}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-xs focus-within:ring-2 focus-within:ring-ring ${duration === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                    >
                      <input type="radio" name="pd-duration" className="sr-only" checked={duration === k} onChange={() => setDuration(k)} data-testid={`admin-duration-${k}`} />
                      {label}
                    </label>
                  ))}
                </div>
                {duration === "date" && (
                  <Input type="date" min={toDateInput(new Date())} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Bitiş tarihi" className="h-9 w-auto" />
                )}
              </fieldset>
              <div className="space-y-1.5">
                <Label htmlFor="pd-note">Not (isteğe bağlı)</Label>
                <Input id="pd-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </>
          )}

          <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground" data-testid="admin-plan-summary">
            {toDefault
              ? sub
                ? "Mevcut abonelik hemen sona erer ve varsayılan pakete dönülür. Hiçbir veri silinmez."
                : "Zaten varsayılan pakette."
              : missingDate
                ? "Bitiş tarihini seç."
                : end
                  ? `Paket ${fmtDate(end)} tarihine kadar geçerli olur.`
                  : "Paket sen değiştirene kadar süresiz geçerli olur."}
          </p>

          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={busy || missingDate || (toDefault && !sub)} data-testid="admin-plan-save">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Kaydet"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
