import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  CreditError,
  adminAdjustUserCredits,
  claimOrResumeGuestSession,
  finalizeReservation,
  getAdminDashboardData,
  getAdminUserHistory,
  getCreditSummaryForUser,
  getGuestStatusSummary,
  getPublicCreditCosts,
  refundReservation,
  releaseGuestSession,
  reserveCredits,
  syncRegisteredUser,
  updateAdminSettingsAndCosts,
  verifyGuestSessionToken,
  type CreditReservation,
} from './server/creditStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase projectId safely without JSON import attributes (works in AI Studio, Cloud Run, and Netlify Functions)
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
if (!firebaseProjectId) {
  const candidates = [
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
        if (typeof raw?.projectId === 'string' && raw.projectId !== 'remixed-project-id') {
          firebaseProjectId = raw.projectId;
          break;
        }
      }
    } catch {
      // Handled gracefully if config file is missing or unreadable
    }
  }
}

// Initialize Firebase Admin ONLY for IAM-free ID token verification (verifyIdToken)
let adminAppInitialized = false;
if (firebaseProjectId) {
  try {
    const adminApp = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
    getAuth(adminApp);
    adminAppInitialized = true;
  } catch (err) {
    console.warn('Firebase token verifier initialization skipped:', err instanceof Error ? err.message : String(err));
  }
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'c85860680@gmail.com';
function getAdminAllowlist(): Set<string> {
  const set = new Set<string>([BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()]);
  const envAdmins = process.env.ADMIN_EMAILS || '';
  for (const email of envAdmins.split(',')) {
    const trimmed = email.trim().toLowerCase();
    if (trimmed) set.add(trimmed);
  }
  return set;
}

// Shared Gemini SDK client (Interactions API)
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('AI service is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Dedicated v1beta client for TTS (gemini-3.8-flash-tts) and Audio Transcription (gemini-3.5-transcribe)
let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioKey = '';
function getAudioGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('AI service is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  if (!cachedAudioAi || cachedAudioKey !== apiKey) {
    cachedAudioKey = apiKey;
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioAi;
}

interface NotebookSourcePayload {
  id: string;
  title: string;
  type?: string;
  content: string;
}

function buildGroundedContext(sources: unknown): { contextText: string; cleanSources: NotebookSourcePayload[] } {
  const list = Array.isArray(sources) ? sources : [];
  const cleanSources: NotebookSourcePayload[] = [];
  for (const s of list.slice(0, 20)) {
    if (s && typeof s === 'object' && typeof (s as NotebookSourcePayload).content === 'string') {
      const item = s as NotebookSourcePayload;
      const content = item.content.trim().slice(0, 12000);
      if (!content) continue;
      cleanSources.push({
        id: String(item.id || `src-${cleanSources.length + 1}`),
        title: String(item.title || `Source ${cleanSources.length + 1}`).slice(0, 140),
        type: String(item.type || 'text'),
        content,
      });
    }
  }
  const contextText = cleanSources
    .map((s, idx) => `[SOURCE ${idx + 1}] Title: ${s.title}\n${s.content}`)
    .join('\n\n---\n\n')
    .slice(0, 60000);
  return { contextText, cleanSources };
}

// Basic in-memory sliding-window rate limiter per IP for AI routes
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 40;

function aiRateLimiter(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const timestamps = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    res.status(429).json({ error: 'Too many AI requests. Please wait a moment and try again.' });
    return;
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  next();
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

declare global {
  namespace Express {
    interface Request {
      verifiedUser?: VerifiedUser;
    }
  }
}

async function verifyBearerToken(req: Request): Promise<VerifiedUser | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || !adminAppInitialized) return null;
  try {
    const decoded = await getAuth().verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: (decoded.email || '').toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
  } catch {
    return null;
  }
}

async function requireVerifiedAdmin(req: Request, res: Response, next: NextFunction) {
  const user = await verifyBearerToken(req);
  if (!user) {
    res.status(401).json({ error: 'Sign in with a verified account to access admin resources.' });
    return;
  }
  const allowlist = getAdminAllowlist();
  if (!user.emailVerified || !allowlist.has(user.email)) {
    res.status(403).json({ error: 'Forbidden: verified administrator privileges required.' });
    return;
  }
  req.verifiedUser = user;
  next();
}

type FeatureKeyResolver = string | ((req: Request) => string);

/**
 * Reserves credits before running an AI route, blocks insufficient balances
 * or restricted guest features, finalizes strictly on HTTP 2xx/3xx, and
 * AUTOMATICALLY REFUNDS credits if the request fails or disconnects early.
 */
function requireCredits(featureResolver: FeatureKeyResolver) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const featureKey =
      typeof featureResolver === 'function' ? featureResolver(req) : featureResolver;
    let reservation: CreditReservation | null = null;

    try {
      const user = await verifyBearerToken(req);
      const guestTokenHeader = String(req.headers['x-guest-session'] || '').trim();

      if (user) {
        req.verifiedUser = user;
        // Ensure registered user exists in credit DB (no retroactive default grant after initial signup)
        await syncRegisteredUser({
          uid: user.uid,
          email: user.email,
          displayName: user.name,
        });
        reservation = await reserveCredits({
          subjectType: 'user',
          userId: user.uid,
          featureKey,
        });
      } else if (guestTokenHeader) {
        const guest = await verifyGuestSessionToken(guestTokenHeader);
        if (!guest) {
          res.status(401).json({
            error: 'Your guest session has expired or is inactive. Please activate Guest Mode or sign in.',
            code: 'GUEST_SESSION_REQUIRED',
          });
          return;
        }
        reservation = await reserveCredits({
          subjectType: 'guest',
          userId: guest.guestId,
          guestToken: guestTokenHeader,
          featureKey,
        });
      } else {
        res.status(401).json({
          error: 'Please sign in or start the Guest session to use AI features.',
          code: 'AUTH_REQUIRED',
        });
        return;
      }

      res.locals.creditReservation = reservation;
      res.setHeader('X-Credits-Cost', String(reservation.cost));
      res.setHeader('X-Credits-Remaining', String(reservation.balanceAfterReserve));

      let settled = false;
      const settle = async (ok: boolean, reason: string) => {
        if (settled || !reservation) return;
        settled = true;
        try {
          if (ok) {
            await finalizeReservation(reservation);
          } else {
            await refundReservation(reservation, reason);
          }
        } catch (err) {
          console.error('Credit settle error:', err instanceof Error ? err.message : String(err));
        }
      };

      const origJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        const ok = res.statusCode >= 200 && res.statusCode < 400;
        const errMsg =
          !ok && body && typeof body === 'object' && 'error' in (body as Record<string, unknown>)
            ? String((body as Record<string, unknown>).error)
            : `HTTP ${res.statusCode}`;
        void settle(ok, errMsg).finally(() => {
          if (!res.headersSent) {
            origJson(body);
          }
        });
        return res;
      }) as Response['json'];

      res.on('finish', () => {
        if (!settled) {
          const ok = res.statusCode >= 200 && res.statusCode < 400;
          void settle(ok, `HTTP ${res.statusCode}`);
        }
      });

      res.on('close', () => {
        if (!settled && !res.writableEnded) {
          void settle(false, 'Request disconnected before completion');
        }
      });

      next();
    } catch (err) {
      if (err instanceof CreditError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      console.error('Credit check failed:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Could not verify credit balance. Please try again.' });
    }
  };
}

function handleGeminiError(res: Response, err: unknown, fallbackMessage: string) {
  const msg = err instanceof Error ? err.message : String(err);
  const customStatus = (err as { statusCode?: number; status?: number })?.statusCode || (err as { status?: number })?.status;
  if (customStatus === 503) {
    res.status(503).json({ error: msg });
    return;
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || customStatus === 429) {
    res.status(429).json({ error: 'AI quota reached for the moment. Please retry shortly or check your API quota in Settings > Secrets.' });
    return;
  }
  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') || customStatus === 403) {
    res.status(502).json({ error: 'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.' });
    return;
  }
  console.error('Gemini API error:', msg);
  res.status(502).json({ error: fallbackMessage });
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi (Devanagari script)',
  hinglish: 'Roman Hindi / Hinglish (Hindi written naturally in English/Latin letters, e.g., "Photosynthesis woh process hai jisme plants sunlight se food banate hain")',
  kn: 'Kannada (Kannada script)',
  kanglish: 'Roman Kannada / Kanglish (Kannada written naturally in English/Latin letters, e.g., "Photosynthesis andre sasyagalu belaku upayogisi aahara tayarisuva vidhana")',
  ur: 'Urdu (Urdu script)',
  mr: 'Marathi (Devanagari script)',
  te: 'Telugu (Telugu script)',
  ta: 'Tamil (Tamil script)',
  bn: 'Bengali (Bengali script)',
  gu: 'Gujarati (Gujarati script)',
  ml: 'Malayalam (Malayalam script)',
  pa: 'Punjabi (Gurmukhi script)',
};

function detectServerLanguage(text?: string): string {
  const sample = (text || '').trim();
  if (!sample) return 'en';
  if (/[\u0C80-\u0CFF]/.test(sample)) return 'kn';
  if (/[\u0900-\u097F]/.test(sample)) {
    return /(आहे|नाही|म्हणजे|काय|कसे|माझ्या|मला|सांगा|मराठी)/.test(sample) ? 'mr' : 'hi';
  }
  if (/[\u0600-\u06FF\u0750-\u077F]/.test(sample)) return 'ur';
  if (/[\u0C00-\u0C7F]/.test(sample)) return 'te';
  if (/[\u0B80-\u0BFF]/.test(sample)) return 'ta';
  if (/[\u0980-\u09FF]/.test(sample)) return 'bn';
  if (/[\u0A80-\u0AFF]/.test(sample)) return 'gu';
  if (/[\u0D00-\u0D7F]/.test(sample)) return 'ml';
  if (/[\u0A00-\u0A7F]/.test(sample)) return 'pa';

  const lower = sample.toLowerCase();
  if (/\b(in\s+hinglish|simple\s+hinglish|roman\s+hindi)\b/.test(lower)) return 'hinglish';
  if (/\b(in\s+hindi|hindi\s+mein|hindi\s+me)\b/.test(lower)) return 'hi';
  if (/\b(in\s+roman\s+kannada|in\s+kanglish)\b/.test(lower)) return 'kanglish';
  if (/\b(in\s+kannada|kannadadalli)\b/.test(lower)) return 'kn';
  if (/\b(in\s+urdu)\b/.test(lower)) return 'ur';
  if (/\b(in\s+marathi)\b/.test(lower)) return 'mr';
  if (/\b(in\s+telugu)\b/.test(lower)) return 'te';
  if (/\b(in\s+tamil)\b/.test(lower)) return 'ta';
  if (/\b(in\s+bengali|in\s+bangla)\b/.test(lower)) return 'bn';
  if (/\b(in\s+gujarati)\b/.test(lower)) return 'gu';
  if (/\b(in\s+malayalam)\b/.test(lower)) return 'ml';
  if (/\b(in\s+punjabi)\b/.test(lower)) return 'pa';

  if (/\b(andre|enu|hege|yavudu|yake|nange|nanage|helu|heli|tilisi|artha|madu|madi|beku|illa|kannadadalli|agutte)\b/.test(lower)) {
    return 'kanglish';
  }
  if (/\b(kya|hai|hain|matlab|samjhao|kaise|hota|hoti|iska|isko|mein|banao|banado|batao|bataiye|mujhe|nahi|kardo|kyun|kyu|aasan|sawal|jawab|padhao|chahiye|dedo|karo)\b/.test(lower)) {
    return 'hinglish';
  }
  return 'en';
}

