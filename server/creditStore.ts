import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// ============================================================================
// STUDYVERSE – SERVER-AUTHORITATIVE CREDIT, GUEST & ADMIN STORE
// Persists atomically to disk with a serialized async mutex so concurrent clicks
// or retries can never duplicate credit grants, cause negative balances, or
// bypass the single-guest-account lock.
// ============================================================================

export type CreditTransactionType =
  | 'signup_default'
  | 'grant_500'
  | 'grant_custom'
  | 'deduct_custom'
  | 'ai_reserve'
  | 'ai_finalize'
  | 'ai_refund'
  | 'guest_reset';

export type CreditTransactionStatus = 'completed' | 'reserved' | 'refunded';

export interface CreditUserRecord {
  uid: string;
  displayName: string;
  email: string;
  role: 'student' | 'teacher' | 'parent';
  gradeLevel: number;
  isGuest: boolean;
  createdAt: number;
  lastActiveAt: number;
}

export interface UserCreditRecord {
  userId: string;
  balance: number;
  totalDistributed: number;
  totalConsumed: number;
  updatedAt: number;
}

export interface CreditTransactionRecord {
  id: string;
  idempotencyKey: string;
  userId: string;
  type: CreditTransactionType;
  amount: number; // positive for grants/refunds, negative for deductions/reserves, 0 for finalize
  balanceAfter: number;
  featureKey: string;
  status: CreditTransactionStatus;
  actorUid: string;
  note: string;
  createdAt: number;
}

export interface GuestAccountRecord {
  active: boolean;
  guestId: string;
  sessionTokenHash: string;
  displayName: string;
  balance: number;
  startingCredits: number;
  totalConsumed: number;
  lastResetAt: number;
  nextResetEligibleAt: number;
  createdAt: number;
  lastActiveAt: number;
  updatedAt: number;
}

export interface GuestUsageRecord {
  id: string;
  guestId: string;
  featureKey: string;
  creditsUsed: number;
  windowStartAt: number;
  createdAt: number;
}

export interface AdminSettingsRecord {
  defaultRegisteredCredits: number;
  guestStartingCredits: number;
  guestResetIntervalHours: number;
  guestEnabled: boolean;
  guestAllowedFeatures: string[];
  guestFeatureLimits: Record<string, number>;
  announcement: string;
  updatedAt: number;
  updatedBy: string;
}

export interface CreditReservation {
  reservationId: string;
  subjectType: 'user' | 'guest';
  userId: string;
  featureKey: string;
  cost: number;
  balanceAfterReserve: number;
  guestUsageId?: string;
}

export interface CreditDatabase {
  version: number;
  users: Record<string, CreditUserRecord>;
  user_credits: Record<string, UserCreditRecord>;
  credit_transactions: CreditTransactionRecord[];
  guest_account: GuestAccountRecord;
  guest_usage: GuestUsageRecord[];
  admin_settings: AdminSettingsRecord;
  feature_credit_costs: Record<string, number>;
}

export const DEFAULT_FEATURE_CREDIT_COSTS: Record<string, number> = {
  'ai-tutor': 2,
  'doubt-solver': 2,
  'homework-helper': 2,
  'voice-tutor': 2,
  'notes-generator': 2,
  'smart-summarizer': 2,
  'mind-map': 2,
  'notes-to-quiz': 2,
  'mock-exams': 2,
  'answer-checker': 2,
  'pdf-upload': 2,
  'ocr-extract': 2,
  handwriting: 2,
  multilingual: 2,
  'english-speaking': 2,
  'coding-practice': 2,
  'notebook-source': 2,
  'notebook-discover': 2,
  'notebook-guide': 2,
  'notebook-chat': 2,
  'notebook-studio': 2,
  'audio-overview': 2,
  'audio-qa': 2,
  'ai-chatbot': 2,
};

export const DEFAULT_GUEST_ALLOWED_FEATURES: string[] = Object.keys(DEFAULT_FEATURE_CREDIT_COSTS);

export const DEFAULT_GUEST_FEATURE_LIMITS: Record<string, number> = {};

export const FEATURE_LABELS: Record<string, string> = {
  'ai-tutor': 'AI Tutor',
  'doubt-solver': 'AI Doubt Solver',
  'homework-helper': 'Homework Helper',
  'voice-tutor': 'Voice Tutor',
  'notes-generator': 'AI Notes Generator',
  'smart-summarizer': 'Smart Summarizer',
  'mind-map': 'Mind Map Generator',
  'notes-to-quiz': 'Notes to Quiz',
  'mock-exams': 'Mock Exams',
  'answer-checker': 'AI Answer Checker',
  'pdf-upload': 'PDF & Large Doc Upload',
  'ocr-extract': 'Auto Image OCR',
  handwriting: 'Handwriting OCR',
  multilingual: 'Multilingual Translate',
  'english-speaking': 'English Speaking Coach',
  'coding-practice': 'Coding AI Helper',
  'notebook-source': 'Notebook Source Extract',
  'notebook-discover': 'Notebook Web Discovery',
  'notebook-guide': 'Notebook Guide',
  'notebook-chat': 'Notebook Grounded Chat',
  'notebook-studio': 'Notebook Studio Output',
  'audio-overview': 'Audio Overview Podcast',
  'audio-qa': 'Audio Overview Q&A',
  'ai-chatbot': 'AI Chatbot',
};

export const GUEST_ACCOUNT_UID = 'guest_singleton';

const IS_SERVERLESS = Boolean(
  process.env.VERCEL ||
    process.env.NETLIFY ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.FUNCTIONS_WORKER_RUNTIME
);

const DEFAULT_DB_PATH = IS_SERVERLESS
  ? path.join('/tmp', 'studyverse-credits.json')
  : path.resolve(process.cwd(), 'data', 'studyverse-credits.json');

let customDbPath: string | null = process.env.STUDYVERSE_CREDIT_DB_PATH || null;
let cachedDb: CreditDatabase | null = null;
let writeChain: Promise<unknown> = Promise.resolve();

