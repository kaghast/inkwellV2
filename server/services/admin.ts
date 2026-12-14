// Platform administration (Phase 3a): the SaaS operator manages members
// (users), plans and subscriptions and sees payments and the audit log.
// An operator is an account with users.is_admin set in the database, or one
// listed in INKWELL_ADMIN_EMAILS (comma separated). No API route changes
// is_admin, so a signed-in user can never promote anyone.
import crypto from "crypto";
import { and, asc, desc, eq, gt, gte, ilike, isNull, lte, or, sql } from "drizzle-orm";
import { db, users, workspaces, workspaceMembers, notes, files, aiRuns, payments, plans, auditLogs, subscriptions } from "../../src/db/index";
import { AccessError, ensurePersonalWorkspace } from "./workspaces";
import { audit, effectivePlan, listPlans, workspaceUsage } from "./billing";

export function adminEmails(env: NodeJS.ProcessEnv = process.env): Set<string> {
  return new Set(
    (env.INKWELL_ADMIN_EMAILS || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@"))
  );
}

export function isPlatformAdminEmail(email: string | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(email) && adminEmails(env).has(String(email).toLowerCase());
}

export function isPlatformAdmin(user: { email?: string | null; isAdmin?: boolean | null } | null | undefined): boolean {
  return Boolean(user) && (user!.isAdmin === true || isPlatformAdminEmail(user!.email));
}

/** SHA-256 of the owner's e-mail: this repository is public, so the address itself is not written here. */
const OWNER_EMAIL_SHA256 = "67b800b41a463266755bf2b887595a4bad5983654846d8baf9c3d22fb9200d92";

/**
 * Marks the project owner's account as platform admin. Run through runOnce():
 * only an account that already exists is promoted, so registering the address
 * later on some other installation grants nothing.
 */
export async function grantOwnerAdmin() {
  const rows = await db.select({ userId: users.userId, email: users.email }).from(users);
  const owner = rows.find((u: any) => crypto.createHash("sha256").update(u.email.trim().toLowerCase()).digest("hex") === OWNER_EMAIL_SHA256);
  if (!owner) {
    console.log("[Admin] owner account not found in this database; set users.is_admin by hand if needed");
    return;
  }
  await db.update(users).set({ isAdmin: true }).where(eq(users.userId, owner.userId));
  await audit(null, "admin.granted", "user", owner.userId, { by: "migration" });
  console.log("[Admin] owner account is now a platform admin");
}

/** Subscription rows that still count: open-ended or not ended yet. */
const activeSubscription = (now: Date) => or(isNull(subscriptions.currentPeriodEnd), gt(subscriptions.currentPeriodEnd, now));

/** SQL for a member's effective plan; needs `plans` joined on an active subscription (see withMemberPlan). */
const memberPlanKey = (defaultKey: string) => sql<string>`coalesce(${plans.planKey}, ${defaultKey})`;

/** Joins each user to the plan of their personal workspace's active subscription (none = default plan). */
function withMemberPlan(query: any, now: Date) {
  return query
    .leftJoin(workspaces, and(eq(workspaces.ownerId, users.userId), eq(workspaces.kind, "personal")))
    .leftJoin(subscriptions, and(eq(subscriptions.workspaceId, workspaces.workspaceId), activeSubscription(now)))
    .leftJoin(plans, eq(plans.planKey, subscriptions.planKey));
}

async function defaultPlanKey(): Promise<string> {
  const all = await listPlans(true);
  return (all.find((p) => p.isDefault) || all[0])?.planKey || "free";
}

/** Subscriptions about to end are shown this many days ahead. */
const EXPIRING_DAYS = 14;

function monthStart(d = new Date()): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

export async function adminStats() {
  const [u] = await db.select({ n: sql<number>`count(*)` }).from(users);
  const [d] = await db.select({ n: sql<number>`count(*)` }).from(users).where(eq(users.disabled, true));
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
  const [fresh] = await db.select({ n: sql<number>`count(*)` }).from(users).where(gte(users.createdAt, since30));
  const [active] = await db.select({ n: sql<number>`count(*)` }).from(users).where(gte(users.lastLoginAt, since30));
  const [teams] = await db.select({ n: sql<number>`count(*)` }).from(workspaces).where(eq(workspaces.kind, "team"));
  const [paid] = await db
    .select({ n: sql<number>`count(*)` })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.planKey, subscriptions.planKey))
    .where(and(activeSubscription(now), eq(plans.isDefault, false)));
  // Members per effective plan (personal workspaces)
  const defKey = await defaultPlanKey();
  const perUser = await withMemberPlan(db.select({ key: memberPlanKey(defKey) }).from(users).$dynamic(), now);
  const counts = new Map<string, number>();
  for (const r of perUser as any[]) counts.set(r.key, (counts.get(r.key) || 0) + 1);
  const expiring = await db
    .select({ sub: subscriptions, wsName: workspaces.name, kind: workspaces.kind, email: users.email, name: users.name, planName: plans.name })
    .from(subscriptions)
    .innerJoin(workspaces, eq(workspaces.workspaceId, subscriptions.workspaceId))
    .innerJoin(plans, eq(plans.planKey, subscriptions.planKey))
    .leftJoin(users, eq(users.userId, workspaces.ownerId))
    .where(and(gt(subscriptions.currentPeriodEnd, now), lte(subscriptions.currentPeriodEnd, new Date(now.getTime() + EXPIRING_DAYS * 24 * 3600 * 1000))))
    .orderBy(asc(subscriptions.currentPeriodEnd))
    .limit(50);
  const revenue = await db
    .select({ currency: payments.currency, total: sql<string>`coalesce(sum(cast(${payments.amount} as numeric)), 0)::text`, n: sql<number>`count(*)` })
    .from(payments)
    .where(and(eq(payments.status, "paid"), gte(payments.paidAt, since30)))
    .groupBy(payments.currency);
  const [ai] = await db.select({ n: sql<number>`count(*)` }).from(aiRuns).where(and(eq(aiRuns.keySource, "server"), gte(aiRuns.createdAt, monthStart())));
  return {
    users: Number(u?.n || 0),
    new_users_30d: Number(fresh?.n || 0),
    members_by_plan: (await listPlans(true)).map((p) => ({ plan_key: p.planKey, name: p.name, members: counts.get(p.planKey) || 0 })),
    expiring_days: EXPIRING_DAYS,
    expiring: expiring.map((r: any) => ({
      workspace_id: r.sub.workspaceId,
      team: r.kind === "team" ? r.wsName : null,
      email: r.email,
      name: r.name,
      plan_name: r.planName,
      current_period_end: r.sub.currentPeriodEnd.toISOString(),
    })),
    disabled_users: Number(d?.n || 0),
    active_users_30d: Number(active?.n || 0),
    team_workspaces: Number(teams?.n || 0),
    active_subscriptions: Number(paid?.n || 0),
    revenue_30d: revenue.map((r: any) => ({ currency: r.currency, total: r.total, payments: Number(r.n) })),
    server_ai_calls_month: Number(ai?.n || 0),
  };
}