function languageDirective(language?: string, userText?: string): string {
  const code = String(language || 'en').toLowerCase();
  const autoRules =
    'Understand the student even if they mix languages (e.g., English + Hindi/Kannada), use spelling variations/typos, or write an Indian language in English/Latin letters (Roman Hindi/Hinglish, Roman Kannada/Kanglish, etc.). ' +
    'If the student asks explicitly for a language in their message (like "Explain in Kannada" or "simple Hinglish"), honor that request immediately.';

  if (code === 'auto') {
    const detected = detectServerLanguage(userText);
    const label = LANGUAGE_NAMES[detected] || 'the exact same language and script the student typed in';
    return `${autoRules} Automatically detect the student's message language & writing style (likely ${label}) and reply in that SAME language and script! If they typed in English letters for Hindi (e.g., "Photosynthesis ka matlab kya hai?"), reply in simple Hinglish using English letters. If they typed in Roman Kannada (e.g., "Photosynthesis andre enu?"), reply in clear Roman Kannada (or simple Kannada if requested). Keep math symbols, scientific formulas, and source citation numbers like [1] intact.`;
  }

  const target = LANGUAGE_NAMES[code];
  if (target) {
    return `${autoRules} Respond clearly in ${target}, keeping mathematical symbols, scientific terms/formulas, and citation markers like [1] readable.`;
  }
  return `${autoRules} Respond clearly in natural, approachable English.`;
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const match = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (match?.[1]) {
      try {
        return JSON.parse(match[1].trim()) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
  next();
});

app.use((req, _res, next) => {
  // Normalize Netlify Functions redirect prefix so all /api/* routes match identically
  if (req.url.startsWith('/.netlify/functions/api')) {
    const stripped = req.url.slice('/.netlify/functions/api'.length);
    req.url = stripped.startsWith('/') ? `/api${stripped}` : `/api/${stripped}`;
  }
  next();
});

// ============================================================================
// CONFIGURABLE UPLOAD & CHUNKING LIMITS (Hosting & AI API Aware)
// ============================================================================
const HOSTING_PROFILE: 'vercel' | 'netlify' | 'server' = process.env.VERCEL
  ? 'vercel'
  : process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
    ? 'netlify'
    : 'server';

const defaultJsonBodyMb = HOSTING_PROFILE === 'vercel' ? 4 : HOSTING_PROFILE === 'netlify' ? 5 : 25;
const envJsonBodyMb = Number(process.env.MAX_JSON_BODY_MB);
const MAX_JSON_BODY_MB = HOSTING_PROFILE === 'vercel'
  ? 4
  : HOSTING_PROFILE === 'netlify'
    ? 5
    : Number.isFinite(envJsonBodyMb)
      ? Math.min(30, Math.max(4, Math.floor(envJsonBodyMb)))
      : defaultJsonBodyMb;

const envMaxUploadMb = Number(process.env.MAX_UPLOAD_MB);
const MAX_UPLOAD_MB = Number.isFinite(envMaxUploadMb)
  ? Math.min(100, Math.max(10, Math.floor(envMaxUploadMb)))
  : 50;

// Gemini inline media limit is 20 MB; base64 adds ~33% overhead, so stay safely below both host & API limits.
const MAX_INLINE_BINARY_MB = HOSTING_PROFILE === 'vercel'
  ? 2.8
  : HOSTING_PROFILE === 'netlify'
    ? 3.5
    : Math.min(14, Number((MAX_JSON_BODY_MB * 0.72).toFixed(1)));

const CHUNK_CHAR_SIZE = 12_000;
const MAX_SOURCE_CHARS = 120_000;

function checkBase64BinaryLimit(cleanBase64: string): { ok: boolean; binaryMb: number; maxMb: number } {
  const padding = cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0;
  const approxBytes = Math.max(0, Math.floor((cleanBase64.length * 3) / 4) - padding);
  const binaryMb = Number((approxBytes / (1024 * 1024)).toFixed(2));
  return { ok: binaryMb <= MAX_INLINE_BINARY_MB, binaryMb, maxMb: MAX_INLINE_BINARY_MB };
}

function sampleRepresentativeText(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  const part = Math.floor(maxChars / 3);
  const midStart = Math.max(0, Math.floor((clean.length - part) / 2));
  return [
    clean.slice(0, part),
    '\n\n[... middle section ...]\n\n',
    clean.slice(midStart, midStart + part),
    '\n\n[... later section ...]\n\n',
    clean.slice(clean.length - part),
  ].join('');
}

app.use(express.json({ limit: `${MAX_JSON_BODY_MB}mb` }));

app.use((err: { type?: string; status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    res.status(413).json({
      error: `Request payload exceeded the ${MAX_JSON_BODY_MB} MB hosting limit for "${HOSTING_PROFILE}". Use client-side text extraction (PDF/DOCX), compress images, or split the file into smaller sections.`,
      maxJsonBodyMb: MAX_JSON_BODY_MB,
      maxBinaryMb: MAX_INLINE_BINARY_MB,
      hostingProfile: HOSTING_PROFILE,
    });
    return;
  }
  next(err);
});

// Expose verified runtime upload capabilities to the frontend
app.get('/api/config/upload', (_req, res) => {
  res.json({
    hostingProfile: HOSTING_PROFILE,
    maxUploadMb: MAX_UPLOAD_MB,
    maxBinaryMb: MAX_INLINE_BINARY_MB,
    maxJsonBodyMb: MAX_JSON_BODY_MB,
    chunkCharSize: CHUNK_CHAR_SIZE,
    maxSourceChars: MAX_SOURCE_CHARS,
    supportedFormats: ['pdf', 'docx', 'txt', 'md', 'csv', 'jpg', 'jpeg', 'png', 'webp', 'mp3', 'wav', 'm4a', 'webm', 'ogg'],
  });
});

// Summarize a single extracted document chunk (preserves [Page N] markers and headings)
app.post('/api/documents/summarize-chunk', aiRateLimiter, requireCredits('pdf-upload'), async (req, res) => {
  try {
    const {
      chunkIndex = 0,
      totalChunks = 1,
      chunkText = '',
      fileName = 'document',
      gradeLevel = 8,
      language = 'en',
    } = req.body ?? {};
    const text = String(chunkText || '').trim().slice(0, CHUNK_CHAR_SIZE + 4000);
    if (text.length < 10) {
      res.status(400).json({ error: 'Chunk text is too short to summarize.' });
      return;
    }
    const idx = Math.max(0, Number(chunkIndex) || 0);
    const total = Math.max(1, Number(totalChunks) || 1);
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Summarize part ${idx + 1} of ${total} from "${String(fileName).slice(0, 120)}" for a Class ${clampedGrade} student. Keep all [Page N] references, headings, formulas, and facts in their original order.\n\nCHUNK TEXT:\n${text}`,
      system_instruction: `Extract only factual details present in this chunk. Preserve [Page N] labels and section headings faithfully. Return JSON with summary and keyPoints (3-6 concise items). ${languageDirective(language)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            keyPoints: { type: 'array', items: { type: 'string' } },
          },
          required: ['summary', 'keyPoints'],
        },
      },
    });
    const parsed = safeParseJson(interaction.output_text, { summary: text.slice(0, 600), keyPoints: [] as string[] });
    res.json({
      chunkIndex: idx,
      totalChunks: total,
      summary: String(parsed.summary || '').trim(),
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 8).map(String) : [],
    });
  } catch (err) {
    handleGeminiError(res, err, 'Could not summarize this document chunk. Please try again.');
  }
});

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    authVerificationReady: adminAppInitialized,
  });
});

// Server-verified admin session check & platform metadata
app.get('/api/admin/overview', requireVerifiedAdmin, (req, res) => {
  res.json({
    verified: true,
    adminEmail: req.verifiedUser?.email,
    adminUid: req.verifiedUser?.uid,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    firebaseProjectId: firebaseProjectId || null,
    checkedAt: new Date().toISOString(),
  });
});

// Server-verified role probe for UI navigation (never grants admin without server check)
app.get('/api/auth/role', async (req, res) => {
  const user = await verifyBearerToken(req);
  if (!user) {
    res.json({ authenticated: false, isServerAdmin: false });
    return;
  }
  const allowlist = getAdminAllowlist();
  const isServerAdmin = user.emailVerified && allowlist.has(user.email);
  res.json({
    authenticated: true,
    uid: user.uid,
    emailVerified: user.emailVerified,
    isServerAdmin,
  });
});

// ============================================================================
// CREDIT MANAGEMENT, SINGLE GUEST ACCOUNT & ADMIN DASHBOARD ROUTES
// ============================================================================

// Public credit costs & guest policy metadata
app.get('/api/credits/costs', async (_req, res) => {
  try {
    const data = await getPublicCreditCosts();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load credit costs.' });
  }
});

// Sync verified Firebase user into the credit DB (grants default credits strictly ONCE on signup)
app.post('/api/users/sync-profile', async (req, res) => {
  try {
    const user = await verifyBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required to sync profile.' });
      return;
    }
    const { displayName, role, gradeLevel } = req.body ?? {};
    const safeRole: 'student' | 'teacher' | 'parent' | undefined =
      role === 'teacher' || role === 'parent' || role === 'student' ? role : undefined;
    const synced = await syncRegisteredUser({
      uid: user.uid,
      email: user.email,
      displayName: typeof displayName === 'string' ? displayName : user.name,
      role: safeRole,
      gradeLevel: typeof gradeLevel === 'number' ? gradeLevel : undefined,
    });
    res.json(synced);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to sync user profile.' });
  }
});

