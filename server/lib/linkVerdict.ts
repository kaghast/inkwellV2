// What the answer of a site says about a link (see services/linkHealth.ts). No I/O here.
export const HOUR = 3600_000;

export type LinkVerdict = "ok" | "dead" | "failing";
export interface LinkResult {
  verdict: LinkVerdict;
  reason: string;
}

const FAILS_UNTIL_DEAD = 3;

/** Meaning of a final answer (status) or of a connection error (code). */
export function classifyLink(r: { status?: number; code?: string }): LinkResult {
  if (r.status) {
    if (r.status === 404) return { verdict: "dead", reason: "Sayfa bulunamadı (404)" };
    if (r.status === 410) return { verdict: "dead", reason: "Sayfa kaldırılmış (410)" };
    if (r.status >= 500 && r.status < 600) return { verdict: "failing", reason: `Site hata veriyor (${r.status})` };
    return { verdict: "ok", reason: "" };
  }
  const code = r.code || "";
  if (code === "ENOTFOUND") return { verdict: "dead", reason: "Site adresi artık yok" };
  // The site answers, only its certificate is bad; addresses we may not visit are not judged
  if (/CERT|SELF_SIGNED|UNABLE_TO_|ERR_TLS|EPROTO|NOT_ALLOWED/.test(code)) return { verdict: "ok", reason: "" };
  return { verdict: "failing", reason: "Siteye ulaşılamıyor" };
}

/** State to store after a visit. */
export function nextState(prevFails: number, r: LinkResult): { state: "ok" | "dead"; fails: number; waitMs: number } {
  if (r.verdict === "ok") return { state: "ok", fails: 0, waitMs: 7 * 24 * HOUR };
  const fails = r.verdict === "dead" ? FAILS_UNTIL_DEAD : Math.min(prevFails + 1, FAILS_UNTIL_DEAD);
  const dead = fails >= FAILS_UNTIL_DEAD;
  return { state: dead ? "dead" : "ok", fails, waitMs: dead ? 24 * HOUR : 6 * HOUR };
}