/** Users with their personal workspace plan and usage, newest first; `planKey` filters by effective plan. */
export async function adminUsers(q = "", limit = 100, offset = 0, planKey?: string) {
  const now = new Date();
  const where = and(
    q.trim() ? or(ilike(users.email, `%${q.trim()}%`), ilike(users.name, `%${q.trim()}%`)) : undefined,
    planKey ? sql`${memberPlanKey(await defaultPlanKey())} = ${planKey}` : undefined
  );
  const rows = await withMemberPlan(
    db
    .select({ userId: users.userId, email: users.email, name: users.name, createdAt: users.createdAt, lastLoginAt: users.lastLoginAt, disabled: users.disabled, isAdmin: users.isAdmin, authProvider: users.authProvider })
    .from(users)
    .$dynamic(),
    now
  )
    .where(where as any)
    .orderBy(desc(users.createdAt), users.userId)
    .limit(Math.min(Math.max(limit, 1), 200))
    .offset(Math.max(offset, 0));
  const [total] = await withMemberPlan(db.select({ n: sql<number>`count(*)` }).from(users).$dynamic(), now).where(where as any);
  const out = [];
  for (const r of rows as any[]) {
    const ws = await ensurePersonalWorkspace(r.userId);
    const { plan, subscription } = await effectivePlan(ws.workspaceId);
    const usage = await workspaceUsage(ws.workspaceId);
    const [teams] = await db
      .select({ n: sql<number>`count(*)` })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.workspaceId, workspaceMembers.workspaceId))
      .where(and(eq(workspaceMembers.userId, r.userId), eq(workspaces.kind, "team")));
    out.push({
      user_id: r.userId,
      email: r.email,
      name: r.name,
      auth_provider: r.authProvider,
      created_at: r.createdAt.toISOString(),
      last_login_at: r.lastLoginAt ? r.lastLoginAt.toISOString() : null,
      disabled: Boolean(r.disabled),
      is_admin: isPlatformAdmin(r),
      workspace_id: ws.workspaceId,
      plan_key: plan.planKey,
      plan_name: plan.name,
      subscription,
      usage,
      team_count: Number(teams?.n || 0),
    });
  }
  return { total: Number(total?.n || 0), users: out };
}