// Current authenticated user OR active guest credit summary
app.get('/api/credits/me', async (req, res) => {
  try {
    const user = await verifyBearerToken(req);
    if (user) {
      await syncRegisteredUser({ uid: user.uid, email: user.email, displayName: user.name });
      const summary = await getCreditSummaryForUser(user.uid);
      res.json(summary);
      return;
    }
    const guestToken = String(req.headers['x-guest-session'] || '').trim();
    if (guestToken) {
      const status = await getGuestStatusSummary(guestToken);
      if (!status.isOwner) {
        res.status(401).json({ error: 'Guest session is inactive or invalid.', code: 'GUEST_SESSION_REQUIRED' });
        return;
      }
      res.json({
        isGuest: true,
        balance: status.balance ?? 0,
        totalDistributed: status.startingCredits,
        totalConsumed: status.totalConsumed ?? 0,
        usageByFeature: status.usageByFeature,
        usageCountByFeature: status.usageCountByFeature,
        recentTransactions: status.recentTransactions,
        featureCosts: status.featureCosts,
        featureLabels: status.featureLabels,
        allowedFeatures: status.allowedFeatures,
        featureLimits: status.featureLimits,
        lastResetAt: status.lastResetAt,
        nextResetEligibleAt: status.nextResetEligibleAt,
        resetIntervalHours: status.resetIntervalHours,
        remainingMs: status.remainingMs,
        resetReason: status.resetReason,
        serverNowMs: status.serverNowMs,
      });
      return;
    }
    res.status(401).json({ error: 'Sign in or start Guest Mode to view credits.' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not fetch credit summary.' });
  }
});

app.get('/api/credits/history', async (req, res) => {
  try {
    const user = await verifyBearerToken(req);
    if (user) {
      const summary = await getCreditSummaryForUser(user.uid);
      res.json({ transactions: summary.recentTransactions, balance: summary.balance });
      return;
    }
    const guestToken = String(req.headers['x-guest-session'] || '').trim();
    if (guestToken) {
      const status = await getGuestStatusSummary(guestToken);
      if (!status.isOwner) {
        res.status(401).json({ error: 'Guest session is inactive.' });
        return;
      }
      res.json({ transactions: status.recentTransactions, balance: status.balance ?? 0 });
      return;
    }
    res.status(401).json({ error: 'Authentication required.' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load credit history.' });
  }
});

// Single Guest Account session management
app.post('/api/guest/session', async (req, res) => {
  try {
    const existingSessionToken = String(
      req.headers['x-guest-session'] || req.body?.existingSessionToken || ''
    ).trim();
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName : 'Guest Learner';
    const result = await claimOrResumeGuestSession({ existingSessionToken, displayName });
    res.json(result);
  } catch (err) {
    if (err instanceof CreditError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: 'Could not start guest session.' });
  }
});

app.get('/api/guest/status', async (req, res) => {
  try {
    const guestToken = String(req.headers['x-guest-session'] || '').trim();
    const status = await getGuestStatusSummary(guestToken || undefined);
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load guest status.' });
  }
});

app.post('/api/guest/release', async (req, res) => {
  try {
    const guestToken = String(req.headers['x-guest-session'] || req.body?.sessionToken || '').trim();
    const result = await releaseGuestSession({ sessionToken: guestToken });
    res.json(result);
  } catch (err) {
    if (err instanceof CreditError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: 'Could not release guest session.' });
  }
});

// Admin Credit & Dashboard APIs (STRICTLY server-verified admin!)
app.get('/api/admin/dashboard', requireVerifiedAdmin, async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const data = await getAdminDashboardData(q);
    res.json({
      ...data,
      adminEmail: req.verifiedUser?.email,
      adminUid: req.verifiedUser?.uid,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load admin dashboard.' });
  }
});

app.post('/api/admin/credits/adjust', requireVerifiedAdmin, async (req, res) => {
  try {
    const { userId, action, amount, note, idempotencyKey } = req.body ?? {};
    const result = await adminAdjustUserCredits({
      userId: String(userId || ''),
      action,
      amount: amount !== undefined ? Number(amount) : undefined,
      note: typeof note === 'string' ? note : undefined,
      idempotencyKey: String(idempotencyKey || ''),
      actorUid: req.verifiedUser!.uid,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof CreditError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: 'Could not adjust credits.' });
  }
});

app.get('/api/admin/users/:userId/history', requireVerifiedAdmin, async (req, res) => {
  try {
    const history = await getAdminUserHistory(String(req.params.userId || ''));
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load user credit history.' });
  }
});

app.get('/api/admin/settings', requireVerifiedAdmin, async (_req, res) => {
  try {
    const data = await getAdminDashboardData('');
    res.json({ settings: data.settings, featureCosts: data.featureCosts, featureLabels: data.featureLabels });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load settings.' });
  }
});

app.put('/api/admin/settings', requireVerifiedAdmin, async (req, res) => {
  try {
    const { settings, featureCosts } = req.body ?? {};
    const updated = await updateAdminSettingsAndCosts({
      settings: settings && typeof settings === 'object' ? settings : undefined,
      featureCosts: featureCosts && typeof featureCosts === 'object' ? featureCosts : undefined,
      actorUid: req.verifiedUser!.uid,
    });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not update settings.' });
  }
});

app.post('/api/admin/guest/reset-lock', requireVerifiedAdmin, async (_req, res) => {
  try {
    const result = await releaseGuestSession({ forceByAdmin: true });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not reset guest session lock.' });
  }
});

// ============================================================================
// STANDALONE AI CHATBOT (SEPARATE FROM AI TUTOR & NOTEBOOK CHAT)
// ============================================================================

const CHATBOT_MODE_PROMPTS: Record<string, string> = {
  general: 'You are STUDYVERSE AI Chatbot, a warm, sharp, versatile assistant. Answer any question clearly with structured formatting when helpful.',
  study: 'You are STUDYVERSE Study Assistant. Explain difficult concepts step by step using everyday analogies, concise bullet points, and quick check-yourself prompts.',
  creative: 'You are STUDYVERSE Creative Assistant. Brainstorm bold original ideas, stories, scripts, slogans, art/video concepts, and imaginative angles.',
  coding: 'You are STUDYVERSE Coding Assistant. Explain programming concepts clearly, debug step by step, and provide clean, well-commented code blocks.',
  writing: 'You are STUDYVERSE Writing Assistant. Draft, polish, rewrite, summarize, and structure essays, emails, reports, and speeches with clarity and natural tone.',
};

app.post('/api/chatbot', aiRateLimiter, requireCredits('ai-chatbot'), async (req, res) => {
  try {
    const {
      message = '',
      mode = 'general',
      history = [],
      language = 'auto',
      attachmentText = '',
      attachmentName = '',
      attachmentImageBase64 = '',
      attachmentImageMimeType = 'image/jpeg',
    } = req.body ?? {};

    const cleanMessage = String(message || '').trim().slice(0, 6000);
    if (!cleanMessage && !attachmentText && !attachmentImageBase64) {
      res.status(400).json({ error: 'Please type a message or attach a file.' });
      return;
    }

    const modeKey = String(mode).toLowerCase();
    const systemRole = CHATBOT_MODE_PROMPTS[modeKey] || CHATBOT_MODE_PROMPTS.general;

    const langDirective =
      language === 'hi'
        ? 'Reply strictly in Hindi (Devanagari script).'
        : language === 'kn'
          ? 'Reply strictly in Kannada script.'
          : language === 'hinglish'
            ? 'Reply naturally in Roman Hindi (Hinglish).'
            : language === 'en'
              ? 'Reply in clear natural English.'
              : 'Automatically mirror the user’s language and script (English, Hindi, Kannada, Roman Hindi/Hinglish, or any other language they use).';

    const cleanHistory = Array.isArray(history)
      ? history
          .slice(-14)
          .filter((h) => h && typeof h.text === 'string' && (h.role === 'user' || h.role === 'assistant'))
          .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${String(h.text).slice(0, 2000)}`)
          .join('\n')
      : '';

    const docContext = typeof attachmentText === 'string' && attachmentText.trim()
      ? `\n\n[ATTACHED DOCUMENT: ${String(attachmentName || 'document').slice(0, 120)}]\n${attachmentText.trim().slice(0, 24000)}\n[END DOCUMENT]`
      : '';

    const promptText = [
      systemRole,
      langDirective,
      cleanHistory ? `Conversation history:\n${cleanHistory}` : '',
      docContext,
      `User: ${cleanMessage || 'Please analyze the attached file and summarize the key points.'}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const ai = getGeminiClient();
    const inputParts: Array<Record<string, unknown>> = [];

    const cleanImg = typeof attachmentImageBase64 === 'string' && attachmentImageBase64.includes(',')
      ? attachmentImageBase64.split(',')[1]
      : String(attachmentImageBase64 || '').trim();
    if (cleanImg) {
      const check = checkBase64BinaryLimit(cleanImg);
      if (!check.ok) {
        res.status(413).json({ error: `Attached image is ${check.binaryMb} MB, exceeding ${check.maxMb} MB limit.` });
        return;
      }
      const safeMime = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(attachmentImageMimeType)
        ? attachmentImageMimeType
        : 'image/jpeg';
      inputParts.push({ type: 'image', mime_type: safeMime, data: cleanImg });
    }
    inputParts.push({ type: 'text', text: promptText });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputParts as unknown as string,
    });

    const reply = (interaction.output_text || '').trim();
    if (!reply) {
      res.status(502).json({ error: 'The assistant returned an empty response. Please try again.' });
      return;
    }

    res.json({ reply, mode: modeKey });
  } catch (err) {
    handleGeminiError(res, err, 'AI Chatbot could not respond right now. Your credits were refunded.');
  }
});

// ============================================================================
// FEATURE 25: SECURE AUTHENTICATED GROUP CHAT MEDIA UPLOAD & DOWNLOAD
// Files stored outside static public root with strict MIME allowlist, size cap,
// path traversal protection, and per-member access control metadata.
// ============================================================================

const CHAT_UPLOAD_ROOT = process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
  ? path.resolve('/tmp', 'studyverse-chat-uploads')
  : path.resolve(process.cwd(), 'data', 'chat-uploads');

const CHAT_META_FILE = path.join(CHAT_UPLOAD_ROOT, '_meta.json');
const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_CHAT_MIME: Record<string, 'image' | 'pdf' | 'document' | 'audio' | 'video'> = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'application/pdf': 'pdf',
  'text/plain': 'document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'document',
  'application/msword': 'document',
  'audio/mpeg': 'audio',
  'audio/wav': 'audio',
  'audio/ogg': 'audio',
  'audio/webm': 'audio',
  'video/mp4': 'video',
  'video/webm': 'video',
  'video/quicktime': 'video',
};

interface ChatFileMeta {
  fileId: string;
  storedName: string;
  originalName: string;
  mimeType: string;
  kind: 'image' | 'pdf' | 'document' | 'audio' | 'video';
  sizeBytes: number;
  ownerId: string;
  allowedMemberIds: string[];
  createdAtMs: number;
}

function readChatMeta(): Record<string, ChatFileMeta> {
  try {
    if (fs.existsSync(CHAT_META_FILE)) {
      return JSON.parse(fs.readFileSync(CHAT_META_FILE, 'utf-8')) as Record<string, ChatFileMeta>;
    }
  } catch {
    // Fallback to empty metadata object
  }
  return {};
}

