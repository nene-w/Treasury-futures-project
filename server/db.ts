import { eq, desc, and } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  InsertUser,
  users,
  tqConfigs,
  indicators,
  signalRecords,
  emailConfigs,
  klineCache,
  type TqConfig,
  type InsertTqConfig,
  type Indicator,
  type InsertIndicator,
  type SignalRecord,
  type InsertSignalRecord,
  type EmailConfig,
  type InsertEmailConfig,
  type InsertKlineCache,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ── Users ──────────────────────────────────────────────────────────────────

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    const v = user[field];
    if (v !== undefined) { values[field] = v ?? null; updateSet[field] = v ?? null; }
  }
  if (user.lastSignedIn !== undefined) { values.lastSignedIn = user.lastSignedIn; updateSet.lastSignedIn = user.lastSignedIn; }
  if (user.role !== undefined) { values.role = user.role; updateSet.role = user.role; }
  else if (user.openId === ENV.ownerOpenId) { values.role = "admin"; updateSet.role = "admin"; }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();

  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

// ── TQ Config ──────────────────────────────────────────────────────────────

export async function getTqConfig(userId: number): Promise<TqConfig | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(tqConfigs).where(eq(tqConfigs.userId, userId)).limit(1);
  return result[0];
}

export async function upsertTqConfig(userId: number, data: Partial<InsertTqConfig>): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const existing = await getTqConfig(userId);
  if (existing) {
    await db.update(tqConfigs).set({ ...data, updatedAt: new Date() }).where(eq(tqConfigs.userId, userId));
  } else {
    await db.insert(tqConfigs).values({ userId, ...data });
  }
}

// ── Indicators ─────────────────────────────────────────────────────────────

export async function getIndicators(userId: number): Promise<Indicator[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(indicators).where(eq(indicators.userId, userId)).orderBy(desc(indicators.createdAt));
}

export async function getIndicatorById(id: number): Promise<Indicator | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(indicators).where(eq(indicators.id, id)).limit(1);
  return result[0];
}

export async function createIndicator(data: InsertIndicator): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(indicators).values(data);
  return (result[0] as any).insertId;
}

export async function updateIndicator(id: number, data: Partial<InsertIndicator>): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(indicators).set({ ...data, updatedAt: new Date() }).where(eq(indicators.id, id));
}

export async function deleteIndicator(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(indicators).where(eq(indicators.id, id));
}

// ── Signal Records ─────────────────────────────────────────────────────────

export async function getSignalRecords(userId: number, limit = 100): Promise<SignalRecord[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(signalRecords)
    .where(eq(signalRecords.userId, userId))
    .orderBy(desc(signalRecords.triggeredAt))
    .limit(limit);
}

export async function createSignalRecord(data: InsertSignalRecord): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(signalRecords).values(data);
  return (result[0] as any).insertId;
}

export async function markSignalEmailSent(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(signalRecords).set({ emailSent: true, emailSentAt: new Date() }).where(eq(signalRecords.id, id));
}

// ── Email Config ───────────────────────────────────────────────────────────

export async function getEmailConfig(userId: number): Promise<EmailConfig | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(emailConfigs).where(eq(emailConfigs.userId, userId)).limit(1);
  return result[0];
}

export async function upsertEmailConfig(userId: number, data: Partial<InsertEmailConfig>): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const existing = await getEmailConfig(userId);
  if (existing) {
    await db.update(emailConfigs).set({ ...data, updatedAt: new Date() }).where(eq(emailConfigs.userId, userId));
  } else {
    await db.insert(emailConfigs).values({ userId, ...data });
  }
}

// ── Kline Cache ────────────────────────────────────────────────────────────

export async function getKlineCache(contract: string, period: number, limit = 500) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(klineCache)
    .where(and(eq(klineCache.contract, contract), eq(klineCache.period, period)))
    .orderBy(desc(klineCache.datetime))
    .limit(limit);
}

export async function batchInsertKlines(data: InsertKlineCache[]): Promise<void> {
  const db = await getDb();
  if (!db || data.length === 0) return;
  // Insert in chunks of 500
  for (let i = 0; i < data.length; i += 500) {
    await db.insert(klineCache).values(data.slice(i, i + 500)).onDuplicateKeyUpdate({ set: { close: data[0].close } });
  }
}