/** Team workspaces with owner, members, plan and usage. */
export async function adminWorkspaces(limit = 200) {
  const rows = await db
    .select({ ws: workspaces, ownerEmail: users.email })
    .from(workspaces)
    .leftJoin(users, eq(users.userId, workspaces.ownerId))
    .where(eq(workspaces.kind, "team"))
    .orderBy(desc(workspaces.createdAt))
    .limit(Math.min(Math.max(limit, 1), 500));
  const out = [];
  for (const r of rows as any[]) {
    const { plan, subscription } = await effectivePlan(r.ws.workspaceId);
    out.push({
      workspace_id: r.ws.workspaceId,
      name: r.ws.name,
      owner_email: r.ownerEmail,
      created_at: r.ws.createdAt.toISOString(),
      plan_key: plan.planKey,
      plan_name: plan.name,
      subscription,
      usage: await workspaceUsage(r.ws.workspaceId),
    });
  }
  return out;
}

export async function adminSetUserDisabled(adminId: string, userId: string, disabled: boolean) {
  if (adminId === userId) throw new AccessError(400, "Kendi hesabını devre dışı bırakamazsın");
  const u = (await db.select({ email: users.email, isAdmin: users.isAdmin }).from(users).where(eq(users.userId, userId)).limit(1))[0];
  if (!u) throw new AccessError(404, "Üye bulunamadı");
  if (disabled && isPlatformAdmin(u)) throw new AccessError(400, "Bir platform yöneticisi devre dışı bırakılamaz");
  await db.update(users).set({ disabled }).where(eq(users.userId, userId));
  await audit(adminId, disabled ? "admin.user_disabled" : "admin.user_enabled", "user", userId, { email: u.email });
  return { ok: true, disabled };
}

/** One user's objects/files counts and recent payments (no note contents). */
export async function adminUserDetail(userId: string) {
  const u = (await db.select().from(users).where(eq(users.userId, userId)).limit(1))[0];
  if (!u) throw new AccessError(404, "Üye bulunamadı");
  const [n] = await db.select({ n: sql<number>`count(*)` }).from(notes).where(eq(notes.userId, userId));
  const [f] = await db.select({ n: sql<number>`count(*)` }).from(files).where(and(eq(files.userId, userId), eq(files.isDeleted, false)));
  const pays = await db.select().from(payments).where(eq(payments.userId, userId)).orderBy(desc(payments.createdAt)).limit(20);
  return {
    user_id: u.userId,
    email: u.email,
    name: u.name,
    objects: Number(n?.n || 0),
    files: Number(f?.n || 0),
    payments: pays.map((p: any) => ({ payment_id: p.paymentId, plan_key: p.planKey, period: p.period, amount: p.amount, currency: p.currency, status: p.status, created_at: p.createdAt.toISOString() })),
  };
}

export async function adminAudit(limit = 200, action?: string) {
  const rows = await db
    .select({ a: auditLogs, email: users.email })
    .from(auditLogs)
    .leftJoin(users, eq(users.userId, auditLogs.actorId))
    .where(action ? ilike(auditLogs.action, `${action}%`) : (undefined as any))
    .orderBy(desc(auditLogs.createdAt))
    .limit(Math.min(Math.max(limit, 1), 500));
  return rows.map((r: any) => ({
    audit_id: r.a.auditId,
    actor_id: r.a.actorId,
    actor_email: r.email || null,
    action: r.a.action,
    target_type: r.a.targetType,
    target_id: r.a.targetId,
    details: r.a.details,
    created_at: r.a.createdAt.toISOString(),
  }));
}