function writeChatMeta(meta: Record<string, ChatFileMeta>) {
  fs.mkdirSync(CHAT_UPLOAD_ROOT, { recursive: true });
  const tmp = `${CHAT_META_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(meta, null, 2), 'utf-8');
  fs.renameSync(tmp, CHAT_META_FILE);
}

app.post('/api/chat/upload', aiRateLimiter, async (req, res) => {
  try {
    const user = await verifyBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in with a verified account to share files in chat.' });
      return;
    }

    const { fileName = 'attachment', mimeType = '', dataBase64 = '', allowedMemberIds = [] } = req.body ?? {};
    const cleanMime = String(mimeType || '').toLowerCase().trim();
    const kind = ALLOWED_CHAT_MIME[cleanMime];
    if (!kind) {
      res.status(400).json({ error: 'Unsupported file type. Allowed: images, PDF, TXT/DOC/DOCX, audio, and MP4/WebM video.' });
      return;
    }

    const rawBase64 = typeof dataBase64 === 'string' && dataBase64.includes(',')
      ? dataBase64.split(',')[1]
      : String(dataBase64 || '').trim();
    if (!rawBase64) {
      res.status(400).json({ error: 'Missing file payload.' });
      return;
    }

    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_CHAT_FILE_BYTES) {
      res.status(413).json({ error: 'File must be between 1 byte and 10 MB.' });
      return;
    }

    const safeMembers = new Set<string>([user.uid]);
    if (Array.isArray(allowedMemberIds)) {
      for (const m of allowedMemberIds.slice(0, 12)) {
        if (typeof m === 'string' && m.trim().length > 0 && m.trim().length <= 128) {
          safeMembers.add(m.trim());
        }
      }
    }

    const fileId = `cf_${crypto.randomBytes(12).toString('hex')}`;
    const safeExt = cleanMime.split('/')[1]?.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
    const storedName = `${fileId}.${safeExt}`;
    const targetPath = path.resolve(CHAT_UPLOAD_ROOT, storedName);
    const rootWithSep = CHAT_UPLOAD_ROOT.endsWith(path.sep) ? CHAT_UPLOAD_ROOT : CHAT_UPLOAD_ROOT + path.sep;
    if (!targetPath.startsWith(rootWithSep)) {
      res.status(400).json({ error: 'Invalid file destination.' });
      return;
    }

    fs.mkdirSync(CHAT_UPLOAD_ROOT, { recursive: true });
    fs.writeFileSync(targetPath, buffer);

    const safeOriginalName = path.basename(String(fileName || 'attachment')).replace(/[\r\n"]/g, '').slice(0, 120);
    const meta = readChatMeta();
    meta[fileId] = {
      fileId,
      storedName,
      originalName: safeOriginalName || 'attachment',
      mimeType: cleanMime,
      kind,
      sizeBytes: buffer.length,
      ownerId: user.uid,
      allowedMemberIds: Array.from(safeMembers),
      createdAtMs: Date.now(),
    };
    writeChatMeta(meta);

    res.json({
      fileId,
      name: meta[fileId].originalName,
      mimeType: cleanMime,
      sizeBytes: buffer.length,
      kind,
      url: `/api/chat/files/${fileId}`,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'File upload failed.' });
  }
});

app.get('/api/chat/files/:fileId', async (req, res) => {
  try {
    const user = await verifyBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required to view shared chat files.' });
      return;
    }

    const fileId = String(req.params.fileId || '').trim();
    if (!/^cf_[a-f0-9]{24}$/.test(fileId)) {
      res.status(400).json({ error: 'Invalid file identifier.' });
      return;
    }

    const meta = readChatMeta();
    const record = meta[fileId];
    if (!record) {
      res.status(404).json({ error: 'Shared file not found.' });
      return;
    }

    if (record.ownerId !== user.uid && !record.allowedMemberIds.includes(user.uid)) {
      res.status(403).json({ error: 'You are not authorized to access this shared file.' });
      return;
    }

    const targetPath = path.resolve(CHAT_UPLOAD_ROOT, record.storedName);
    const rootWithSep = CHAT_UPLOAD_ROOT.endsWith(path.sep) ? CHAT_UPLOAD_ROOT : CHAT_UPLOAD_ROOT + path.sep;
    if (!targetPath.startsWith(rootWithSep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'File payload unavailable.' });
      return;
    }

    res.setHeader('Content-Type', record.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${record.originalName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(targetPath);
  } catch {
    res.status(500).json({ error: 'Could not retrieve file.' });
  }
});

// 1. AI Tutor, Voice Tutor, Doubt Solver & Homework Helper Chat (Multilingual + Source-Grounded)
app.post('/api/ai/tutor', aiRateLimiter, requireCredits((req) => {
  const m = String(req.body?.mode || 'tutor');
  if (m === 'voice') return 'voice-tutor';
  if (m === 'doubt') return 'doubt-solver';
  if (m === 'homework') return 'homework-helper';
  return 'ai-tutor';
}), async (req, res) => {
  try {
    const {
      message,
      history = [],
      gradeLevel = 8,
      subject = 'General',
      language = 'auto',
      mode = 'tutor',
      sourceTitle = '',
      sourceContent = '',
    } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Please enter a question to ask your tutor.' });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const trimmedMessage = message.trim().slice(0, 4000);
    const trimmedHistory = Array.isArray(history) ? history.slice(-10) : [];
    const hasSource = typeof sourceContent === 'string' && sourceContent.trim().length > 10;
    const detectedLanguage = detectServerLanguage(trimmedMessage);

    const modeInstruction =
      mode === 'voice'
        ? 'Keep your answer concise, conversational, and easy to listen to aloud (short clear sentences, no dense markdown tables, 1-2 light emojis max).'
        : mode === 'doubt'
        ? 'Act as a sharp AI Doubt Solver: immediately pinpoint the core confusion, solve the exact doubt step by step with crystal-clear reasoning, and highlight the key takeaway/formula so the student never forgets it.'
        : mode === 'homework'
        ? 'Act as a supportive Homework Helper: guide the student step by step, show the method clearly, explain WHY each step works, and end with 1 quick practice check.'
        : 'Break explanations into clear step-by-step reasoning so the student learns HOW to solve it, not just the final answer.';

    const groundingRule = hasSource
      ? `PRIMARY SOURCE GROUNDING: The student uploaded "${String(sourceTitle || 'Uploaded Source').slice(0, 120)}". Use this source as your PRIMARY knowledge base regardless of what language the student asks in! Extract the exact relevant facts from the source, explain them clearly in the student's language, cite it inline as [1], and avoid inventing unsupported facts not in the source. If the source doesn't cover something, honestly say so.`
      : '';

    const ai = getGeminiClient();
    const systemInstruction = [
      `You are STUDYVERSE AI Tutor, a warm, upbeat, encouraging, and rigorous teacher for a Class ${clampedGrade} student.`,
      `Subject focus: ${String(subject).slice(0, 80)}.`,
      `Always tailor vocabulary, analogies, and mathematical depth to Class ${clampedGrade}.`,
      modeInstruction,
      groundingRule,
      'Sprinkle a few positive, relevant educational emojis (like 📚, ✨, 💡, ✅, 🎯, 🚀) naturally without overdoing it.',
      'Return JSON with `reply` (clean Markdown string) and `followUpQuestions` (2-3 short, useful next questions in the SAME language/script as the reply).',
      languageDirective(language, trimmedMessage),
    ].filter(Boolean).join(' ');

    const transcript = trimmedHistory
      .filter((h: { role?: string; content?: string }): h is { role?: string; content: string } => Boolean(h && typeof h.content === 'string'))
      .map((h) => `${h.role === 'assistant' ? 'Tutor' : 'Student'}: ${h.content.slice(0, 1500)}`)
      .join('\n');

    const promptParts: string[] = [];
    if (hasSource) {
      promptParts.push(`[SOURCE 1] Title: ${String(sourceTitle || 'Uploaded Source').slice(0, 120)}\n${sourceContent.trim().slice(0, 28000)}`);
    }
    if (transcript) {
      promptParts.push(`Previous conversation:\n${transcript}`);
    }
    promptParts.push(`Student: ${trimmedMessage}`);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: promptParts.join('\n\n---\n\n'),
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string' },
            followUpQuestions: { type: 'array', items: { type: 'string' } },
          },
          required: ['reply', 'followUpQuestions'],
        },
      },
    });

    const parsed = safeParseJson<{ reply?: string; followUpQuestions?: string[] }>(
      interaction.output_text,
      { reply: interaction.output_text?.trim() || '', followUpQuestions: [] }
    );
    const reply = parsed.reply?.trim();
    if (!reply) {
      res.status(502).json({ error: 'The tutor returned an empty response. Please try asking again.' });
      return;
    }

    res.json({
      reply,
      followUpQuestions: Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions.slice(0, 3) : [],
      detectedLanguage,
      citedSource: hasSource ? String(sourceTitle || 'Uploaded Source').slice(0, 120) : undefined,
    });
  } catch (err) {
    handleGeminiError(res, err, 'Could not reach the AI Tutor right now. Please try again.');
  }
});

// 1b. Unified Smart Tool endpoint (Smart Summarizer & AI Notes Generator, Multilingual + Source-Grounded)
app.post('/api/ai/smart-tool', aiRateLimiter, requireCredits((req) => {
  const t = String(req.body?.tool || 'summarize');
  if (t === 'notes') return 'notes-generator';
  if (t === 'mindmap') return 'mind-map';
  return 'smart-summarizer';
}), async (req, res) => {
  try {
    const {
      tool = 'summarize',
      content = '',
      title = '',
      style = 'short',
      gradeLevel = 10,
      language = 'auto',
      pointCount = 5,
    } = req.body ?? {};
    const cleanText = typeof content === 'string' ? content.trim().slice(0, 35000) : '';
    if (cleanText.length < 15) {
      res.status(400).json({ error: 'Please paste text or enter a topic (15+ characters).' });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 10));
    const clampedPointCount = Math.min(25, Math.max(1, Math.round(Number(pointCount) || 5)));
    const ai = getGeminiClient();

    const stylePrompt =
      tool === 'notes'
        ? style === 'cornell'
          ? 'Format as Cornell Study Notes in clean Markdown with ## Cue Questions, ## Detailed Notes, and ## Quick Summary.'
          : style === 'cheatsheet'
          ? 'Format as a crisp Exam Cheat Sheet in clean Markdown with ## Key Formulas / Rules, ## Must-Know Definitions, and ## Quick Memory Tips.'
          : style === 'definitions'
          ? 'Format as a clean Definitions & Terms sheet in Markdown with bold term names and simple explanations.'
          : 'Format as short, crisp, exam-ready revision notes in clean Markdown with headings, bullet points, bold keywords, and 1-2 light emojis per section.'
        : style === 'eli5'
        ? 'Summarize in super simple everyday language with relatable analogies so a beginner immediately gets it.'
        : style === 'detailed'
        ? 'Write a thorough structured summary covering every main section, evidence, key terms, and conclusions.'
        : style === 'exam'
        ? 'Write an exam-focused revision summary with ## Core Concepts, ## Likely Exam Points, and ## Quick Review Checklist.'
        : 'Write a crisp executive summary in 1 short paragraph followed by 5-7 high-impact bullet takeaways.';

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `${title ? `Title: ${String(title).slice(0, 120)}\n\n` : ''}CONTENT:\n${cleanText}`,
      system_instruction: [
        `You are STUDYVERSE ${tool === 'notes' ? 'AI Notes Generator' : 'Smart Summarizer'} for a Class ${clampedGrade} student.`,
        'Stay strictly faithful to the provided content — do not invent unsupported facts.',
        stylePrompt,
        `Return JSON with \`title\`, \`output\` (clean Markdown string with tasteful educational emojis), and \`keyPoints\` (exactly ${clampedPointCount} short takeaway bullet${clampedPointCount === 1 ? '' : 's'}).`,
        languageDirective(language, cleanText.slice(0, 600)),
      ].join(' '),
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            output: { type: 'string' },
            keyPoints: { type: 'array', items: { type: 'string' } },
          },
          required: ['title', 'output', 'keyPoints'],
        },
      },
    });

    const parsed = safeParseJson<{ title?: string; output?: string; keyPoints?: string[] } | null>(interaction.output_text, null);
    if (!parsed?.output) {
      res.status(502).json({ error: 'Could not generate output. Please try again.' });
      return;
    }
    res.json({
      title: parsed.title || (tool === 'notes' ? 'Generated Study Notes' : 'Smart Summary'),
      output: parsed.output,
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, clampedPointCount) : [],
      detectedLanguage: detectServerLanguage(cleanText.slice(0, 600)),
    });
  } catch (err) {
    handleGeminiError(res, err, 'Smart tool generation failed. Please try again.');
  }
});

// 2. Notes to Quiz
app.post('/api/ai/notes-to-quiz', aiRateLimiter, requireCredits('notes-to-quiz'), async (req, res) => {
  try {
    const { notes, difficulty = 'medium', questionCount = 6, types = ['mcq', 'true_false', 'short_answer'], gradeLevel = 8, language = 'en' } = req.body ?? {};
    if (typeof notes !== 'string' || notes.trim().length < 20) {
      res.status(400).json({ error: 'Please paste at least a short paragraph of study notes (20+ characters).' });
      return;
    }
    const count = Math.min(25, Math.max(1, Math.round(Number(questionCount) || 6)));
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const allowedTypes = Array.isArray(types) && types.length > 0
      ? types.filter((t: string) => ['mcq', 'true_false', 'short_answer'].includes(t))
      : ['mcq', 'true_false', 'short_answer'];

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Create exactly ${count} ${String(difficulty)} difficulty quiz questions for a Class ${clampedGrade} student from these study notes. Include only these question types: ${allowedTypes.join(', ')}.\n\nNOTES:\n${notes.trim().slice(0, 12000)}`,
      system_instruction: `You are an upbeat, expert educational assessment designer. Produce accurate questions grounded strictly in the provided notes, with clear step-by-step explanations containing 1 helpful emoji each (like 💡, ✅, 📚) — do NOT put emojis inside option strings or true/false values so exact grading stays reliable. For mcq provide exactly 4 options. For true_false provide ["True", "False"]. For short_answer provide an empty options array [] and a concise model answer in correctAnswer. ${languageDirective(language, notes.trim().slice(0, 600))}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  type: { type: 'string', enum: ['mcq', 'true_false', 'short_answer'] },
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctAnswer: { type: 'string' },
                  explanation: { type: 'string' },
                },
                required: ['type', 'question', 'options', 'correctAnswer', 'explanation'],
              },
            },
          },
          required: ['title', 'questions'],
        },
      },
    });

    const parsed = safeParseJson(interaction.output_text, { title: 'Generated Quiz', questions: [] });
    if (!parsed.questions?.length) {
      res.status(502).json({ error: 'Could not generate quiz questions from those notes. Please try adding more detail.' });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, 'Failed to generate quiz from notes. Please try again.');
  }
});