export function getCreditDbPath(): string {
  return customDbPath || DEFAULT_DB_PATH;
}

/** Strictly for automated isolated testing (resets path + cache) */
export function __setCreditDbPathForTests(filePath: string | null) {
  customDbPath = filePath;
  cachedDb = null;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function safeTokenEqual(hashA: string, hashB: string): boolean {
  if (!hashA || !hashB || hashA.length !== hashB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(hashA, 'hex'), Buffer.from(hashB, 'hex'));
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function createInitialDb(nowMs = Date.now()): CreditDatabase {
  const intervalMs = 12 * 3600_000;
  return {
    version: 2,
    users: {},
    user_credits: {},
    credit_transactions: [],
    guest_account: {
      active: false,
      guestId: GUEST_ACCOUNT_UID,
      sessionTokenHash: '',
      displayName: 'Guest Learner',
      balance: 50,
      startingCredits: 50,
      totalConsumed: 0,
      lastResetAt: nowMs,
      nextResetEligibleAt: nowMs + intervalMs,
      createdAt: nowMs,
      lastActiveAt: nowMs,
      updatedAt: nowMs,
    },
    guest_usage: [],
    admin_settings: {
      defaultRegisteredCredits: 500,
      guestStartingCredits: 50,
      guestResetIntervalHours: 12,
      guestEnabled: true,
      guestAllowedFeatures: [...DEFAULT_GUEST_ALLOWED_FEATURES],
      guestFeatureLimits: { ...DEFAULT_GUEST_FEATURE_LIMITS },
      announcement: '',
      updatedAt: nowMs,
      updatedBy: 'system',
    },
    feature_credit_costs: { ...DEFAULT_FEATURE_CREDIT_COSTS },
  };
}

function normalizeDb(raw: Partial<CreditDatabase>, nowMs: number): { db: CreditDatabase; migrated: boolean } {
  const base = createInitialDb(nowMs);
  const rawVersion = Number(raw.version || 1);
  const needsV2Migration = rawVersion < 2;

  const allowedSet = new Set(Object.keys(DEFAULT_FEATURE_CREDIT_COSTS));
  const rawAllowed = Array.isArray(raw.admin_settings?.guestAllowedFeatures)
    ? raw.admin_settings.guestAllowedFeatures.filter((k) => typeof k === 'string' && allowedSet.has(k))
    : base.admin_settings.guestAllowedFeatures;

  const cleanedLimits: Record<string, number> = {};
  if (!needsV2Migration && raw.admin_settings?.guestFeatureLimits && typeof raw.admin_settings.guestFeatureLimits === 'object') {
    for (const [k, v] of Object.entries(raw.admin_settings.guestFeatureLimits)) {
      if (allowedSet.has(k) && typeof v === 'number') {
        cleanedLimits[k] = v;
      }
    }
  }

  const cleanedCosts: Record<string, number> = { ...DEFAULT_FEATURE_CREDIT_COSTS };
  if (!needsV2Migration && raw.feature_credit_costs && typeof raw.feature_credit_costs === 'object') {
    for (const [k, v] of Object.entries(raw.feature_credit_costs)) {
      if (allowedSet.has(k) && typeof v === 'number') {
        cleanedCosts[k] = v;
      }
    }
  }

  return {
    migrated: needsV2Migration,
    db: {
      version: 2,
      users: raw.users && typeof raw.users === 'object' ? raw.users : {},
      user_credits: raw.user_credits && typeof raw.user_credits === 'object' ? raw.user_credits : {},
      credit_transactions: Array.isArray(raw.credit_transactions) ? raw.credit_transactions : [],
      guest_account: {
        ...base.guest_account,
        ...(raw.guest_account && typeof raw.guest_account === 'object' ? raw.guest_account : {}),
        guestId: GUEST_ACCOUNT_UID,
      },
      guest_usage: Array.isArray(raw.guest_usage) ? raw.guest_usage : [],
      admin_settings: {
        ...base.admin_settings,
        ...(raw.admin_settings && typeof raw.admin_settings === 'object' ? raw.admin_settings : {}),
        defaultRegisteredCredits: needsV2Migration ? 500 : clampNonNegativeInt(raw.admin_settings?.defaultRegisteredCredits, 500, 100_000),
        guestStartingCredits: needsV2Migration ? 50 : clampNonNegativeInt(raw.admin_settings?.guestStartingCredits, 50, 100_000),
        guestAllowedFeatures: needsV2Migration ? [...DEFAULT_GUEST_ALLOWED_FEATURES] : rawAllowed,
        guestFeatureLimits: cleanedLimits,
      },
      feature_credit_costs: cleanedCosts,
    },
  };
}

function loadDbSync(nowMs = Date.now()): CreditDatabase {
  if (cachedDb) return cachedDb;
  const dbPath = getCreditDbPath();
  try {
    if (fs.existsSync(dbPath)) {
      const content = fs.readFileSync(dbPath, 'utf-8');
      const parsed = JSON.parse(content) as Partial<CreditDatabase>;
      const { db, migrated } = normalizeDb(parsed, nowMs);
      cachedDb = db;
      if (migrated) {
        persistDbSync(cachedDb);
      }
      return cachedDb;
    }
  } catch (err) {
    console.warn('Credit store load warning, initializing fresh store:', err instanceof Error ? err.message : String(err));
  }
  cachedDb = createInitialDb(nowMs);
  persistDbSync(cachedDb);
  return cachedDb;
}

function persistDbSync(db: CreditDatabase): void {
  const dbPath = getCreditDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  // Keep history bounded at 10,000 entries to prevent unbounded disk bloat
  if (db.credit_transactions.length > 10_000) {
    db.credit_transactions = db.credit_transactions.slice(-10_000);
  }
  if (db.guest_usage.length > 5_000) {
    db.guest_usage = db.guest_usage.slice(-5_000);
  }
  const tmpPath = `${dbPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, dbPath);
}

/** Serialize every read-modify-write operation to guarantee atomicity */
export function withCreditLock<T>(fn: (db: CreditDatabase) => T | Promise<T>): Promise<T> {
  const next = writeChain.then(async () => {
    const db = loadDbSync();
    const result = await fn(db);
    persistDbSync(db);
    return result;
  });
  writeChain = next.catch(() => undefined);
  return next;
}

function pushTx(db: CreditDatabase, tx: Omit<CreditTransactionRecord, 'id'>): CreditTransactionRecord {
  const existing = db.credit_transactions.find((t) => t.idempotencyKey === tx.idempotencyKey);
  if (existing) return existing;
  const record: CreditTransactionRecord = {
    id: makeId('tx'),
    ...tx,
  };
  db.credit_transactions.push(record);
  return record;
}

function clampNonNegativeInt(val: unknown, fallback = 0, max = 1_000_000): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(max, n);
}

function clampPositiveInt(val: unknown, max = 1_000_000): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, n);
}

// ============================================================================
// STRICT UPDATED 12-HOUR CONDITIONAL GUEST RESET LOGIC
// Resets guest credits ONLY IF BOTH conditions are satisfied:
//   1. At least guestResetIntervalHours (default 12h) have passed since lastResetAt
//   2. Remaining guest credits === 0
// Never resets if balance > 0. Never resets early if balance === 0 before interval.
// Never modifies registered users' balances.
// ============================================================================
export function evaluateGuestResetIfEligible(
  db: CreditDatabase,
  nowMs = Date.now()
): { didReset: boolean; reason: string; remainingMs: number } {
  const guest = db.guest_account;
  const intervalMs = Math.max(1, db.admin_settings.guestResetIntervalHours || 12) * 3600_000;
  // Ensure nextResetEligibleAt is always grounded in lastResetAt + intervalMs
  const expectedEligibleAt = guest.lastResetAt + intervalMs;
  if (guest.nextResetEligibleAt !== expectedEligibleAt) {
    guest.nextResetEligibleAt = expectedEligibleAt;
  }

  const timeElapsed = nowMs >= guest.nextResetEligibleAt;
  const balanceIsZero = guest.balance === 0;
  const remainingMs = Math.max(0, guest.nextResetEligibleAt - nowMs);

  if (timeElapsed && balanceIsZero) {
    const resetWindowKey = `guest_reset_${guest.guestId}_${guest.nextResetEligibleAt}`;
    const alreadyReset = db.credit_transactions.some((t) => t.idempotencyKey === resetWindowKey);
    if (alreadyReset) {
      return { didReset: false, reason: 'Already reset for this window.', remainingMs };
    }

    const restoreAmount = clampNonNegativeInt(db.admin_settings.guestStartingCredits, 50, 100_000);
    guest.balance = restoreAmount;
    guest.startingCredits = restoreAmount;
    guest.lastResetAt = nowMs;
    guest.nextResetEligibleAt = nowMs + intervalMs;
    guest.updatedAt = nowMs;

    pushTx(db, {
      idempotencyKey: resetWindowKey,
      userId: GUEST_ACCOUNT_UID,
      type: 'guest_reset',
      amount: restoreAmount,
      balanceAfter: guest.balance,
      featureKey: 'guest_reset',
      status: 'completed',
      actorUid: 'system',
      note: `Conditional ${db.admin_settings.guestResetIntervalHours}h reset completed (balance was 0 and interval elapsed).`,
      createdAt: nowMs,
    });

    return {
      didReset: true,
      reason: `Guest credits reset to ${restoreAmount}.`,
      remainingMs: intervalMs,
    };
  }

  if (!balanceIsZero && timeElapsed) {
    return {
      didReset: false,
      reason: `No reset: ${guest.balance} guest credit(s) still remaining.`,
      remainingMs: 0,
    };
  }

  if (balanceIsZero && !timeElapsed) {
    return {
      didReset: false,
      reason: `Balance is 0, waiting for ${db.admin_settings.guestResetIntervalHours}h interval to elapse.`,
      remainingMs,
    };
  }

  return {
    didReset: false,
    reason: 'Interval not elapsed and credits still remaining.',
    remainingMs,
  };
}

// ============================================================================
// USER REGISTRATION & PROFILE SYNC
// Grants admin_settings.defaultRegisteredCredits ONLY on first-ever signup!
// Existing users never receive retroactive grants when admin changes defaults.
// ============================================================================
export async function syncRegisteredUser(input: {
  uid: string;
  email: string;
  displayName?: string;
  role?: 'student' | 'teacher' | 'parent';
  gradeLevel?: number;
  nowMs?: number;
}): Promise<{ user: CreditUserRecord; credits: UserCreditRecord; grantedDefault: number }> {
  const nowMs = input.nowMs ?? Date.now();
  return withCreditLock((db) => {
    const cleanUid = input.uid.trim();
    const existingUser = db.users[cleanUid];
    const cleanRole: 'student' | 'teacher' | 'parent' =
      input.role === 'teacher' || input.role === 'parent' ? input.role : 'student';
    const cleanGrade = Math.min(12, Math.max(1, Math.round(Number(input.gradeLevel) || 10)));

    if (!existingUser) {
      const user: CreditUserRecord = {
        uid: cleanUid,
        displayName: (input.displayName || input.email.split('@')[0] || 'Student').trim().slice(0, 100),
        email: input.email.trim().toLowerCase().slice(0, 160),
        role: cleanRole,
        gradeLevel: cleanGrade,
        isGuest: false,
        createdAt: nowMs,
        lastActiveAt: nowMs,
      };
      db.users[cleanUid] = user;

      const defaultAmount = clampNonNegativeInt(db.admin_settings.defaultRegisteredCredits, 0, 100_000);
      const credits: UserCreditRecord = {
        userId: cleanUid,
        balance: defaultAmount,
        totalDistributed: defaultAmount,
        totalConsumed: 0,
        updatedAt: nowMs,
      };
      db.user_credits[cleanUid] = credits;

      if (defaultAmount > 0) {
        pushTx(db, {
          idempotencyKey: `signup_default_${cleanUid}`,
          userId: cleanUid,
          type: 'signup_default',
          amount: defaultAmount,
          balanceAfter: defaultAmount,
          featureKey: 'signup',
          status: 'completed',
          actorUid: 'system',
          note: `New account welcome credits (${defaultAmount}).`,
          createdAt: nowMs,
        });
      }
      return { user: { ...user }, credits: { ...credits }, grantedDefault: defaultAmount };
    }

    existingUser.lastActiveAt = nowMs;
    if (input.displayName && input.displayName.trim()) {
      existingUser.displayName = input.displayName.trim().slice(0, 100);
    }
    if (input.email && input.email.trim()) {
      existingUser.email = input.email.trim().toLowerCase().slice(0, 160);
    }
    if (input.role && ['student', 'teacher', 'parent'].includes(input.role)) {
      existingUser.role = cleanRole;
    }
    if (typeof input.gradeLevel === 'number' && Number.isFinite(input.gradeLevel)) {
      existingUser.gradeLevel = cleanGrade;
    }

    // Ensure credits record exists without retroactively granting default credits
    if (!db.user_credits[cleanUid]) {
      db.user_credits[cleanUid] = {
        userId: cleanUid,
        balance: 0,
        totalDistributed: 0,
        totalConsumed: 0,
        updatedAt: nowMs,
      };
    }

    return {
      user: { ...existingUser },
      credits: { ...db.user_credits[cleanUid] },
      grantedDefault: 0,
    };
  });
}

// ============================================================================
// SINGLE GUEST ACCOUNT SESSION LOCK
// Only ONE active guest account can exist at any time across all browsers.
// ============================================================================
export class CreditError extends Error {
  statusCode: number;
  code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function claimOrResumeGuestSession(input: {
  existingSessionToken?: string;
  displayName?: string;
  nowMs?: number;
}): Promise<{
  sessionToken: string;
  resumed: boolean;
  guest: Omit<GuestAccountRecord, 'sessionTokenHash'>;
  resetStatus: { didReset: boolean; reason: string; remainingMs: number };
  allowedFeatures: string[];
  featureLimits: Record<string, number>;
  usageByFeature: Record<string, number>;
  featureCosts: Record<string, number>;
}> {
  const nowMs = input.nowMs ?? Date.now();
  return withCreditLock((db) => {
    if (!db.admin_settings.guestEnabled) {
      throw new CreditError(403, 'GUEST_DISABLED', 'Guest access is currently disabled by the administrator. Please sign in or create an account.');
    }

    const guest = db.guest_account;
    const providedToken = (input.existingSessionToken || '').trim();
    const providedHash = providedToken ? hashToken(providedToken) : '';

    // Evaluate conditional 12h reset against server clock first
    const resetStatus = evaluateGuestResetIfEligible(db, nowMs);

    if (guest.active && guest.sessionTokenHash) {
      if (providedHash && safeTokenEqual(guest.sessionTokenHash, providedHash)) {
        // Same session resuming
        guest.lastActiveAt = nowMs;
        guest.updatedAt = nowMs;
        if (input.displayName?.trim()) {
          guest.displayName = input.displayName.trim().slice(0, 80);
        }
        return {
          sessionToken: providedToken,
          resumed: true,
          guest: sanitizeGuest(guest),
          resetStatus,
          allowedFeatures: [...db.admin_settings.guestAllowedFeatures],
          featureLimits: { ...db.admin_settings.guestFeatureLimits },
          usageByFeature: countGuestWindowUsage(db, guest.lastResetAt),
          featureCosts: { ...db.feature_credit_costs },
        };
      }
      // Another session already occupies the ONE guest slot!
      throw new CreditError(
        409,
        'GUEST_SLOT_ACTIVE',
        'The single Guest Account slot is currently active in another session. Only one guest account is allowed at a time — please create a free registered account or sign in.'
      );
    }

    // Claim the single guest slot
    const rawToken = crypto.randomBytes(32).toString('hex');
    guest.active = true;
    guest.sessionTokenHash = hashToken(rawToken);
    guest.displayName = (input.displayName || 'Guest Learner').trim().slice(0, 80);
    guest.lastActiveAt = nowMs;
    guest.updatedAt = nowMs;
    if (!guest.createdAt) guest.createdAt = nowMs;

    return {
      sessionToken: rawToken,
      resumed: false,
      guest: sanitizeGuest(guest),
      resetStatus,
      allowedFeatures: [...db.admin_settings.guestAllowedFeatures],
      featureLimits: { ...db.admin_settings.guestFeatureLimits },
      usageByFeature: countGuestWindowUsage(db, guest.lastResetAt),
      featureCosts: { ...db.feature_credit_costs },
    };
  });
}

export async function verifyGuestSessionToken(
  token: string,
  nowMs = Date.now()
): Promise<Omit<GuestAccountRecord, 'sessionTokenHash'> | null> {
  const clean = token.trim();
  if (!clean) return null;
  return withCreditLock((db) => {
    const guest = db.guest_account;
    if (!guest.active || !guest.sessionTokenHash) return null;
    if (!safeTokenEqual(guest.sessionTokenHash, hashToken(clean))) return null;
    evaluateGuestResetIfEligible(db, nowMs);
    guest.lastActiveAt = nowMs;
    return sanitizeGuest(guest);
  });
}

export async function releaseGuestSession(input: {
  sessionToken?: string;
  forceByAdmin?: boolean;
  nowMs?: number;
}): Promise<{ released: boolean; guest: Omit<GuestAccountRecord, 'sessionTokenHash'> }> {
  const nowMs = input.nowMs ?? Date.now();
  return withCreditLock((db) => {
    const guest = db.guest_account;
    if (!input.forceByAdmin) {
      const provided = (input.sessionToken || '').trim();
      if (!provided || !guest.sessionTokenHash || !safeTokenEqual(guest.sessionTokenHash, hashToken(provided))) {
        throw new CreditError(403, 'GUEST_TOKEN_INVALID', 'You do not hold the active guest session.');
      }
    }
    guest.active = false;
    guest.sessionTokenHash = '';
    guest.updatedAt = nowMs;
    return { released: true, guest: sanitizeGuest(guest) };
  });
}

function sanitizeGuest(guest: GuestAccountRecord): Omit<GuestAccountRecord, 'sessionTokenHash'> {
  const { sessionTokenHash: _hidden, ...safe } = guest;
  return { ...safe };
}

function countGuestWindowUsage(db: CreditDatabase, windowStartAt: number): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of db.guest_usage) {
    if (row.windowStartAt >= windowStartAt) {
      counts[row.featureKey] = (counts[row.featureKey] || 0) + 1;
    }
  }
  return counts;
}

// ============================================================================
// RESERVE -> FINALIZE / REFUND CREDIT ENGINE
// Prevents negative balances, enforces guest restrictions, and refunds credits
// automatically whenever an AI operation fails!
// ============================================================================
export async function reserveCredits(input: {
  subjectType: 'user' | 'guest';
  userId: string;
  featureKey: string;
  guestToken?: string;
  nowMs?: number;
}): Promise<CreditReservation> {
  const nowMs = input.nowMs ?? Date.now();
  return withCreditLock((db) => {
    const featureKey = input.featureKey.trim();
    const cost = clampNonNegativeInt(db.feature_credit_costs[featureKey] ?? 2, 2, 1000);
    const reservationId = makeId('res');

    if (input.subjectType === 'guest') {
      if (!db.admin_settings.guestEnabled) {
        throw new CreditError(403, 'GUEST_DISABLED', 'Guest access is currently disabled by the administrator.');
      }
      const guest = db.guest_account;
      const providedHash = input.guestToken ? hashToken(input.guestToken.trim()) : '';
      if (!guest.active || !guest.sessionTokenHash || !safeTokenEqual(guest.sessionTokenHash, providedHash)) {
        throw new CreditError(401, 'GUEST_SESSION_REQUIRED', 'Your guest session is not active. Please start a guest session or sign in.');
      }

      // Check conditional 12h reset strictly before checking balance
      const resetCheck = evaluateGuestResetIfEligible(db, nowMs);

      // Enforce guest feature allowlist
      if (!db.admin_settings.guestAllowedFeatures.includes(featureKey)) {
        throw new CreditError(
          403,
          'GUEST_FEATURE_RESTRICTED',
          `Guest accounts cannot use ${FEATURE_LABELS[featureKey] || featureKey}. Sign in with a free registered account to unlock this feature.`
        );
      }

      // Enforce guest feature usage limits for the current reset window
      const usageMap = countGuestWindowUsage(db, guest.lastResetAt);
      const maxUses = db.admin_settings.guestFeatureLimits[featureKey];
      if (typeof maxUses === 'number' && maxUses >= 0 && (usageMap[featureKey] || 0) >= maxUses) {
        throw new CreditError(
          403,
          'GUEST_LIMIT_REACHED',
          `Guest usage limit reached for ${FEATURE_LABELS[featureKey] || featureKey} (${maxUses} uses per window). Sign in for full access.`
        );
      }

      // Enforce non-negative balance check
      if (guest.balance < cost) {
        const hrs = Math.ceil(resetCheck.remainingMs / 3600_000);
        const waitText = guest.balance === 0 && resetCheck.remainingMs > 0
          ? ` Next conditional reset eligible in ~${hrs}h (requires 0 balance).`
          : '';
        throw new CreditError(
          402,
          'INSUFFICIENT_CREDITS',
          `Insufficient guest credits. Required: ${cost}, Available: ${guest.balance}.${waitText}`
        );
      }

      guest.balance -= cost;
      guest.totalConsumed += cost;
      guest.lastActiveAt = nowMs;
      guest.updatedAt = nowMs;

      const usageId = makeId('gu');
      db.guest_usage.push({
        id: usageId,
        guestId: GUEST_ACCOUNT_UID,
        featureKey,
        creditsUsed: cost,
        windowStartAt: guest.lastResetAt,
        createdAt: nowMs,
      });

      pushTx(db, {
        idempotencyKey: `reserve_${reservationId}`,
        userId: GUEST_ACCOUNT_UID,
        type: 'ai_reserve',
        amount: -cost,
        balanceAfter: guest.balance,
        featureKey,
        status: 'reserved',
        actorUid: GUEST_ACCOUNT_UID,
        note: `Reserved ${cost} credit(s) for ${FEATURE_LABELS[featureKey] || featureKey}`,
        createdAt: nowMs,
      });

      return {
        reservationId,
        subjectType: 'guest',
        userId: GUEST_ACCOUNT_UID,
        featureKey,
        cost,
        balanceAfterReserve: guest.balance,
        guestUsageId: usageId,
      };
    }

    // Registered user flow
    const userId = input.userId.trim();
    if (!db.user_credits[userId]) {
      db.user_credits[userId] = {
        userId,
        balance: 0,
        totalDistributed: 0,
        totalConsumed: 0,
        updatedAt: nowMs,
      };
    }
    const acct = db.user_credits[userId];
    if (acct.balance < cost) {
      throw new CreditError(
        402,
        'INSUFFICIENT_CREDITS',
        `Insufficient credits. Required: ${cost}, Available: ${acct.balance}. Ask your administrator to add credits to continue.`
      );
    }

    acct.balance -= cost;
    acct.totalConsumed += cost;
    acct.updatedAt = nowMs;
    if (db.users[userId]) {
      db.users[userId].lastActiveAt = nowMs;
    }

    pushTx(db, {
      idempotencyKey: `reserve_${reservationId}`,
      userId,
      type: 'ai_reserve',
      amount: -cost,
      balanceAfter: acct.balance,
      featureKey,
      status: 'reserved',
      actorUid: userId,
      note: `Reserved ${cost} credit(s) for ${FEATURE_LABELS[featureKey] || featureKey}`,
      createdAt: nowMs,
    });

    return {
      reservationId,
      subjectType: 'user',
      userId,
      featureKey,
      cost,
      balanceAfterReserve: acct.balance,
    };
  });
}

export async function finalizeReservation(reservation: CreditReservation, nowMs = Date.now()): Promise<{ balance: number }> {
  return withCreditLock((db) => {
    const reserveKey = `reserve_${reservation.reservationId}`;
    const reserveTx = db.credit_transactions.find((t) => t.idempotencyKey === reserveKey);
    if (reserveTx) {
      if (reserveTx.status === 'refunded') {
        const currentBal = reservation.subjectType === 'guest'
          ? db.guest_account.balance
          : db.user_credits[reservation.userId]?.balance ?? 0;
        return { balance: currentBal };
      }
      reserveTx.status = 'completed';
      reserveTx.note = `Completed ${FEATURE_LABELS[reservation.featureKey] || reservation.featureKey} (-${reservation.cost} credits)`;
    }

    const balance = reservation.subjectType === 'guest'
      ? db.guest_account.balance
      : db.user_credits[reservation.userId]?.balance ?? 0;

    pushTx(db, {
      idempotencyKey: `finalize_${reservation.reservationId}`,
      userId: reservation.userId,
      type: 'ai_finalize',
      amount: 0,
      balanceAfter: balance,
      featureKey: reservation.featureKey,
      status: 'completed',
      actorUid: reservation.userId,
      note: `Finalized ${FEATURE_LABELS[reservation.featureKey] || reservation.featureKey} (${reservation.cost} credits)`,
      createdAt: nowMs,
    });

    return { balance };
  });
}

export async function refundReservation(
  reservation: CreditReservation,
  reason = 'AI operation failed',
  nowMs = Date.now()
): Promise<{ refunded: boolean; balance: number }> {
  return withCreditLock((db) => {
    const refundKey = `refund_${reservation.reservationId}`;
    const existingRefund = db.credit_transactions.find((t) => t.idempotencyKey === refundKey);
    if (existingRefund) {
      const bal = reservation.subjectType === 'guest'
        ? db.guest_account.balance
        : db.user_credits[reservation.userId]?.balance ?? 0;
      return { refunded: false, balance: bal };
    }

    const reserveTx = db.credit_transactions.find(
      (t) => t.idempotencyKey === `reserve_${reservation.reservationId}`
    );
    if (reserveTx) {
      reserveTx.status = 'refunded';
    }

    let balanceAfter = 0;
    if (reservation.subjectType === 'guest') {
      const guest = db.guest_account;
      guest.balance += reservation.cost;
      guest.totalConsumed = Math.max(0, guest.totalConsumed - reservation.cost);
      guest.updatedAt = nowMs;
      balanceAfter = guest.balance;
      if (reservation.guestUsageId) {
        db.guest_usage = db.guest_usage.filter((u) => u.id !== reservation.guestUsageId);
      }
    } else {
      const acct = db.user_credits[reservation.userId];
      if (acct) {
        acct.balance += reservation.cost;
        acct.totalConsumed = Math.max(0, acct.totalConsumed - reservation.cost);
        acct.updatedAt = nowMs;
        balanceAfter = acct.balance;
      }
    }

    pushTx(db, {
      idempotencyKey: refundKey,
      userId: reservation.userId,
      type: 'ai_refund',
      amount: reservation.cost,
      balanceAfter,
      featureKey: reservation.featureKey,
      status: 'refunded',
      actorUid: 'system',
      note: `Refunded ${reservation.cost} credit(s) — ${reason.slice(0, 140)}`,
      createdAt: nowMs,
    });

    return { refunded: true, balance: balanceAfter };
  });
}

// ============================================================================
// ADMIN CREDIT ADJUSTMENTS (IDEMPOTENT + NON-NEGATIVE)
// ============================================================================
export async function adminAdjustUserCredits(input: {
  userId: string;
  action: 'add_500' | 'add_custom' | 'deduct_custom';
  amount?: number;
  note?: string;
  idempotencyKey: string;
  actorUid: string;
  nowMs?: number;
}): Promise<{
  duplicate: boolean;
  transaction: CreditTransactionRecord;
  credits: UserCreditRecord;
}> {
  const nowMs = input.nowMs ?? Date.now();
  const cleanKey = input.idempotencyKey.trim();
  if (!cleanKey || cleanKey.length < 6) {
    throw new CreditError(400, 'IDEMPOTENCY_REQUIRED', 'A unique idempotencyKey is required for every credit adjustment.');
  }
  const targetUid = input.userId.trim();
  if (!targetUid) {
    throw new CreditError(400, 'USER_REQUIRED', 'Target userId is required.');
  }

  return withCreditLock((db) => {
    // Idempotency guard: duplicate clicks / retries NEVER apply twice
    const existingTx = db.credit_transactions.find((t) => t.idempotencyKey === cleanKey);
    if (existingTx) {
      const existingAcct = db.user_credits[existingTx.userId] || {
        userId: existingTx.userId,
        balance: existingTx.balanceAfter,
        totalDistributed: 0,
        totalConsumed: 0,
        updatedAt: existingTx.createdAt,
      };
      return { duplicate: true, transaction: { ...existingTx }, credits: { ...existingAcct } };
    }

    if (targetUid === GUEST_ACCOUNT_UID) {
      throw new CreditError(400, 'CANNOT_ADJUST_GUEST_HERE', 'Use Guest Settings to configure guest starting credits.');
    }

    if (!db.users[targetUid]) {
      throw new CreditError(404, 'USER_NOT_FOUND', `User account "${targetUid}" was not found.`);
    }

    if (!db.user_credits[targetUid]) {
      db.user_credits[targetUid] = {
        userId: targetUid,
        balance: 0,
        totalDistributed: 0,
        totalConsumed: 0,
        updatedAt: nowMs,
      };
    }

    const acct = db.user_credits[targetUid];
    let delta = 0;
    let txType: CreditTransactionType = 'grant_custom';

    if (input.action === 'add_500') {
      delta = 500;
      txType = 'grant_500';
    } else if (input.action === 'add_custom') {
      const amt = clampPositiveInt(input.amount, 1_000_000);
      if (amt <= 0) {
        throw new CreditError(400, 'INVALID_AMOUNT', 'Enter a positive credit amount to add.');
      }
      delta = amt;
      txType = 'grant_custom';
    } else if (input.action === 'deduct_custom') {
      const amt = clampPositiveInt(input.amount, 1_000_000);
      if (amt <= 0) {
        throw new CreditError(400, 'INVALID_AMOUNT', 'Enter a positive credit amount to deduct.');
      }
      if (acct.balance - amt < 0) {
        throw new CreditError(
          400,
          'NEGATIVE_BALANCE_BLOCKED',
          `Cannot deduct ${amt} credits. Current balance is ${acct.balance} (negative balances are not allowed).`
        );
      }
      delta = -amt;
      txType = 'deduct_custom';
    } else {
      throw new CreditError(400, 'INVALID_ACTION', 'Invalid credit adjustment action.');
    }

    acct.balance += delta;
    if (delta > 0) {
      acct.totalDistributed += delta;
    }
    acct.updatedAt = nowMs;

    const note = (
      input.note?.trim() ||
      (input.action === 'add_500'
        ? 'Admin granted +500 credits'
        : input.action === 'add_custom'
          ? `Admin granted +${delta} credits`
          : `Admin deducted ${Math.abs(delta)} credits`)
    ).slice(0, 200);

    const tx = pushTx(db, {
      idempotencyKey: cleanKey,
      userId: targetUid,
      type: txType,
      amount: delta,
      balanceAfter: acct.balance,
      featureKey: 'admin_adjustment',
      status: 'completed',
      actorUid: input.actorUid,
      note,
      createdAt: nowMs,
    });

    return { duplicate: false, transaction: { ...tx }, credits: { ...acct } };
  });
}

// ============================================================================
// READ HELPERS FOR USER, GUEST & ADMIN DASHBOARDS
// ============================================================================
export async function getCreditSummaryForUser(userId: string) {
  return withCreditLock((db) => {
    const acct = db.user_credits[userId] || {
      userId,
      balance: 0,
      totalDistributed: 0,
      totalConsumed: 0,
      updatedAt: Date.now(),
    };
    const userTxs = db.credit_transactions
      .filter((t) => t.userId === userId)
      .slice(-100)
      .reverse();

    const usageByFeature: Record<string, number> = {};
    for (const tx of db.credit_transactions) {
      if (tx.userId === userId && tx.type === 'ai_reserve' && tx.status === 'completed') {
        usageByFeature[tx.featureKey] = (usageByFeature[tx.featureKey] || 0) + Math.abs(tx.amount);
      }
    }

    return {
      isGuest: false,
      balance: acct.balance,
      totalDistributed: acct.totalDistributed,
      totalConsumed: acct.totalConsumed,
      updatedAt: acct.updatedAt,
      usageByFeature,
      recentTransactions: userTxs,
      featureCosts: { ...db.feature_credit_costs },
      featureLabels: FEATURE_LABELS,
      serverNowMs: Date.now(),
    };
  });
}

export async function getGuestStatusSummary(guestToken?: string, nowMs = Date.now()) {
  return withCreditLock((db) => {
    const resetCheck = evaluateGuestResetIfEligible(db, nowMs);
    const guest = db.guest_account;
    const providedHash = guestToken ? hashToken(guestToken.trim()) : '';
    const isOwner = Boolean(guest.active && providedHash && safeTokenEqual(guest.sessionTokenHash, providedHash));
    const usageByFeature = countGuestWindowUsage(db, guest.lastResetAt);
    const history = isOwner
      ? db.credit_transactions
          .filter((t) => t.userId === GUEST_ACCOUNT_UID)
          .slice(-50)
          .reverse()
      : [];

    const creditsUsedByFeature: Record<string, number> = {};
    if (isOwner) {
      for (const tx of db.credit_transactions) {
        if (tx.userId === GUEST_ACCOUNT_UID && tx.type === 'ai_reserve' && tx.status === 'completed') {
          creditsUsedByFeature[tx.featureKey] = (creditsUsedByFeature[tx.featureKey] || 0) + Math.abs(tx.amount);
        }
      }
    }

    return {
      guestEnabled: db.admin_settings.guestEnabled,
      slotOccupied: guest.active,
      isOwner,
      balance: isOwner ? guest.balance : undefined,
      totalConsumed: isOwner ? guest.totalConsumed : undefined,
      startingCredits: guest.startingCredits,
      lastResetAt: guest.lastResetAt,
      nextResetEligibleAt: guest.nextResetEligibleAt,
      resetIntervalHours: db.admin_settings.guestResetIntervalHours,
      remainingMs: resetCheck.remainingMs,
      resetReason: resetCheck.reason,
      didReset: resetCheck.didReset,
      allowedFeatures: [...db.admin_settings.guestAllowedFeatures],
      featureLimits: { ...db.admin_settings.guestFeatureLimits },
      usageCountByFeature: isOwner ? usageByFeature : {},
      usageByFeature: isOwner ? creditsUsedByFeature : {},
      recentTransactions: history,
      featureCosts: { ...db.feature_credit_costs },
      featureLabels: FEATURE_LABELS,
      serverNowMs: nowMs,
    };
  });
}

export async function getAdminDashboardData(searchQuery = '', nowMs = Date.now()) {
  return withCreditLock((db) => {
    evaluateGuestResetIfEligible(db, nowMs);

    const q = searchQuery.trim().toLowerCase();
    const allUsers = Object.values(db.users).sort((a, b) => b.createdAt - a.createdAt);
    const activeThreshold = nowMs - 7 * 24 * 3600_000;

    const usersWithCredits = allUsers.map((u) => {
      const c = db.user_credits[u.uid] || {
        userId: u.uid,
        balance: 0,
        totalDistributed: 0,
        totalConsumed: 0,
        updatedAt: u.createdAt,
      };
      return {
        ...u,
        balance: c.balance,
        totalDistributed: c.totalDistributed,
        totalConsumed: c.totalConsumed,
        creditsUpdatedAt: c.updatedAt,
      };
    });

    const filteredUsers = q
      ? usersWithCredits.filter(
          (u) =>
            u.displayName.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.uid.toLowerCase().includes(q)
        )
      : usersWithCredits;

    const totalCreditsDistributed = Object.values(db.user_credits).reduce((sum, c) => sum + c.totalDistributed, 0);
    const totalCreditsConsumed =
      Object.values(db.user_credits).reduce((sum, c) => sum + c.totalConsumed, 0) +
      db.guest_account.totalConsumed;

    const activeUsersCount = allUsers.filter((u) => u.lastActiveAt >= activeThreshold).length;

    return {
      kpis: {
        totalRegisteredUsers: allUsers.length,
        totalActiveUsers: activeUsersCount,
        totalCreditsDistributed,
        totalCreditsConsumed,
        totalGuestAccounts: db.guest_account.active ? 1 : 0,
      },
      users: filteredUsers,
      guestAccount: {
        ...sanitizeGuest(db.guest_account),
        remainingMs: Math.max(0, db.guest_account.nextResetEligibleAt - nowMs),
        usageCountByFeature: countGuestWindowUsage(db, db.guest_account.lastResetAt),
      },
      settings: { ...db.admin_settings },
      featureCosts: { ...db.feature_credit_costs },
      featureLabels: FEATURE_LABELS,
      recentTransactions: db.credit_transactions.slice(-100).reverse(),
      serverNowMs: nowMs,
    };
  });
}

export async function getAdminUserHistory(userId: string) {
  return withCreditLock((db) => {
    const user = db.users[userId] || null;
    const credits = db.user_credits[userId] || {
      userId,
      balance: 0,
      totalDistributed: 0,
      totalConsumed: 0,
      updatedAt: 0,
    };
    const transactions = db.credit_transactions
      .filter((t) => t.userId === userId)
      .slice(-200)
      .reverse();
    return { user, credits, transactions };
  });
}

export async function updateAdminSettingsAndCosts(input: {
  settings?: Partial<AdminSettingsRecord>;
  featureCosts?: Record<string, number>;
  actorUid: string;
  nowMs?: number;
}) {
  const nowMs = input.nowMs ?? Date.now();
  return withCreditLock((db) => {
    if (input.settings) {
      const s = input.settings;
      if (s.defaultRegisteredCredits !== undefined) {
        db.admin_settings.defaultRegisteredCredits = clampNonNegativeInt(s.defaultRegisteredCredits, 0, 100_000);
      }
      if (s.guestStartingCredits !== undefined) {
        const nextGuestStart = clampNonNegativeInt(s.guestStartingCredits, 0, 100_000);
        db.admin_settings.guestStartingCredits = nextGuestStart;
        db.guest_account.startingCredits = nextGuestStart;
      }
      if (s.guestResetIntervalHours !== undefined) {
        const hrs = Math.max(1, Math.min(168, Math.round(Number(s.guestResetIntervalHours) || 12)));
        db.admin_settings.guestResetIntervalHours = hrs;
        db.guest_account.nextResetEligibleAt = db.guest_account.lastResetAt + hrs * 3600_000;
      }
      if (typeof s.guestEnabled === 'boolean') {
        db.admin_settings.guestEnabled = s.guestEnabled;
      }
      if (Array.isArray(s.guestAllowedFeatures)) {
        db.admin_settings.guestAllowedFeatures = s.guestAllowedFeatures
          .map((k) => String(k).trim())
          .filter((k) => Boolean(k) && k !== 'admin');
      }
      if (s.guestFeatureLimits && typeof s.guestFeatureLimits === 'object') {
        const nextLimits: Record<string, number> = {};
        for (const [k, v] of Object.entries(s.guestFeatureLimits)) {
          nextLimits[k] = clampNonNegativeInt(v, 0, 10_000);
        }
        db.admin_settings.guestFeatureLimits = nextLimits;
      }
      if (typeof s.announcement === 'string') {
        db.admin_settings.announcement = s.announcement.trim().slice(0, 240);
      }
      db.admin_settings.updatedAt = nowMs;
      db.admin_settings.updatedBy = input.actorUid;
    }

    if (input.featureCosts && typeof input.featureCosts === 'object') {
      for (const [k, v] of Object.entries(input.featureCosts)) {
        if (typeof k === 'string' && k in DEFAULT_FEATURE_CREDIT_COSTS) {
          db.feature_credit_costs[k] = clampNonNegativeInt(v, 0, 10_000);
        }
      }
    }

    return {
      settings: { ...db.admin_settings },
      featureCosts: { ...db.feature_credit_costs },
    };
  });
}

export async function getPublicCreditCosts() {
  return withCreditLock((db) => ({
    featureCosts: { ...db.feature_credit_costs },
    featureLabels: FEATURE_LABELS,
    guestEnabled: db.admin_settings.guestEnabled,
    guestAllowedFeatures: [...db.admin_settings.guestAllowedFeatures],
    guestFeatureLimits: { ...db.admin_settings.guestFeatureLimits },
    guestResetIntervalHours: db.admin_settings.guestResetIntervalHours,
    guestStartingCredits: db.admin_settings.guestStartingCredits,
    announcement: db.admin_settings.announcement,
  }));
}