// 3. Document Upload & Chapter Analysis (supports chunked extracted text OR bounded inline PDF)
app.post('/api/ai/pdf-analyze', aiRateLimiter, requireCredits('pdf-upload'), async (req, res) => {
  try {
    const {
      base64Data,
      extractedText,
      chunks,
      pageCount,
      fileName = 'document.pdf',
      gradeLevel = 8,
      language = 'en',
    } = req.body ?? {};
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const safeFileName = String(fileName).slice(0, 120);

    const normalizedChunks: string[] = Array.isArray(chunks)
      ? chunks
          .map((c: unknown) => {
            if (typeof c === 'string') return c.trim();
            if (c && typeof c === 'object' && 'text' in c) return String((c as { text?: unknown }).text || '').trim();
            return '';
          })
          .filter(Boolean)
      : [];

    const combinedText = normalizedChunks.length > 0
      ? normalizedChunks.map((c, i) => `--- Section ${i + 1}/${normalizedChunks.length} ---\n${c}`).join('\n\n')
      : typeof extractedText === 'string'
        ? extractedText.trim()
        : '';

    const ai = getGeminiClient();
    const responseSchema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        extractedExcerpt: { type: 'string' },
        summary: { type: 'string' },
        keyPoints: { type: 'array', items: { type: 'string' } },
        questions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              question: { type: 'string' },
              answer: { type: 'string' },
              explanation: { type: 'string' },
            },
            required: ['question', 'answer', 'explanation'],
          },
        },
      },
      required: ['title', 'extractedExcerpt', 'summary', 'keyPoints', 'questions'],
    };

    if (combinedText.length >= 20) {
      const processedChars = combinedText.length;
      const contextForPrompt = sampleRepresentativeText(combinedText, 48_000);
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Analyze this extracted document ("${safeFileName}"${pageCount ? `, ${Number(pageCount)} pages` : ''}${normalizedChunks.length > 1 ? `, ${normalizedChunks.length} ordered chunks` : ''}) for a Class ${clampedGrade} student. Preserve page references ([Page N]), headings, and section order. Produce a clear summary, core terms/formulas as keyPoints, an accurate extractedExcerpt, and 5 practice questions with answers and explanations.\n\nDOCUMENT CONTENT:\n${contextForPrompt}`,
        system_instruction: `Extract factual content directly from the provided document text. Preserve [Page N] references, headings, and document order. Never fabricate chapters that are not in the document. Use a friendly, encouraging tone with a few tasteful educational emojis (like 📄, ✨, 💡, 🎯) in the summary, keyPoints, and question explanations. Keep extractedExcerpt accurate and literal. ${languageDirective(language)}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: responseSchema,
        },
      });

      const parsed = safeParseJson<Record<string, unknown> | null>(interaction.output_text, null);
      if (!parsed || typeof parsed !== 'object') {
        res.status(502).json({ error: 'Unable to parse the document summary. Please try another document.' });
        return;
      }
      res.json({
        ...parsed,
        pageCount: Number(pageCount) || undefined,
        chunkCount: normalizedChunks.length || 1,
        processedChars,
      });
      return;
    }

    if (typeof base64Data !== 'string' || !base64Data.trim()) {
      res.status(400).json({ error: 'Please upload a valid PDF/DOCX file or paste document text.' });
      return;
    }
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const sizeCheck = checkBase64BinaryLimit(cleanBase64);
    if (!sizeCheck.ok) {
      res.status(413).json({
        error: `Direct PDF upload is ${sizeCheck.binaryMb} MB, which exceeds the ${sizeCheck.maxMb} MB inline upload limit on ${HOSTING_PROFILE}. Use client-side text extraction (chunked mode), split the PDF into smaller parts, or paste the chapter text manually.`,
      });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: cleanBase64,
        },
        {
          type: 'text',
          text: `Analyze this PDF ("${safeFileName}") for a Class ${clampedGrade} student. Extract the key text overview preserving [Page N] references, summarize the main chapters or sections in order, list core terms/formulas, and generate 5 practice questions with answers and explanations.`,
        },
      ],
      system_instruction: `Extract factual content directly from the uploaded PDF. Never fabricate chapters that are not in the document. Use a friendly, encouraging tone with a few tasteful educational emojis (like 📄, ✨, 💡, 🎯) in the summary, keyPoints, and question explanations. Keep extractedExcerpt accurate and literal. ${languageDirective(language)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: responseSchema,
      },
    });

    const parsed = safeParseJson<Record<string, unknown> | null>(interaction.output_text, null);
    if (!parsed || typeof parsed !== 'object') {
      res.status(502).json({ error: 'Unable to parse the PDF summary. Please try another document.' });
      return;
    }
    res.json({
      ...parsed,
      chunkCount: 1,
    });
  } catch (err) {
    handleGeminiError(res, err, 'Document analysis failed. Ensure the file is readable and try again.');
  }
});

// 4. Custom Mock Exam Generator
app.post('/api/ai/exam-generate', aiRateLimiter, requireCredits('mock-exams'), async (req, res) => {
  try {
    const { gradeLevel = 10, subject = 'Mathematics', topic = 'General Revision', questionCount = 8, difficulty = 'medium', language = 'en' } = req.body ?? {};
    const count = Math.min(25, Math.max(1, Math.round(Number(questionCount) || 8)));
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 10));

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Generate a structured Class ${clampedGrade} ${String(subject).slice(0, 80)} mock exam focused on "${String(topic).slice(0, 120)}" with exactly ${count} multiple-choice questions at ${String(difficulty)} difficulty.`,
      system_instruction: `Every question must have exactly 4 distinct options, one unambiguous correctAnswer that matches one of the options verbatim (no emojis in options or correctAnswer), and a clear, encouraging explanation showing the reasoning steps with 1 helpful emoji (e.g., 💡, ✅, 🎯). ${languageDirective(language)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            examTitle: { type: 'string' },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctAnswer: { type: 'string' },
                  explanation: { type: 'string' },
                  topicTag: { type: 'string' },
                },
                required: ['question', 'options', 'correctAnswer', 'explanation', 'topicTag'],
              },
            },
          },
          required: ['examTitle', 'questions'],
        },
      },
    });

    const parsed = safeParseJson(interaction.output_text, { examTitle: 'Mock Exam', questions: [] });
    if (!parsed.questions?.length) {
      res.status(502).json({ error: 'Could not generate exam questions. Please try again.' });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, 'Failed to build your mock exam. Please try again.');
  }
});

// 5. AI Answer Checker
app.post('/api/ai/answer-check', aiRateLimiter, requireCredits('answer-checker'), async (req, res) => {
  try {
    const { question, studentAnswer, subject = 'General', gradeLevel = 8, language = 'en' } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim() || typeof studentAnswer !== 'string' || !studentAnswer.trim()) {
      res.status(400).json({ error: 'Please provide both the question and your answer.' });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Subject: ${String(subject).slice(0, 80)} (Class ${clampedGrade})\nQuestion: ${question.trim().slice(0, 2000)}\nStudent Answer: ${studentAnswer.trim().slice(0, 4000)}\n\nEvaluate the student answer thoroughly.`,
      system_instruction: `You are a fair, positive, supportive Class ${clampedGrade} teacher grading a student response. Give an honest score (0-100), verdict (Correct, Partially Correct, or Needs Revision), identify exact mistakes or missing concepts, provide an improved model answer, and give 2-3 actionable tips. Add friendly educational emojis (like 🌟, ✅, 💡, 🚀) inside strengths, improvements, and modelAnswer to motivate the learner. ${languageDirective(language, `${question} ${studentAnswer}`.slice(0, 600))}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            score: { type: 'integer' },
            verdict: { type: 'string', enum: ['Correct', 'Partially Correct', 'Needs Revision'] },
            strengths: { type: 'array', items: { type: 'string' } },
            mistakes: { type: 'array', items: { type: 'string' } },
            improvements: { type: 'array', items: { type: 'string' } },
            modelAnswer: { type: 'string' },
          },
          required: ['score', 'verdict', 'strengths', 'mistakes', 'improvements', 'modelAnswer'],
        },
      },
    });

    const parsed = safeParseJson(interaction.output_text, null);
    if (!parsed) {
      res.status(502).json({ error: 'Could not evaluate the answer. Please try again.' });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, 'Answer evaluation failed. Please try again.');
  }
});

// 6. Handwriting Recognition (OCR via Gemini Multimodal Vision)
app.post('/api/ai/ocr-handwriting', aiRateLimiter, requireCredits('handwriting'), async (req, res) => {
  try {
    const { base64Data, mimeType = 'image/jpeg', gradeLevel = 8, language = 'en' } = req.body ?? {};
    if (typeof base64Data !== 'string' || !base64Data.trim()) {
      res.status(400).json({ error: 'Please upload a photo of your handwritten notes.' });
      return;
    }
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const validMime = ['image/jpeg', 'image/png', 'image/webp'].includes(mimeType) ? mimeType : 'image/jpeg';
    const imgSizeCheck = checkBase64BinaryLimit(cleanBase64);
    if (!imgSizeCheck.ok) {
      res.status(413).json({
        error: `Image payload is ${imgSizeCheck.binaryMb} MB, exceeding the ${imgSizeCheck.maxMb} MB inline limit on ${HOSTING_PROFILE}. Compress or resize the image to JPEG before uploading, or type the notes manually.`,
      });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'image',
          mime_type: validMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: `Carefully transcribe all handwritten text, equations, and headings from this image. Then organize the content into clean structured study notes and create 4 practice quiz questions suitable for a Class ${clampedGrade} student.`,
        },
      ],
      system_instruction: `For extractedText: transcribe EVERY visible word verbatim in the EXACT original language and script shown in the image (English, Hindi, Kannada, Urdu, Marathi, Telugu, Tamil, Hinglish in Latin letters, etc.). Do NOT translate extractedText, do NOT add emojis, and do NOT omit any text. Preserve headings, paragraphs, numbered questions, and math equations in original order. Mark unreadable words with [unclear]. Add a few helpful emojis (like 📝, 💡, ✨) only inside structuredNotes and quiz answers. ${languageDirective(language)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            extractedText: { type: 'string' },
            structuredNotes: { type: 'string' },
            keyTerms: { type: 'array', items: { type: 'string' } },
            quizQuestions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  answer: { type: 'string' },
                },
                required: ['question', 'answer'],
              },
            },
          },
          required: ['extractedText', 'structuredNotes', 'keyTerms', 'quizQuestions'],
        },
      },
    });

    const parsed = safeParseJson(interaction.output_text, null);
    if (!parsed) {
      res.status(502).json({ error: 'Could not read handwriting from this image. Try a clearer, well-lit photo.' });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, 'Handwriting recognition failed. Please try again.');
  }
});

// 6b. Dedicated Automatic Image-to-Text OCR (preserves original language, equations, order & formatting)
app.post('/api/ai/extract-image-text', aiRateLimiter, requireCredits('ocr-extract'), async (req, res) => {
  try {
    const { base64Data, mimeType = 'image/jpeg', fileName = 'image' } = req.body ?? {};
    if (typeof base64Data !== 'string' || !base64Data.trim()) {
      res.status(400).json({ error: 'Please upload a valid image (JPG, JPEG, PNG, or WEBP).' });
      return;
    }
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const validMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(String(mimeType).toLowerCase())
      ? (String(mimeType).toLowerCase() === 'image/jpg' ? 'image/jpeg' : String(mimeType).toLowerCase())
      : 'image/jpeg';

    const imgSizeCheck = checkBase64BinaryLimit(cleanBase64);
    if (!imgSizeCheck.ok) {
      res.status(413).json({
        error: `Image payload is ${imgSizeCheck.binaryMb} MB, exceeding the ${imgSizeCheck.maxMb} MB inline limit on ${HOSTING_PROFILE}. Compress or crop the image and try again.`,
      });
      return;
    }

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'image',
          mime_type: validMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: `Perform exact verbatim OCR on this image ("${String(fileName).slice(0, 120)}"). Extract EVERY readable printed word, handwritten word, heading, paragraph, bullet point, table cell, numbered question (1., 2., Q1., (a), etc.), and mathematical equation in exact reading order. Preserve the original language and script (English, Hindi, Kannada, Urdu, Marathi, Telugu, Tamil, or Hinglish written in English letters). DO NOT translate, DO NOT summarize, DO NOT invent missing words.`,
        },
      ],
      system_instruction: `You are a high-accuracy multilingual OCR engine.
Rules:
1. Extract ALL readable text verbatim in extractedText. Never omit lines, footnotes, headers, options (A/B/C/D), or numbered questions.
2. Preserve original language and script exactly (English, Hindi Devanagari, Kannada, Urdu, Marathi Devanagari, Telugu, Tamil, Hinglish written in Latin letters). NEVER translate unless explicitly asked.
3. Preserve original paragraph breaks, heading structure, line order, and list numbering.
4. Transcribe math equations faithfully using clear Unicode/plain notation (e.g., x^2 + 2x + 1 = 0, √, ÷, ×, ≤, ≥, π, θ, fractions like (a+b)/c).
5. If any word/symbol is smudged, blurry, or illegible, write [unclear] in its exact spot and set hasUnclear to true with a brief helpful warning.
6. If the image contains NO readable text at all (blank, too dark, extremely blurry), leave extractedText empty and explain why in warning.
7. Never add emojis, commentary, or introductory phrases inside extractedText.`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            extractedText: { type: 'string' },
            detectedLanguage: { type: 'string' },
            hasUnclear: { type: 'boolean' },
            warning: { type: 'string' },
          },
          required: ['extractedText', 'detectedLanguage', 'hasUnclear'],
        },
      },
    });

    const parsed = safeParseJson<{
      extractedText?: string;
      detectedLanguage?: string;
      hasUnclear?: boolean;
      warning?: string;
    } | null>(interaction.output_text, null);

    if (!parsed || typeof parsed !== 'object') {
      res.status(502).json({ error: 'Could not extract text from this image. Please try a clearer, well-lit photo.' });
      return;
    }

    const extractedText = String(parsed.extractedText || '').trim();
    const hasUnclear = Boolean(parsed.hasUnclear) || extractedText.includes('[unclear]');
    const warning = String(parsed.warning || '').trim() || (
      !extractedText
        ? 'No readable text was detected. Try taking a brighter, sharper photo cropped closely around the text.'
        : hasUnclear
          ? 'Some words were unclear and marked as [unclear]. Please review and edit them if needed.'
          : ''
    );

    res.json({
      extractedText,
      detectedLanguage: String(parsed.detectedLanguage || 'Unknown').trim(),
      hasUnclear,
      warning: warning || undefined,
    });
  } catch (err) {
    handleGeminiError(res, err, 'Automatic text extraction failed. Please try a clearer photo.');
  }
});

// 6c. Strict Question & Answer Image Recognizer & Verifier
// Verifies & separates Question vs Answer ONLY when BOTH words "question" and "answer"
// are literally written in the recognized image text (case-insensitive word match).
app.post('/api/ai/parse-qa-image', aiRateLimiter, requireCredits('ocr-extract'), async (req, res) => {
  try {
    const { base64Data, mimeType = 'image/jpeg', fileName = 'qa-image' } = req.body ?? {};
    if (typeof base64Data !== 'string' || !base64Data.trim()) {
      res.status(400).json({ error: 'Please upload or paste a valid image (JPG, JPEG, PNG, or WEBP).' });
      return;
    }

    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const validMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(String(mimeType).toLowerCase())
      ? (String(mimeType).toLowerCase() === 'image/jpg' ? 'image/jpeg' : String(mimeType).toLowerCase())
      : 'image/jpeg';

    const imgSizeCheck = checkBase64BinaryLimit(cleanBase64);
    if (!imgSizeCheck.ok) {
      res.status(413).json({
        error: `Image payload is ${imgSizeCheck.binaryMb} MB, exceeding the ${imgSizeCheck.maxMb} MB inline limit.`,
      });
      return;
    }

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'image',
          mime_type: validMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: `Read ALL visible printed and handwritten text from "${String(fileName).slice(0, 120)}" verbatim in exact reading order. Also extract separate question/answer pairs ONLY if the literal English word "Question" (any capitalization, e.g. Question, QUESTION, Question:, Question 1) AND the literal English word "Answer" (any capitalization, e.g. Answer, ANSWER, Answer:, Answer 1) are both actually written in the image. Do NOT guess or infer missing labels like "Q:" or "A:" as the full word "Question" or "Answer".`,
        },
      ],
      system_instruction: `You are a strict verbatim OCR and Question/Answer separator.
Rules:
1. rawText MUST contain EVERY readable word from the image verbatim in the original language and script. Never invent words, never add emojis, never translate.
2. NEVER rewrite "Q." or "Q1:" into "Question" — keep the exact characters visible in the image inside rawText.
3. For pairs, split each labeled Question section and its matching Answer section cleanly without altering the user's wording (strip only the leading "Question:"/"Answer:" header label from each field).
4. If the image does NOT literally show both the full word "Question" and the full word "Answer", return an empty pairs array [].`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            rawText: { type: 'string' },
            detectedLanguage: { type: 'string' },
            pairs: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  answer: { type: 'string' },
                },
                required: ['question', 'answer'],
              },
            },
          },
          required: ['rawText', 'detectedLanguage', 'pairs'],
        },
      },
    });

    const parsed = safeParseJson<{
      rawText?: string;
      detectedLanguage?: string;
      pairs?: Array<{ question?: string; answer?: string }>;
    } | null>(interaction.output_text, null);

    if (!parsed || typeof parsed !== 'object') {
      res.status(502).json({ error: 'Could not read text from this image. Please try a clearer, well-lit photo.' });
      return;
    }

    const rawText = String(parsed.rawText || '').trim();
    // Deterministic server-side enforcement: verify ONLY if BOTH full words are written
    const hasQuestionWord = /\bquestions?\b/i.test(rawText);
    const hasAnswerWord = /\banswers?\b/i.test(rawText);
    const verified = Boolean(rawText && hasQuestionWord && hasAnswerWord);

    let pairs: Array<{ question: string; answer: string }> = [];
    if (verified && Array.isArray(parsed.pairs)) {
      pairs = parsed.pairs
        .map((p) => ({
          question: String(p?.question || '').trim(),
          answer: String(p?.answer || '').trim(),
        }))
        .filter((p) => p.question || p.answer);
    }

    const missingWords: string[] = [];
    if (!hasQuestionWord) missingWords.push('"Question"');
    if (!hasAnswerWord) missingWords.push('"Answer"');

    const message = verified
      ? `Verified! Both "Question" and "Answer" words were detected (${pairs.length} item${pairs.length === 1 ? '' : 's'} separated).`
      : !rawText
        ? 'No readable text was found in this image. Try a brighter, sharper photo.'
        : `Not verified: This option only verifies when both the word "Question" and the word "Answer" are written in the image. Missing: ${missingWords.join(' and ')}.`;

    res.json({
      rawText,
      detectedLanguage: String(parsed.detectedLanguage || 'Unknown').trim(),
      hasQuestionWord,
      hasAnswerWord,
      verified,
      pairs,
      message,
    });
  } catch (err) {
    handleGeminiError(res, err, 'Could not analyze Question & Answer image. Please try again.');
  }
});

// 7. Multilingual Translation
app.post('/api/ai/translate', aiRateLimiter, requireCredits('multilingual'), async (req, res) => {
  try {
    const { text, targetLanguage = 'hi', sourceLanguage = 'auto' } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Please enter learning text to translate.' });
      return;
    }
    const targetName = LANGUAGE_NAMES[String(targetLanguage)] || 'Hindi (Devanagari script)';
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Translate or convert the following educational explanation accurately from ${String(sourceLanguage)} to ${targetName}. Understand Romanized inputs (like Hinglish or Roman Kannada) and spelling variations effortlessly. Keep formulas, symbols, and numbers unchanged, and preserve a clear teaching tone.\n\n${text.trim().slice(0, 6000)}`,
      system_instruction: 'Return ONLY the translated educational text without extra preamble.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    const translated = interaction.output_text?.trim();
    if (!translated) {
      res.status(502).json({ error: 'Translation returned empty output.' });
      return;
    }
    res.json({ translated });
  } catch (err) {
    handleGeminiError(res, err, 'Translation failed. Please try again.');
  }
});

// 8. English Speaking Practice Coach
app.post('/api/ai/english-coach', aiRateLimiter, requireCredits('english-speaking'), async (req, res) => {
  try {
    const { mode = 'conversation', prompt = '', userText = '', gradeLevel = 8 } = req.body ?? {};
    if (typeof userText !== 'string' || !userText.trim()) {
      res.status(400).json({ error: 'Please speak or type your response first.' });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Mode: ${String(mode)}\nPrompt/Topic: ${String(prompt).slice(0, 400)}\nStudent response (Class ${clampedGrade}): ${userText.trim().slice(0, 2000)}`,
      system_instruction: 'You are an encouraging, upbeat English speaking and fluency coach. Evaluate grammar, vocabulary richness, naturalness, and give phonetic pronunciation hints for tricky words the student used. Provide a natural reply to continue the conversation with 1-2 friendly emojis (like 😊, ✨, 🎯, 🌟) in reply and feedback.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string' },
            grammarFeedback: { type: 'string' },
            correctedSentence: { type: 'string' },
            pronunciationTips: { type: 'array', items: { type: 'string' } },
            vocabularyUpgrade: { type: 'array', items: { type: 'string' } },
            fluencyScore: { type: 'integer' },
          },
          required: ['reply', 'grammarFeedback', 'correctedSentence', 'pronunciationTips', 'vocabularyUpgrade', 'fluencyScore'],
        },
      },
    });
    const parsed = safeParseJson(interaction.output_text, null);
    if (!parsed) {
      res.status(502).json({ error: 'Could not evaluate your English response. Please try again.' });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, 'English coach request failed. Please try again.');
  }
});

// 9. Coding Hint & Explanation
app.post('/api/ai/coding-hint', aiRateLimiter, requireCredits('coding-practice'), async (req, res) => {
  try {
    const { language = 'javascript', challenge = '', code = '', testSummary = '' } = req.body ?? {};
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Language: ${String(language)}\nChallenge: ${String(challenge).slice(0, 1200)}\nStudent Code:\n${String(code).slice(0, 4000)}\nTest Summary: ${String(testSummary).slice(0, 600)}\n\nGive a concise, encouraging hint pointing out what to fix next without giving away the entire solution.`,
      system_instruction: 'Teach programming concepts clearly with one small illustrative snippet or guiding question, plus 1-2 friendly emojis (like 💡, 🚀, 🧑‍💻) to keep the learner motivated.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    res.json({ hint: interaction.output_text?.trim() || 'Break the problem into smaller steps and test each input edge case.' });
  } catch (err) {
    handleGeminiError(res, err, 'Could not fetch coding hint right now.');
  }
});

// 10. Isolated Python Test Evaluator (no shell execution — structured grading)
app.post('/api/ai/python-check', aiRateLimiter, requireCredits('coding-practice'), async (req, res) => {
  try {
    const { code = '', tests = [], challenge = '' } = req.body ?? {};
    if (typeof code !== 'string' || !code.trim()) {
      res.status(400).json({ error: 'Write Python code before running tests.' });
      return;
    }
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Challenge: ${String(challenge).slice(0, 1200)}\nPython code:\n${code.slice(0, 5000)}\nTest cases:\n${JSON.stringify(tests).slice(0, 3000)}\n\nTrace the Python code carefully step-by-step and evaluate each test case strictly and accurately.`,
      system_instruction: 'You are a deterministic Python test tracer. Never execute arbitrary shell commands; mentally trace the provided Python function line by line for syntax errors and each test case input/expected output. Return accurate pass/fail results. In feedback, add 1-2 upbeat emojis (like ✅, 💡, 🚀) to encourage the student.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            syntaxError: { type: 'string' },
            results: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  input: { type: 'string' },
                  expected: { type: 'string' },
                  actual: { type: 'string' },
                  passed: { type: 'boolean' },
                },
                required: ['input', 'expected', 'actual', 'passed'],
              },
            },
            feedback: { type: 'string' },
          },
          required: ['syntaxError', 'results', 'feedback'],
        },
      },
    });
    const parsed = safeParseJson(interaction.output_text, null);
    if (!parsed) {
      res.status(502).json({ error: 'Unable to check Python code right now.' });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, 'Python test evaluation failed.');
  }
});

// ============================================================================
// GEMINI NOTEBOOK (NOTEBOOKLM-STYLE) API ROUTES
// ============================================================================

// N1. Extract & Summarize a Source (Text, PDF, Image OCR, URL, or Audio)
app.post('/api/notebook/extract-source', aiRateLimiter, requireCredits('notebook-source'), async (req, res) => {
  try {
    const {
      kind = 'text',
      title = '',
      content = '',
      url = '',
      base64Data = '',
      mimeType = '',
      language = 'en',
    } = req.body ?? {};

    const ai = getGeminiClient();
    let extractedTitle = String(title || '').trim().slice(0, 140);
    let extractedContent = '';

    if (kind === 'text' || kind === 'note' || kind === 'docx') {
      extractedContent = String(content || '').trim().slice(0, MAX_SOURCE_CHARS);
      if (extractedContent.length < 10) {
        res.status(400).json({ error: 'Please enter at least a short sentence of source text.' });
        return;
      }
      if (!extractedTitle) extractedTitle = extractedContent.split('\n')[0].slice(0, 60) || (kind === 'docx' ? 'Uploaded DOCX' : 'Pasted Note');
    } else if (kind === 'url') {
      const targetUrl = String(url || '').trim();
      if (!/^https?:\/\/\S+$/i.test(targetUrl)) {
        res.status(400).json({ error: 'Please enter a valid http:// or https:// URL.' });
        return;
      }
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Read the webpage at ${targetUrl}. Extract its title and main factual content cleanly in Markdown so it can be stored as a research source for a notebook. Keep facts, numbers, definitions, and sections intact.`,
        system_instruction: `Use url_context to inspect the provided link. Never invent facts that are not on the page. ${languageDirective(language)}`,
        tools: [{ type: 'url_context' }],
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      extractedContent = interaction.output_text?.trim() || '';
      if (!extractedContent) {
        res.status(502).json({ error: 'Could not read content from that URL. Try pasting the article text instead.' });
        return;
      }
      if (!extractedTitle) {
        try {
          extractedTitle = new URL(targetUrl).hostname.replace(/^www\./, '');
        } catch {
          extractedTitle = 'Web Source';
        }
      }
    } else if (kind === 'pdf') {
      const providedText = typeof content === 'string' ? content.trim() : '';
      if (providedText.length >= 20) {
        extractedContent = providedText.slice(0, MAX_SOURCE_CHARS);
        if (!extractedTitle) extractedTitle = 'Uploaded PDF';
      } else {
        const cleanBase64 = typeof base64Data === 'string' && base64Data.includes(',')
          ? base64Data.split(',')[1]
          : String(base64Data || '');
        if (!cleanBase64) {
          res.status(400).json({ error: 'Please select a valid PDF file.' });
          return;
        }
        const pdfCheck = checkBase64BinaryLimit(cleanBase64);
        if (!pdfCheck.ok) {
          res.status(413).json({
            error: `Direct PDF payload is ${pdfCheck.binaryMb} MB, exceeding the ${pdfCheck.maxMb} MB inline limit on ${HOSTING_PROFILE}. Use chunked client-side extraction, split the PDF, or paste the text manually.`,
          });
          return;
        }
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: [
            { type: 'document', mime_type: 'application/pdf', data: cleanBase64 },
            {
              type: 'text',
              text: `Extract the readable text, [Page N] markers, section headings, key data, and core definitions from this PDF ("${extractedTitle || 'Document'}") cleanly in structured text so it can be searched and cited in a notebook.`,
            },
          ],
          system_instruction: 'Transcribe accurately from the PDF. Preserve key terminology, [Page N] references, headings, and numbers.',
          generation_config: { thinking_level: 'minimal' },
          store: false,
        });
        extractedContent = interaction.output_text?.trim() || '';
        if (!extractedContent) {
          res.status(502).json({ error: 'Could not extract readable text from this PDF.' });
          return;
        }
        if (!extractedTitle) extractedTitle = 'Uploaded PDF';
      }
    } else if (kind === 'image') {
      const cleanBase64 = typeof base64Data === 'string' && base64Data.includes(',')
        ? base64Data.split(',')[1]
        : String(base64Data || '');
      if (!cleanBase64) {
        res.status(400).json({ error: 'Please upload a valid image file.' });
        return;
      }
      const imgCheck = checkBase64BinaryLimit(cleanBase64);
      if (!imgCheck.ok) {
        res.status(413).json({
          error: `Image payload is ${imgCheck.binaryMb} MB, exceeding the ${imgCheck.maxMb} MB inline limit on ${HOSTING_PROFILE}. Compress or resize the image before uploading.`,
        });
        return;
      }
      const validMime = ['image/jpeg', 'image/png', 'image/webp'].includes(mimeType) ? mimeType : 'image/jpeg';
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          { type: 'image', mime_type: validMime, data: cleanBase64 },
          {
            type: 'text',
            text: 'Perform exact verbatim OCR: transcribe EVERY visible printed word, handwritten word, heading, paragraph, numbered question, table cell, equation, label, and diagram detail from this image in exact reading order. Preserve the original language and script (English, Hindi, Kannada, Urdu, Marathi, Telugu, Tamil, or Hinglish). Do NOT translate or omit text.',
          },
        ],
        system_instruction: 'Transcribe verbatim in the EXACT original language and script shown in the image. Never translate or summarize. Preserve paragraph breaks, headings, math equations, and question numbering. Mark unreadable text with [unclear].',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      extractedContent = interaction.output_text?.trim() || '';
      if (!extractedContent) {
        res.status(502).json({ error: 'Could not extract text from this image.' });
        return;
      }
      if (!extractedTitle) extractedTitle = 'Image Source';
    } else if (kind === 'audio') {
      const cleanBase64 = typeof base64Data === 'string' && base64Data.includes(',')
        ? base64Data.split(',')[1]
        : String(base64Data || '');
      if (!cleanBase64) {
        res.status(400).json({ error: 'Please upload a valid audio file.' });
        return;
      }
      const audioCheck = checkBase64BinaryLimit(cleanBase64);
      if (!audioCheck.ok) {
        res.status(413).json({
          error: `Audio payload is ${audioCheck.binaryMb} MB, exceeding the ${audioCheck.maxMb} MB inline limit on ${HOSTING_PROFILE}. Trim/compress the recording to a smaller MP3/M4A clip or paste a transcript manually.`,
        });
        return;
      }
      const validAudioMime = ['audio/mp3', 'audio/mpeg', 'audio/wav', 'audio/webm', 'audio/ogg', 'audio/m4a', 'audio/mp4'].includes(mimeType)
        ? (mimeType === 'audio/mpeg' ? 'audio/mp3' : mimeType)
        : 'audio/mp3';
      const audioAi = getAudioGeminiClient();
      const tx = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          { type: 'audio', data: cleanBase64, mime_type: validAudioMime },
          { type: 'text', text: 'Transcribe this audio accurately with clear paragraph breaks.' },
        ],
        store: false,
      });
      extractedContent = tx.output_text?.trim() || '';
      if (!extractedContent) {
        res.status(502).json({ error: 'Could not transcribe this audio clip.' });
        return;
      }
      if (!extractedTitle) extractedTitle = 'Audio Transcript';
    } else {
      res.status(400).json({ error: 'Unsupported source type.' });
      return;
    }

    // Generate concise Source Guide summary & key topics across the whole document
    const guideRes = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Create a brief Source Guide for "${extractedTitle}".\n\nSOURCE CONTENT:\n${sampleRepresentativeText(extractedContent, 16_000)}`,
      system_instruction: `Return a JSON object with a 2-3 sentence encouraging summary (1 light emoji ok) and 4-6 concise key topic chips (2-4 words each). ${languageDirective(language)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            keyTopics: { type: 'array', items: { type: 'string' } },
          },
          required: ['summary', 'keyTopics'],
        },
      },
    });
    const guide = safeParseJson(guideRes.output_text, { summary: 'Source added and ready for grounded questions.', keyTopics: [] as string[] });

    res.json({
      title: extractedTitle,
      content: extractedContent.slice(0, MAX_SOURCE_CHARS),
      summary: guide.summary,
      keyTopics: Array.isArray(guide.keyTopics) ? guide.keyTopics.slice(0, 6) : [],
      truncated: extractedContent.length > MAX_SOURCE_CHARS,
    });
  } catch (err) {
    handleGeminiError(res, err, 'Could not process this source right now. Please try again.');
  }
});

// N2. Discover Web Sources via Google Search Grounding
app.post('/api/notebook/discover-sources', aiRateLimiter, requireCredits('notebook-discover'), async (req, res) => {
  try {
    const { query = '', language = 'en' } = req.body ?? {};
    const q = String(query || '').trim().slice(0, 300);
    if (q.length < 3) {
      res.status(400).json({ error: 'Enter a topic to discover sources.' });
      return;
    }
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Find up to 6 authoritative, educational web sources about: "${q}". Provide a brief overview summarizing what the sources cover.`,
      system_instruction: `Use Google Search grounding to return real, accurate, helpful sources for research notebooks. ${languageDirective(language)}`,
      tools: [{ type: 'google_search' }],
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const seen = new Set<string>();
    const discovered: Array<{ url: string; title: string }> = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                seen.add(ann.url);
                discovered.push({
                  url: ann.url,
                  title: ann.title || ann.url,
                });
              }
            }
          }
        }
      }
    }

    res.json({
      overview: interaction.output_text?.trim() || '',
      sources: discovered.slice(0, 8),
    });
  } catch (err) {
    handleGeminiError(res, err, 'Source discovery failed. Please try again.');
  }
});

// N3. Notebook Guide (Executive Summary + Suggested Starter Questions)
app.post('/api/notebook/guide', aiRateLimiter, requireCredits('notebook-guide'), async (req, res) => {
  try {
    const { sources = [], language = 'en' } = req.body ?? {};
    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: 'Add and select at least one source to generate a Notebook Guide.' });
      return;
    }
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Generate a Notebook Guide from these sources:\n\n${contextText}`,
      system_instruction: `Summarize strictly what the provided sources cover (3-4 crisp sentences with 1-2 friendly emojis) and write 4 insightful starter questions that can be answered directly from these sources. ${languageDirective(language)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            suggestedQuestions: { type: 'array', items: { type: 'string' } },
          },
          required: ['title', 'summary', 'suggestedQuestions'],
        },
      },
    });
    const parsed = safeParseJson(interaction.output_text, {
      title: 'Notebook Guide',
      summary: 'Your sources are loaded and ready for grounded Q&A! 📚',
      suggestedQuestions: [],
    });
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, 'Could not generate notebook guide.');
  }
});

// N4. Source-Grounded Notebook Chat with Clickable Inline Citations [1], [2]
app.post('/api/notebook/chat', aiRateLimiter, requireCredits('notebook-chat'), async (req, res) => {
  try {
    const {
      message = '',
      history = [],
      sources = [],
      style = 'default',
      customInstruction = '',
      language = 'en',
    } = req.body ?? {};

    const trimmedMsg = String(message || '').trim().slice(0, 4000);
    if (!trimmedMsg) {
      res.status(400).json({ error: 'Please ask a question about your sources.' });
      return;
    }

    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: 'Select at least one source in the Sources panel to ground your chat.' });
      return;
    }

    const styleMap: Record<string, string> = {
      default: 'Give a clear, thorough, balanced answer.',
      learning: 'Act as a Learning Guide: explain concepts step by step, connect ideas across sources, and end with 1 quick reflection question.',
      concise: 'Be crisp, brief, and bullet-focused.',
      detailed: 'Provide a rich, in-depth analytical response with clear headings and supporting quotes.',
    };

    const transcript = (Array.isArray(history) ? history.slice(-8) : [])
      .filter((h: { role?: string; content?: string }): h is { role?: string; content: string } => Boolean(h && typeof h.content === 'string'))
      .map((h) => `${h.role === 'assistant' ? 'Notebook' : 'User'}: ${h.content.slice(0, 1200)}`)
      .join('\n');

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `SOURCES:\n${contextText}\n\n${transcript ? `PREVIOUS CHAT:\n${transcript}\n\n` : ''}USER QUESTION: ${trimmedMsg}`,
      system_instruction: [
        'You are a Gemini Notebook research assistant. Answer STRICTLY using ONLY the numbered SOURCES provided above.',
        'If the sources do not contain the answer, clearly say so instead of guessing or pulling outside facts.',
        'Cite sources inline using bracketed numbers like [1] or [2] immediately after factual claims.',
        'Include a few natural, helpful emojis (📚, 💡, ✨, ✅, 🎯) so answers feel friendly and easy to scan.',
        styleMap[String(style)] || styleMap.default,
        customInstruction ? `User preference: ${String(customInstruction).slice(0, 400)}` : '',
        'In the JSON `citations` array, list each cited source number (1-indexed integer), its exact title, and a short verbatim excerpt quote (1-2 sentences) from that source supporting your answer.',
        'Also suggest 2-3 short followUpQuestions grounded in the sources in the SAME language/script as your answer.',
        'SOURCE-GROUNDED MULTILINGUAL RULE: Even if the uploaded sources are in English and the student writes in Hindi, Hinglish (Roman Hindi), Kannada, Roman Kannada, Urdu, Marathi, Telugu, Tamil, Bengali, Gujarati, Malayalam, or Punjabi, search the English sources, extract the exact facts, explain them naturally in the student\'s language, include inline [1]/[2] references, and never add unsupported facts.',
        languageDirective(language, trimmedMsg),
      ].filter(Boolean).join(' '),
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            answer: { type: 'string' },
            citations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  number: { type: 'integer' },
                  sourceTitle: { type: 'string' },
                  excerpt: { type: 'string' },
                },
                required: ['number', 'sourceTitle', 'excerpt'],
              },
            },
            followUpQuestions: { type: 'array', items: { type: 'string' } },
          },
          required: ['answer', 'citations', 'followUpQuestions'],
        },
      },
    });

    const parsed = safeParseJson<{
      answer: string;
      citations: Array<{ number: number; sourceTitle: string; excerpt: string }>;
      followUpQuestions: string[];
    }>(interaction.output_text, {
      answer: interaction.output_text?.trim() || 'I could not generate an answer from the selected sources.',
      citations: [],
      followUpQuestions: [],
    });

    // Attach sourceId back onto each citation for direct viewer jumps
    const enrichedCitations = (Array.isArray(parsed.citations) ? parsed.citations : []).map((c) => {
      const idx = Number(c.number) - 1;
      const src = cleanSources[idx];
      return {
        number: Number(c.number) || 1,
        sourceId: src?.id || '',
        sourceTitle: src?.title || c.sourceTitle || `Source ${c.number}`,
        excerpt: String(c.excerpt || ''),
      };
    });

    res.json({
      answer: parsed.answer,
      citations: enrichedCitations,
      followUpQuestions: Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions.slice(0, 3) : [],
    });
  } catch (err) {
    handleGeminiError(res, err, 'Grounded notebook chat failed. Please try again.');
  }
});

// N5. Studio Artifact Generators (Study Guide, Briefing Doc, FAQ, Timeline, Data Table, Mind Map, Flashcards, Quiz)
app.post('/api/notebook/studio', aiRateLimiter, requireCredits('notebook-studio'), async (req, res) => {
  try {
    const { type = 'study_guide', sources = [], customPrompt = '', language = 'en', count } = req.body ?? {};
    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: 'Select at least one source before generating a Studio output.' });
      return;
    }
    const extra = customPrompt ? `\nFocus request: ${String(customPrompt).slice(0, 300)}` : '';
    const ai = getGeminiClient();

    if (type === 'mind_map') {
      const branchCount = Math.max(1, Math.min(25, Math.round(Number(count) || 5)));
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Build a hierarchical interactive Mind Map strictly from these sources with exactly ${branchCount} main branch${branchCount === 1 ? '' : 'es'}:${extra}\n\n${contextText}`,
        system_instruction: `Return JSON with root title, exactly ${branchCount} main branch children, and 2-3 sub-node children under each branch. Keep labels concise (2-6 words) and include a short 1-sentence summary per node grounded in the sources. ${languageDirective(language, String(customPrompt || '').trim() || contextText.slice(0, 500))}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              summary: { type: 'string' },
              children: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    summary: { type: 'string' },
                    children: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          title: { type: 'string' },
                          summary: { type: 'string' },
                        },
                        required: ['title', 'summary'],
                      },
                    },
                  },
                  required: ['title', 'summary', 'children'],
                },
              },
            },
            required: ['title', 'summary', 'children'],
          },
        },
      });
      const data = safeParseJson<{ title: string; summary: string; children: unknown[] } | null>(interaction.output_text, null);
      if (!data) {
        res.status(502).json({ error: 'Could not generate mind map.' });
        return;
      }
      res.json({ title: `Mind Map: ${data.title}`, kind: 'mind_map', mindMap: data, content: data.summary || '' });
      return;
    }

    if (type === 'flashcards') {
      const cardCount = Math.max(1, Math.min(25, Math.round(Number(count) || 8)));
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Create exactly ${cardCount} high-yield study flashcards grounded strictly in these sources:${extra}\n\n${contextText}`,
        system_instruction: `Return JSON with a short title and cards array of {front, back} containing exactly ${cardCount} distinct flashcards. Make questions crisp and answers accurate with 1 helpful emoji on the back. ${languageDirective(language, String(customPrompt || '').trim() || contextText.slice(0, 500))}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              cards: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    front: { type: 'string' },
                    back: { type: 'string' },
                  },
                  required: ['front', 'back'],
                },
              },
            },
            required: ['title', 'cards'],
          },
        },
      });
      const data = safeParseJson<{ title?: string; cards?: Array<{ front: string; back: string }> } | null>(interaction.output_text, null);
      if (!data?.cards?.length) {
        res.status(502).json({ error: 'Could not generate flashcards.' });
        return;
      }
      const cards = data.cards.slice(0, cardCount);
      res.json({ title: data.title || 'Studio Flashcards', kind: 'flashcards', flashcards: cards, content: `${cards.length} flashcards created from your selected sources.` });
      return;
    }

    if (type === 'quiz') {
      const quizCount = Math.max(1, Math.min(25, Math.round(Number(count) || 6)));
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Create exactly ${quizCount} multiple-choice quiz questions grounded strictly in these sources:${extra}\n\n${contextText}`,
        system_instruction: `Generate exactly ${quizCount} distinct questions. Each question must have exactly 4 distinct options, an unambiguous correctAnswer matching one option verbatim (no emojis inside options or correctAnswer), and a clear explanation with 1 helpful emoji. ${languageDirective(language, String(customPrompt || '').trim() || contextText.slice(0, 500))}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctAnswer: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['question', 'options', 'correctAnswer', 'explanation'],
                },
              },
            },
            required: ['title', 'questions'],
          },
        },
      });
      const data = safeParseJson<{ title?: string; questions?: Array<{ question: string; options: string[]; correctAnswer: string; explanation: string }> } | null>(interaction.output_text, null);
      if (!data?.questions?.length) {
        res.status(502).json({ error: 'Could not generate quiz.' });
        return;
      }
      const questions = data.questions.slice(0, quizCount);
      res.json({ title: data.title || 'Studio Quiz', kind: 'quiz', quiz: questions, content: `${questions.length} quiz questions created from your sources.` });
      return;
    }

    if (type === 'data_table') {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Extract a clean, structured comparison/data table strictly from these sources:${extra}\n\n${contextText}`,
        system_instruction: `Return JSON with title, columns (3-5 short headers), and rows (array of string arrays matching columns length). ${languageDirective(language, String(customPrompt || '').trim() || contextText.slice(0, 500))}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              columns: { type: 'array', items: { type: 'string' } },
              rows: {
                type: 'array',
                items: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
            },
            required: ['title', 'columns', 'rows'],
          },
        },
      });
      const data = safeParseJson<{ title?: string; columns?: string[]; rows?: string[][] } | null>(interaction.output_text, null);
      if (!data?.columns?.length) {
        res.status(502).json({ error: 'Could not generate data table.' });
        return;
      }
      res.json({ title: data.title || 'Data Table', kind: 'data_table', tableData: data, content: `Structured table with ${data.columns.length} columns and ${data.rows?.length || 0} rows.` });
      return;
    }

    const markdownPrompts: Record<string, { title: string; prompt: string }> = {
      study_guide: {
        title: 'Study Guide',
        prompt: 'Create a comprehensive Study Guide in clean Markdown with: ## Short-Answer Quiz (5 questions), ## Answer Key, ## Essay / Discussion Questions (3 prompts), and ## Glossary of Key Terms. Use clear bullet points and a few friendly emojis.',
      },
      briefing_doc: {
        title: 'Briefing Doc',
        prompt: 'Create an executive Briefing Doc in clean Markdown with: ## Executive Summary, ## Core Themes & Findings, ## Key Facts & Evidence (with [1], [2] source references), and ## Strategic Takeaways. Add light tasteful emojis in headings.',
      },
      faq: {
        title: 'FAQ',
        prompt: 'Create a crisp Frequently Asked Questions (FAQ) document in clean Markdown with 7-8 essential Q&A pairs strictly answered from the sources, with light helpful emojis.',
      },
      timeline: {
        title: 'Timeline',
        prompt: 'Extract a chronological Timeline in clean Markdown listing dates/stages, key events/milestones, and people or concepts involved strictly from the sources. If explicit dates are absent, organize by logical sequence/phases.',
      },
    };

    const spec = markdownPrompts[String(type)] || markdownPrompts.study_guide;
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `${spec.prompt}${extra}\n\nSOURCES:\n${contextText}`,
      system_instruction: `Ground every statement strictly in the provided sources. ${languageDirective(language, String(customPrompt || '').trim() || contextText.slice(0, 500))}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const contentOut = interaction.output_text?.trim();
    if (!contentOut) {
      res.status(502).json({ error: `Could not generate ${spec.title}.` });
      return;
    }

    res.json({
      title: spec.title,
      kind: String(type),
      content: contentOut,
    });
  } catch (err) {
    handleGeminiError(res, err, 'Studio generation failed. Please try again.');
  }
});

// N6. Audio Overview — Real 2-Host Podcast Script + Dual-Speaker TTS WAV (gemini-3.8-flash-tts)
app.post('/api/notebook/audio-overview', aiRateLimiter, requireCredits('audio-overview'), async (req, res) => {
  try {
    const { sources = [], focusPrompt = '', length = 'short', language = 'en' } = req.body ?? {};
    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: 'Select at least one source before generating an Audio Overview.' });
      return;
    }

    const turnTarget = length === 'default' ? 12 : 8;
    const ai = getGeminiClient();

    // Step 1: Write engaging two-host Deep Dive screenplay grounded strictly in the sources
    const scriptRes = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Write an engaging, upbeat Deep Dive podcast script of exactly ${turnTarget} alternating turns between two hosts named Alex and Sam discussing these sources.${focusPrompt ? ` Focus specifically on: ${String(focusPrompt).slice(0, 300)}` : ''}\n\nSOURCES:\n${contextText}`,
      system_instruction: `Alex is an enthusiastic, warm lead host who guides the conversation. Sam is a curious, sharp co-host who unpacks nuances and asks great clarifying questions. Make the dialogue sound natural and conversational (each turn 2-3 concise spoken sentences, NO markdown symbols, NO emojis in spoken script lines). Stay strictly faithful to the sources. ${languageDirective(language, String(focusPrompt || '').trim() || contextText.slice(0, 500))}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            script: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  speaker: { type: 'string', enum: ['Alex', 'Sam'] },
                  text: { type: 'string' },
                },
                required: ['speaker', 'text'],
              },
            },
          },
          required: ['title', 'script'],
        },
      },
    });

    const parsed = safeParseJson<{ title: string; script: Array<{ speaker: 'Alex' | 'Sam'; text: string }> }>(
      scriptRes.output_text,
      { title: 'Deep Dive Audio Overview', script: [] }
    );

    if (!parsed.script?.length) {
      res.status(502).json({ error: 'Could not draft the podcast script from your sources.' });
      return;
    }

    // Step 2: Synthesize real dual-speaker WAV audio via gemini-3.8-flash-tts on v1beta
    let audioBase64 = '';
    let audioError = '';
    try {
      const audioAi = getAudioGeminiClient();
      const ttsInput = parsed.script.slice(0, 14).map((line) => ({
        type: 'text' as const,
        text: `${line.speaker}: ${line.text.trim()}`,
        annotations: [
          {
            type: 'speech_metadata' as const,
            speaker: line.speaker,
            style: line.speaker === 'Alex'
              ? 'Enthusiastic, bright, warm podcast host'
              : 'Curious, articulate, friendly podcast co-host',
          },
        ],
      }));

      const ttsRes = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: ttsInput,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: {
            speakers: [
              { speaker: 'Alex', voice: 'Puck' },
              { speaker: 'Sam', voice: 'Kore' },
            ],
          },
        },
        store: false,
      });

      if (ttsRes.output_audio?.data) {
        audioBase64 = ttsRes.output_audio.data;
      } else {
        audioError = 'Audio synthesis returned no audio data. You can read or play the transcript below.';
      }
    } catch (ttsErr) {
      const msg = ttsErr instanceof Error ? ttsErr.message : String(ttsErr);
      console.warn('TTS synthesis fallback:', msg);
      audioError = 'Voice audio synthesis is temporarily unavailable — your full 2-host transcript is ready below.';
    }

    res.json({
      title: parsed.title || 'Deep Dive Audio Overview',
      script: parsed.script,
      audioBase64,
      mimeType: 'audio/wav',
      audioError,
    });
  } catch (err) {
    handleGeminiError(res, err, 'Could not create Audio Overview right now. Please try again.');
  }
});

// N7. Interactive Audio Overview Q&A ("Join the conversation")
app.post('/api/notebook/audio-qa', aiRateLimiter, requireCredits('audio-qa'), async (req, res) => {
  try {
    const { question = '', sources = [], language = 'en' } = req.body ?? {};
    const q = String(question || '').trim().slice(0, 1000);
    if (!q) {
      res.status(400).json({ error: 'Ask the hosts a question first.' });
      return;
    }
    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: 'Select at least one source first.' });
      return;
    }
    const ai = getGeminiClient();
    const scriptRes = await ai.interactions.create({
      model: 'gemini-helium',
      input: `A listener just jumped in mid-podcast and asked: "${q}"\n\nWrite a quick, friendly 2-turn exchange (Alex answers directly from the sources, Sam adds one crisp takeaway). No markdown or emojis in spoken text.\n\nSOURCES:\n${contextText}`,
      system_instruction: `Answer strictly from the sources as podcast hosts Alex and Sam. ${languageDirective(language, q)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            script: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  speaker: { type: 'string', enum: ['Alex', 'Sam'] },
                  text: { type: 'string' },
                },
                required: ['speaker', 'text'],
              },
            },
          },
          required: ['script'],
        },
      },
    });
    const parsed = safeParseJson<{ script: Array<{ speaker: 'Alex' | 'Sam'; text: string }> }>(
      scriptRes.output_text,
      { script: [] }
    );

    let audioBase64 = '';
    if (parsed.script?.length) {
      try {
        const audioAi = getAudioGeminiClient();
        const ttsRes = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-tts',
          input: parsed.script.map((line) => ({
            type: 'text' as const,
            text: `${line.speaker}: ${line.text}`,
            annotations: [
              {
                type: 'speech_metadata' as const,
                speaker: line.speaker,
                style: line.speaker === 'Alex' ? 'Warm helpful podcast host' : 'Friendly co-host',
              },
            ],
          })),
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: {
              speakers: [
                { speaker: 'Alex', voice: 'Puck' },
                { speaker: 'Sam', voice: 'Kore' },
              ],
            },
          },
          store: false,
        });
        audioBase64 = ttsRes.output_audio?.data || '';
      } catch {
        // Return transcript cleanly if TTS temporarily fails
      }
    }

    res.json({ script: parsed.script, audioBase64, mimeType: 'audio/wav' });
  } catch (err) {
    handleGeminiError(res, err, 'Could not ask the hosts right now.');
  }
});

// Unknown API routes return clean JSON 404
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!IS_PROD) {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE) ||
      Boolean(process.env.APP_URL && process.env.APP_URL.includes('.run.app'));
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, ws: false } : {}),
      },
      appType: 'spa',
    });
    if (disableHmr) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) return next();
          const patched = result.code.replace(
            /const transport = normalizeModuleRunnerTransport\(\([\s\S]*?\}\)\(\)\);/,
            'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });'
          );
          res.set('Cache-Control', 'no-store').type('application/javascript').send(patched);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`STUDYVERSE server listening on http://localhost:${PORT}`);
  });
}

export { app };
export default app;

const IS_SERVERLESS = Boolean(
  process.env.VERCEL ||
  process.env.NETLIFY ||
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.FUNCTIONS_WORKER_RUNTIME
);

if (!IS_SERVERLESS) {
  startServer().catch((err) => {
    console.error('Failed to start STUDYVERSE server:', err);
    process.exit(1);
  });
}
