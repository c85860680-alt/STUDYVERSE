// server.ts
import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var IS_PROD = process.env.NODE_ENV === "production";
var firebaseProjectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "";
if (!firebaseProjectId) {
  const candidates = [
    path.resolve(__dirname, "firebase-applet-config.json"),
    path.resolve(process.cwd(), "firebase-applet-config.json")
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const raw = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
        if (typeof raw?.projectId === "string" && raw.projectId !== "remixed-project-id") {
          firebaseProjectId = raw.projectId;
          break;
        }
      }
    } catch {
    }
  }
}
var adminAppInitialized = false;
if (firebaseProjectId) {
  try {
    const adminApp = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
    getAuth(adminApp);
    adminAppInitialized = true;
  } catch (err) {
    console.warn("Firebase token verifier initialization skipped:", err instanceof Error ? err.message : String(err));
  }
}
var BOOTSTRAPPED_ADMIN_EMAIL = "c85860680@gmail.com";
function getAdminAllowlist() {
  const set = /* @__PURE__ */ new Set([BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()]);
  const envAdmins = process.env.ADMIN_EMAILS || "";
  for (const email of envAdmins.split(",")) {
    const trimmed = email.trim().toLowerCase();
    if (trimmed) set.add(trimmed);
  }
  return set;
}
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error("AI service is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.");
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
var cachedAudioAi = null;
var cachedAudioKey = "";
function getAudioGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error("AI service is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.");
    err.statusCode = 503;
    throw err;
  }
  if (!cachedAudioAi || cachedAudioKey !== apiKey) {
    cachedAudioKey = apiKey;
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
  }
  return cachedAudioAi;
}
function buildGroundedContext(sources) {
  const list = Array.isArray(sources) ? sources : [];
  const cleanSources = [];
  for (const s of list.slice(0, 20)) {
    if (s && typeof s === "object" && typeof s.content === "string") {
      const item = s;
      const content = item.content.trim().slice(0, 12e3);
      if (!content) continue;
      cleanSources.push({
        id: String(item.id || `src-${cleanSources.length + 1}`),
        title: String(item.title || `Source ${cleanSources.length + 1}`).slice(0, 140),
        type: String(item.type || "text"),
        content
      });
    }
  }
  const contextText = cleanSources.map((s, idx) => `[SOURCE ${idx + 1}] Title: ${s.title}
${s.content}`).join("\n\n---\n\n").slice(0, 6e4);
  return { contextText, cleanSources };
}
var rateBuckets = /* @__PURE__ */ new Map();
var RATE_WINDOW_MS = 6e4;
var RATE_MAX_REQUESTS = 40;
function aiRateLimiter(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const timestamps = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    res.status(429).json({ error: "Too many AI requests. Please wait a moment and try again." });
    return;
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  next();
}
async function verifyBearerToken(req) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token || !adminAppInitialized) return null;
  try {
    const decoded = await getAuth().verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: (decoded.email || "").toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      name: typeof decoded.name === "string" ? decoded.name : void 0
    };
  } catch {
    return null;
  }
}
async function requireVerifiedAdmin(req, res, next) {
  const user = await verifyBearerToken(req);
  if (!user) {
    res.status(401).json({ error: "Sign in with a verified account to access admin resources." });
    return;
  }
  const allowlist = getAdminAllowlist();
  if (!user.emailVerified || !allowlist.has(user.email)) {
    res.status(403).json({ error: "Forbidden: verified administrator privileges required." });
    return;
  }
  req.verifiedUser = user;
  next();
}
function handleGeminiError(res, err, fallbackMessage) {
  const msg = err instanceof Error ? err.message : String(err);
  const customStatus = err?.statusCode || err?.status;
  if (customStatus === 503) {
    res.status(503).json({ error: msg });
    return;
  }
  if (msg.includes("RESOURCE_EXHAUSTED") || customStatus === 429) {
    res.status(429).json({ error: "AI quota reached for the moment. Please retry shortly or check your API quota in Settings > Secrets." });
    return;
  }
  if (msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID") || customStatus === 403) {
    res.status(502).json({ error: "Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets." });
    return;
  }
  console.error("Gemini API error:", msg);
  res.status(502).json({ error: fallbackMessage });
}
function languageDirective(language) {
  if (language === "hi") return "Respond clearly in Hindi (Devanagari script), keeping standard mathematical symbols and technical terms readable.";
  if (language === "kn") return "Respond clearly in Kannada (Kannada script), keeping standard mathematical symbols and technical terms readable.";
  return "Respond clearly in natural, approachable English.";
}
function safeParseJson(raw, fallback) {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (match?.[1]) {
      try {
        return JSON.parse(match[1].trim());
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}
var app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)");
  next();
});
app.use((req, _res, next) => {
  if (req.url.startsWith("/.netlify/functions/api")) {
    const stripped = req.url.slice("/.netlify/functions/api".length);
    req.url = stripped.startsWith("/") ? `/api${stripped}` : `/api/${stripped}`;
  }
  next();
});
app.use(express.json({ limit: "15mb" }));
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    authVerificationReady: adminAppInitialized
  });
});
app.get("/api/admin/overview", requireVerifiedAdmin, (req, res) => {
  res.json({
    verified: true,
    adminEmail: req.verifiedUser?.email,
    adminUid: req.verifiedUser?.uid,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    firebaseProjectId: firebaseProjectId || null,
    checkedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
});
app.get("/api/auth/role", async (req, res) => {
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
    isServerAdmin
  });
});
app.post("/api/ai/tutor", aiRateLimiter, async (req, res) => {
  try {
    const { message, history = [], gradeLevel = 8, subject = "General", language = "en", mode = "tutor" } = req.body ?? {};
    if (typeof message !== "string" || !message.trim()) {
      res.status(400).json({ error: "Please enter a question to ask your tutor." });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const trimmedMessage = message.trim().slice(0, 4e3);
    const trimmedHistory = Array.isArray(history) ? history.slice(-10) : [];
    const ai = getGeminiClient();
    const systemInstruction = [
      `You are STUDYVERSE AI Tutor, a warm, upbeat, encouraging, and rigorous teacher for a Class ${clampedGrade} student.`,
      `Subject focus: ${String(subject).slice(0, 80)}.`,
      `Always tailor vocabulary, analogies, and mathematical depth to Class ${clampedGrade}.`,
      mode === "voice" ? "Keep your answer concise, conversational, and easy to listen to aloud (no heavy ASCII tables or dense markdown symbols; short clear sentences, 1-2 light friendly emojis max)." : "Break explanations into clear step-by-step reasoning so the student learns HOW to solve it, not just the final answer. Sprinkle a few positive, relevant educational emojis (like \u{1F4DA}, \u2728, \u{1F4A1}, \u2705, \u{1F3AF}, \u{1F680}) naturally to make answers lively and easy to scan without overdoing it. End with 1 short follow-up question to check understanding.",
      languageDirective(language)
    ].join(" ");
    const transcript = trimmedHistory.filter((h) => Boolean(h && typeof h.content === "string")).map((h) => `${h.role === "assistant" ? "Tutor" : "Student"}: ${h.content.slice(0, 1500)}`).join("\n");
    const promptInput = transcript ? `Previous conversation:
${transcript}

Student: ${trimmedMessage}` : trimmedMessage;
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: promptInput,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: "minimal" },
      store: false
    });
    const reply = interaction.output_text?.trim();
    if (!reply) {
      res.status(502).json({ error: "The tutor returned an empty response. Please try asking again." });
      return;
    }
    res.json({ reply });
  } catch (err) {
    handleGeminiError(res, err, "Could not reach the AI Tutor right now. Please try again.");
  }
});
app.post("/api/ai/notes-to-quiz", aiRateLimiter, async (req, res) => {
  try {
    const { notes, difficulty = "medium", questionCount = 6, types = ["mcq", "true_false", "short_answer"], gradeLevel = 8, language = "en" } = req.body ?? {};
    if (typeof notes !== "string" || notes.trim().length < 20) {
      res.status(400).json({ error: "Please paste at least a short paragraph of study notes (20+ characters)." });
      return;
    }
    const count = Math.min(12, Math.max(3, Number(questionCount) || 6));
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const allowedTypes = Array.isArray(types) && types.length > 0 ? types.filter((t) => ["mcq", "true_false", "short_answer"].includes(t)) : ["mcq", "true_false", "short_answer"];
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Create exactly ${count} ${String(difficulty)} difficulty quiz questions for a Class ${clampedGrade} student from these study notes. Include only these question types: ${allowedTypes.join(", ")}.

NOTES:
${notes.trim().slice(0, 12e3)}`,
      system_instruction: `You are an upbeat, expert educational assessment designer. Produce accurate questions grounded strictly in the provided notes, with clear step-by-step explanations containing 1 helpful emoji each (like \u{1F4A1}, \u2705, \u{1F4DA}) \u2014 do NOT put emojis inside option strings or true/false values so exact grading stays reliable. For mcq provide exactly 4 options. For true_false provide ["True", "False"]. For short_answer provide an empty options array [] and a concise model answer in correctAnswer. ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            questions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  type: { type: "string", enum: ["mcq", "true_false", "short_answer"] },
                  question: { type: "string" },
                  options: { type: "array", items: { type: "string" } },
                  correctAnswer: { type: "string" },
                  explanation: { type: "string" }
                },
                required: ["type", "question", "options", "correctAnswer", "explanation"]
              }
            }
          },
          required: ["title", "questions"]
        }
      }
    });
    const parsed = safeParseJson(interaction.output_text, { title: "Generated Quiz", questions: [] });
    if (!parsed.questions?.length) {
      res.status(502).json({ error: "Could not generate quiz questions from those notes. Please try adding more detail." });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, "Failed to generate quiz from notes. Please try again.");
  }
});
app.post("/api/ai/pdf-analyze", aiRateLimiter, async (req, res) => {
  try {
    const { base64Data, fileName = "document.pdf", gradeLevel = 8, language = "en" } = req.body ?? {};
    if (typeof base64Data !== "string" || !base64Data.trim()) {
      res.status(400).json({ error: "Please upload a valid PDF file." });
      return;
    }
    const cleanBase64 = base64Data.includes(",") ? base64Data.split(",")[1] : base64Data;
    if (cleanBase64.length > 1e7) {
      res.status(400).json({ error: "PDF file is too large (max ~7 MB)." });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: [
        {
          type: "document",
          mime_type: "application/pdf",
          data: cleanBase64
        },
        {
          type: "text",
          text: `Analyze this PDF ("${String(fileName).slice(0, 120)}") for a Class ${clampedGrade} student. Extract the key text overview, summarize the main chapters or sections, list core terms/formulas, and generate 5 practice questions with answers and explanations.`
        }
      ],
      system_instruction: `Extract factual content directly from the uploaded PDF. Never fabricate chapters that are not in the document. Use a friendly, encouraging tone with a few tasteful educational emojis (like \u{1F4C4}, \u2728, \u{1F4A1}, \u{1F3AF}) in the summary, keyPoints, and question explanations. Keep extractedExcerpt accurate and literal. ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            extractedExcerpt: { type: "string" },
            summary: { type: "string" },
            keyPoints: { type: "array", items: { type: "string" } },
            questions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  question: { type: "string" },
                  answer: { type: "string" },
                  explanation: { type: "string" }
                },
                required: ["question", "answer", "explanation"]
              }
            }
          },
          required: ["title", "extractedExcerpt", "summary", "keyPoints", "questions"]
        }
      }
    });
    const parsed = safeParseJson(interaction.output_text, null);
    if (!parsed) {
      res.status(502).json({ error: "Unable to parse the PDF summary. Please try another document." });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, "PDF analysis failed. Ensure the file is a readable PDF and try again.");
  }
});
app.post("/api/ai/exam-generate", aiRateLimiter, async (req, res) => {
  try {
    const { gradeLevel = 10, subject = "Mathematics", topic = "General Revision", questionCount = 8, difficulty = "medium", language = "en" } = req.body ?? {};
    const count = Math.min(15, Math.max(4, Number(questionCount) || 8));
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 10));
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Generate a structured Class ${clampedGrade} ${String(subject).slice(0, 80)} mock exam focused on "${String(topic).slice(0, 120)}" with exactly ${count} multiple-choice questions at ${String(difficulty)} difficulty.`,
      system_instruction: `Every question must have exactly 4 distinct options, one unambiguous correctAnswer that matches one of the options verbatim (no emojis in options or correctAnswer), and a clear, encouraging explanation showing the reasoning steps with 1 helpful emoji (e.g., \u{1F4A1}, \u2705, \u{1F3AF}). ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            examTitle: { type: "string" },
            questions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  question: { type: "string" },
                  options: { type: "array", items: { type: "string" } },
                  correctAnswer: { type: "string" },
                  explanation: { type: "string" },
                  topicTag: { type: "string" }
                },
                required: ["question", "options", "correctAnswer", "explanation", "topicTag"]
              }
            }
          },
          required: ["examTitle", "questions"]
        }
      }
    });
    const parsed = safeParseJson(interaction.output_text, { examTitle: "Mock Exam", questions: [] });
    if (!parsed.questions?.length) {
      res.status(502).json({ error: "Could not generate exam questions. Please try again." });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, "Failed to build your mock exam. Please try again.");
  }
});
app.post("/api/ai/answer-check", aiRateLimiter, async (req, res) => {
  try {
    const { question, studentAnswer, subject = "General", gradeLevel = 8, language = "en" } = req.body ?? {};
    if (typeof question !== "string" || !question.trim() || typeof studentAnswer !== "string" || !studentAnswer.trim()) {
      res.status(400).json({ error: "Please provide both the question and your answer." });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Subject: ${String(subject).slice(0, 80)} (Class ${clampedGrade})
Question: ${question.trim().slice(0, 2e3)}
Student Answer: ${studentAnswer.trim().slice(0, 4e3)}

Evaluate the student answer thoroughly.`,
      system_instruction: `You are a fair, positive, supportive Class ${clampedGrade} teacher grading a student response. Give an honest score (0-100), verdict (Correct, Partially Correct, or Needs Revision), identify exact mistakes or missing concepts, provide an improved model answer, and give 2-3 actionable tips. Add friendly educational emojis (like \u{1F31F}, \u2705, \u{1F4A1}, \u{1F680}) inside strengths, improvements, and modelAnswer to motivate the learner. ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            score: { type: "integer" },
            verdict: { type: "string", enum: ["Correct", "Partially Correct", "Needs Revision"] },
            strengths: { type: "array", items: { type: "string" } },
            mistakes: { type: "array", items: { type: "string" } },
            improvements: { type: "array", items: { type: "string" } },
            modelAnswer: { type: "string" }
          },
          required: ["score", "verdict", "strengths", "mistakes", "improvements", "modelAnswer"]
        }
      }
    });
    const parsed = safeParseJson(interaction.output_text, null);
    if (!parsed) {
      res.status(502).json({ error: "Could not evaluate the answer. Please try again." });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, "Answer evaluation failed. Please try again.");
  }
});
app.post("/api/ai/ocr-handwriting", aiRateLimiter, async (req, res) => {
  try {
    const { base64Data, mimeType = "image/jpeg", gradeLevel = 8, language = "en" } = req.body ?? {};
    if (typeof base64Data !== "string" || !base64Data.trim()) {
      res.status(400).json({ error: "Please upload a photo of your handwritten notes." });
      return;
    }
    const cleanBase64 = base64Data.includes(",") ? base64Data.split(",")[1] : base64Data;
    const validMime = ["image/jpeg", "image/png", "image/webp"].includes(mimeType) ? mimeType : "image/jpeg";
    if (cleanBase64.length > 1e7) {
      res.status(400).json({ error: "Image is too large (max ~7 MB)." });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: [
        {
          type: "image",
          mime_type: validMime,
          data: cleanBase64
        },
        {
          type: "text",
          text: `Carefully transcribe all handwritten text, equations, and headings from this image. Then organize the content into clean structured study notes and create 4 practice quiz questions suitable for a Class ${clampedGrade} student.`
        }
      ],
      system_instruction: `Be faithful to what is visibly written in the image in extractedText (no emojis there). If any word is unclear, mark it with [unclear]. Add a few helpful emojis (like \u{1F4DD}, \u{1F4A1}, \u2728) inside structuredNotes and quiz answers to make revision friendly. ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            extractedText: { type: "string" },
            structuredNotes: { type: "string" },
            keyTerms: { type: "array", items: { type: "string" } },
            quizQuestions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  question: { type: "string" },
                  answer: { type: "string" }
                },
                required: ["question", "answer"]
              }
            }
          },
          required: ["extractedText", "structuredNotes", "keyTerms", "quizQuestions"]
        }
      }
    });
    const parsed = safeParseJson(interaction.output_text, null);
    if (!parsed) {
      res.status(502).json({ error: "Could not read handwriting from this image. Try a clearer, well-lit photo." });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, "Handwriting recognition failed. Please try again.");
  }
});
app.post("/api/ai/translate", aiRateLimiter, async (req, res) => {
  try {
    const { text, targetLanguage = "hi", sourceLanguage = "auto" } = req.body ?? {};
    if (typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "Please enter learning text to translate." });
      return;
    }
    const langMap = {
      en: "English",
      hi: "Hindi (Devanagari script)",
      kn: "Kannada (Kannada script)"
    };
    const targetName = langMap[String(targetLanguage)] || "Hindi";
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Translate the following educational explanation accurately from ${String(sourceLanguage)} to ${targetName}. Keep formulas, symbols, and numbers unchanged, and preserve a clear teaching tone.

${text.trim().slice(0, 6e3)}`,
      system_instruction: "Return ONLY the translated educational text without extra preamble.",
      generation_config: { thinking_level: "minimal" },
      store: false
    });
    const translated = interaction.output_text?.trim();
    if (!translated) {
      res.status(502).json({ error: "Translation returned empty output." });
      return;
    }
    res.json({ translated });
  } catch (err) {
    handleGeminiError(res, err, "Translation failed. Please try again.");
  }
});
app.post("/api/ai/english-coach", aiRateLimiter, async (req, res) => {
  try {
    const { mode = "conversation", prompt = "", userText = "", gradeLevel = 8 } = req.body ?? {};
    if (typeof userText !== "string" || !userText.trim()) {
      res.status(400).json({ error: "Please speak or type your response first." });
      return;
    }
    const clampedGrade = Math.min(12, Math.max(1, Number(gradeLevel) || 8));
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Mode: ${String(mode)}
Prompt/Topic: ${String(prompt).slice(0, 400)}
Student response (Class ${clampedGrade}): ${userText.trim().slice(0, 2e3)}`,
      system_instruction: "You are an encouraging, upbeat English speaking and fluency coach. Evaluate grammar, vocabulary richness, naturalness, and give phonetic pronunciation hints for tricky words the student used. Provide a natural reply to continue the conversation with 1-2 friendly emojis (like \u{1F60A}, \u2728, \u{1F3AF}, \u{1F31F}) in reply and feedback.",
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            reply: { type: "string" },
            grammarFeedback: { type: "string" },
            correctedSentence: { type: "string" },
            pronunciationTips: { type: "array", items: { type: "string" } },
            vocabularyUpgrade: { type: "array", items: { type: "string" } },
            fluencyScore: { type: "integer" }
          },
          required: ["reply", "grammarFeedback", "correctedSentence", "pronunciationTips", "vocabularyUpgrade", "fluencyScore"]
        }
      }
    });
    const parsed = safeParseJson(interaction.output_text, null);
    if (!parsed) {
      res.status(502).json({ error: "Could not evaluate your English response. Please try again." });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, "English coach request failed. Please try again.");
  }
});
app.post("/api/ai/coding-hint", aiRateLimiter, async (req, res) => {
  try {
    const { language = "javascript", challenge = "", code = "", testSummary = "" } = req.body ?? {};
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Language: ${String(language)}
Challenge: ${String(challenge).slice(0, 1200)}
Student Code:
${String(code).slice(0, 4e3)}
Test Summary: ${String(testSummary).slice(0, 600)}

Give a concise, encouraging hint pointing out what to fix next without giving away the entire solution.`,
      system_instruction: "Teach programming concepts clearly with one small illustrative snippet or guiding question, plus 1-2 friendly emojis (like \u{1F4A1}, \u{1F680}, \u{1F9D1}\u200D\u{1F4BB}) to keep the learner motivated.",
      generation_config: { thinking_level: "minimal" },
      store: false
    });
    res.json({ hint: interaction.output_text?.trim() || "Break the problem into smaller steps and test each input edge case." });
  } catch (err) {
    handleGeminiError(res, err, "Could not fetch coding hint right now.");
  }
});
app.post("/api/ai/python-check", aiRateLimiter, async (req, res) => {
  try {
    const { code = "", tests = [], challenge = "" } = req.body ?? {};
    if (typeof code !== "string" || !code.trim()) {
      res.status(400).json({ error: "Write Python code before running tests." });
      return;
    }
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Challenge: ${String(challenge).slice(0, 1200)}
Python code:
${code.slice(0, 5e3)}
Test cases:
${JSON.stringify(tests).slice(0, 3e3)}

Trace the Python code carefully step-by-step and evaluate each test case strictly and accurately.`,
      system_instruction: "You are a deterministic Python test tracer. Never execute arbitrary shell commands; mentally trace the provided Python function line by line for syntax errors and each test case input/expected output. Return accurate pass/fail results. In feedback, add 1-2 upbeat emojis (like \u2705, \u{1F4A1}, \u{1F680}) to encourage the student.",
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            syntaxError: { type: "string" },
            results: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  input: { type: "string" },
                  expected: { type: "string" },
                  actual: { type: "string" },
                  passed: { type: "boolean" }
                },
                required: ["input", "expected", "actual", "passed"]
              }
            },
            feedback: { type: "string" }
          },
          required: ["syntaxError", "results", "feedback"]
        }
      }
    });
    const parsed = safeParseJson(interaction.output_text, null);
    if (!parsed) {
      res.status(502).json({ error: "Unable to check Python code right now." });
      return;
    }
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, "Python test evaluation failed.");
  }
});
app.post("/api/notebook/extract-source", aiRateLimiter, async (req, res) => {
  try {
    const {
      kind = "text",
      title = "",
      content = "",
      url = "",
      base64Data = "",
      mimeType = "",
      language = "en"
    } = req.body ?? {};
    const ai = getGeminiClient();
    let extractedTitle = String(title || "").trim().slice(0, 140);
    let extractedContent = "";
    if (kind === "text" || kind === "note") {
      extractedContent = String(content || "").trim().slice(0, 4e4);
      if (extractedContent.length < 10) {
        res.status(400).json({ error: "Please enter at least a short sentence of source text." });
        return;
      }
      if (!extractedTitle) extractedTitle = extractedContent.split("\n")[0].slice(0, 60) || "Pasted Note";
    } else if (kind === "url") {
      const targetUrl = String(url || "").trim();
      if (!/^https?:\/\/\S+$/i.test(targetUrl)) {
        res.status(400).json({ error: "Please enter a valid http:// or https:// URL." });
        return;
      }
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: `Read the webpage at ${targetUrl}. Extract its title and main factual content cleanly in Markdown so it can be stored as a research source for a notebook. Keep facts, numbers, definitions, and sections intact.`,
        system_instruction: `Use url_context to inspect the provided link. Never invent facts that are not on the page. ${languageDirective(language)}`,
        tools: [{ type: "url_context" }],
        generation_config: { thinking_level: "minimal" },
        store: false
      });
      extractedContent = interaction.output_text?.trim() || "";
      if (!extractedContent) {
        res.status(502).json({ error: "Could not read content from that URL. Try pasting the article text instead." });
        return;
      }
      if (!extractedTitle) {
        try {
          extractedTitle = new URL(targetUrl).hostname.replace(/^www\./, "");
        } catch {
          extractedTitle = "Web Source";
        }
      }
    } else if (kind === "pdf") {
      const cleanBase64 = typeof base64Data === "string" && base64Data.includes(",") ? base64Data.split(",")[1] : String(base64Data || "");
      if (!cleanBase64) {
        res.status(400).json({ error: "Please select a valid PDF file." });
        return;
      }
      if (cleanBase64.length > 1e7) {
        res.status(400).json({ error: "PDF is too large (max ~7 MB)." });
        return;
      }
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: [
          { type: "document", mime_type: "application/pdf", data: cleanBase64 },
          {
            type: "text",
            text: `Extract the readable text, section headings, key data, and core definitions from this PDF ("${extractedTitle || "Document"}") cleanly in structured text so it can be searched and cited in a notebook.`
          }
        ],
        system_instruction: "Transcribe accurately from the PDF. Preserve key terminology, headings, and numbers.",
        generation_config: { thinking_level: "minimal" },
        store: false
      });
      extractedContent = interaction.output_text?.trim() || "";
      if (!extractedContent) {
        res.status(502).json({ error: "Could not extract readable text from this PDF." });
        return;
      }
      if (!extractedTitle) extractedTitle = "Uploaded PDF";
    } else if (kind === "image") {
      const cleanBase64 = typeof base64Data === "string" && base64Data.includes(",") ? base64Data.split(",")[1] : String(base64Data || "");
      if (!cleanBase64) {
        res.status(400).json({ error: "Please upload a valid image file." });
        return;
      }
      const validMime = ["image/jpeg", "image/png", "image/webp"].includes(mimeType) ? mimeType : "image/jpeg";
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: [
          { type: "image", mime_type: validMime, data: cleanBase64 },
          {
            type: "text",
            text: "Transcribe all visible text, headings, labels, equations, and key diagram details from this image accurately for use as a notebook source."
          }
        ],
        system_instruction: "Be faithful to what is visibly present. Mark unreadable text with [unclear].",
        generation_config: { thinking_level: "minimal" },
        store: false
      });
      extractedContent = interaction.output_text?.trim() || "";
      if (!extractedContent) {
        res.status(502).json({ error: "Could not extract text from this image." });
        return;
      }
      if (!extractedTitle) extractedTitle = "Image Source";
    } else if (kind === "audio") {
      const cleanBase64 = typeof base64Data === "string" && base64Data.includes(",") ? base64Data.split(",")[1] : String(base64Data || "");
      if (!cleanBase64) {
        res.status(400).json({ error: "Please upload a valid audio file." });
        return;
      }
      const validAudioMime = ["audio/mp3", "audio/mpeg", "audio/wav", "audio/webm", "audio/ogg", "audio/m4a", "audio/mp4"].includes(mimeType) ? mimeType === "audio/mpeg" ? "audio/mp3" : mimeType : "audio/mp3";
      const audioAi = getAudioGeminiClient();
      const tx = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          { type: "audio", data: cleanBase64, mime_type: validAudioMime },
          { type: "text", text: "Transcribe this audio accurately with clear paragraph breaks." }
        ],
        store: false
      });
      extractedContent = tx.output_text?.trim() || "";
      if (!extractedContent) {
        res.status(502).json({ error: "Could not transcribe this audio clip." });
        return;
      }
      if (!extractedTitle) extractedTitle = "Audio Transcript";
    } else {
      res.status(400).json({ error: "Unsupported source type." });
      return;
    }
    const guideRes = await ai.interactions.create({
      model: "gemini-helium",
      input: `Create a brief Source Guide for "${extractedTitle}".

SOURCE CONTENT:
${extractedContent.slice(0, 12e3)}`,
      system_instruction: `Return a JSON object with a 2-3 sentence encouraging summary (1 light emoji ok) and 4-6 concise key topic chips (2-4 words each). ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            summary: { type: "string" },
            keyTopics: { type: "array", items: { type: "string" } }
          },
          required: ["summary", "keyTopics"]
        }
      }
    });
    const guide = safeParseJson(guideRes.output_text, { summary: "Source added and ready for grounded questions.", keyTopics: [] });
    res.json({
      title: extractedTitle,
      content: extractedContent.slice(0, 4e4),
      summary: guide.summary,
      keyTopics: Array.isArray(guide.keyTopics) ? guide.keyTopics.slice(0, 6) : []
    });
  } catch (err) {
    handleGeminiError(res, err, "Could not process this source right now. Please try again.");
  }
});
app.post("/api/notebook/discover-sources", aiRateLimiter, async (req, res) => {
  try {
    const { query = "", language = "en" } = req.body ?? {};
    const q = String(query || "").trim().slice(0, 300);
    if (q.length < 3) {
      res.status(400).json({ error: "Enter a topic to discover sources." });
      return;
    }
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Find up to 6 authoritative, educational web sources about: "${q}". Provide a brief overview summarizing what the sources cover.`,
      system_instruction: `Use Google Search grounding to return real, accurate, helpful sources for research notebooks. ${languageDirective(language)}`,
      tools: [{ type: "google_search" }],
      generation_config: { thinking_level: "minimal" },
      store: false
    });
    const seen = /* @__PURE__ */ new Set();
    const discovered = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === "model_output") {
        for (const block of step.content ?? []) {
          if (block.type === "text") {
            for (const ann of block.annotations ?? []) {
              if (ann.type === "url_citation" && ann.url && !seen.has(ann.url)) {
                seen.add(ann.url);
                discovered.push({
                  url: ann.url,
                  title: ann.title || ann.url
                });
              }
            }
          }
        }
      }
    }
    res.json({
      overview: interaction.output_text?.trim() || "",
      sources: discovered.slice(0, 8)
    });
  } catch (err) {
    handleGeminiError(res, err, "Source discovery failed. Please try again.");
  }
});
app.post("/api/notebook/guide", aiRateLimiter, async (req, res) => {
  try {
    const { sources = [], language = "en" } = req.body ?? {};
    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: "Add and select at least one source to generate a Notebook Guide." });
      return;
    }
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Generate a Notebook Guide from these sources:

${contextText}`,
      system_instruction: `Summarize strictly what the provided sources cover (3-4 crisp sentences with 1-2 friendly emojis) and write 4 insightful starter questions that can be answered directly from these sources. ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            summary: { type: "string" },
            suggestedQuestions: { type: "array", items: { type: "string" } }
          },
          required: ["title", "summary", "suggestedQuestions"]
        }
      }
    });
    const parsed = safeParseJson(interaction.output_text, {
      title: "Notebook Guide",
      summary: "Your sources are loaded and ready for grounded Q&A! \u{1F4DA}",
      suggestedQuestions: []
    });
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err, "Could not generate notebook guide.");
  }
});
app.post("/api/notebook/chat", aiRateLimiter, async (req, res) => {
  try {
    const {
      message = "",
      history = [],
      sources = [],
      style = "default",
      customInstruction = "",
      language = "en"
    } = req.body ?? {};
    const trimmedMsg = String(message || "").trim().slice(0, 4e3);
    if (!trimmedMsg) {
      res.status(400).json({ error: "Please ask a question about your sources." });
      return;
    }
    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: "Select at least one source in the Sources panel to ground your chat." });
      return;
    }
    const styleMap = {
      default: "Give a clear, thorough, balanced answer.",
      learning: "Act as a Learning Guide: explain concepts step by step, connect ideas across sources, and end with 1 quick reflection question.",
      concise: "Be crisp, brief, and bullet-focused.",
      detailed: "Provide a rich, in-depth analytical response with clear headings and supporting quotes."
    };
    const transcript = (Array.isArray(history) ? history.slice(-8) : []).filter((h) => Boolean(h && typeof h.content === "string")).map((h) => `${h.role === "assistant" ? "Notebook" : "User"}: ${h.content.slice(0, 1200)}`).join("\n");
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `SOURCES:
${contextText}

${transcript ? `PREVIOUS CHAT:
${transcript}

` : ""}USER QUESTION: ${trimmedMsg}`,
      system_instruction: [
        "You are a Gemini Notebook research assistant. Answer STRICTLY using ONLY the numbered SOURCES provided above.",
        "If the sources do not contain the answer, clearly say so instead of guessing or pulling outside facts.",
        "Cite sources inline using bracketed numbers like [1] or [2] immediately after factual claims.",
        "Include a few natural, helpful emojis (\u{1F4DA}, \u{1F4A1}, \u2728, \u2705, \u{1F3AF}) so answers feel friendly and easy to scan.",
        styleMap[String(style)] || styleMap.default,
        customInstruction ? `User preference: ${String(customInstruction).slice(0, 400)}` : "",
        "In the JSON `citations` array, list each cited source number (1-indexed integer), its exact title, and a short verbatim excerpt quote (1-2 sentences) from that source supporting your answer.",
        "Also suggest 2-3 short followUpQuestions grounded in the sources.",
        languageDirective(language)
      ].filter(Boolean).join(" "),
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            answer: { type: "string" },
            citations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  number: { type: "integer" },
                  sourceTitle: { type: "string" },
                  excerpt: { type: "string" }
                },
                required: ["number", "sourceTitle", "excerpt"]
              }
            },
            followUpQuestions: { type: "array", items: { type: "string" } }
          },
          required: ["answer", "citations", "followUpQuestions"]
        }
      }
    });
    const parsed = safeParseJson(interaction.output_text, {
      answer: interaction.output_text?.trim() || "I could not generate an answer from the selected sources.",
      citations: [],
      followUpQuestions: []
    });
    const enrichedCitations = (Array.isArray(parsed.citations) ? parsed.citations : []).map((c) => {
      const idx = Number(c.number) - 1;
      const src = cleanSources[idx];
      return {
        number: Number(c.number) || 1,
        sourceId: src?.id || "",
        sourceTitle: src?.title || c.sourceTitle || `Source ${c.number}`,
        excerpt: String(c.excerpt || "")
      };
    });
    res.json({
      answer: parsed.answer,
      citations: enrichedCitations,
      followUpQuestions: Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions.slice(0, 3) : []
    });
  } catch (err) {
    handleGeminiError(res, err, "Grounded notebook chat failed. Please try again.");
  }
});
app.post("/api/notebook/studio", aiRateLimiter, async (req, res) => {
  try {
    const { type = "study_guide", sources = [], customPrompt = "", language = "en" } = req.body ?? {};
    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: "Select at least one source before generating a Studio output." });
      return;
    }
    const extra = customPrompt ? `
Focus request: ${String(customPrompt).slice(0, 300)}` : "";
    const ai = getGeminiClient();
    if (type === "mind_map") {
      const interaction2 = await ai.interactions.create({
        model: "gemini-helium",
        input: `Build a hierarchical interactive Mind Map strictly from these sources:${extra}

${contextText}`,
        system_instruction: `Return JSON with root title, 3-5 main branch children, and 2-4 sub-node children under each branch. Keep labels concise (2-6 words) and include a short 1-sentence summary per node grounded in the sources. ${languageDirective(language)}`,
        generation_config: { thinking_level: "minimal" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              summary: { type: "string" },
              children: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    summary: { type: "string" },
                    children: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          title: { type: "string" },
                          summary: { type: "string" }
                        },
                        required: ["title", "summary"]
                      }
                    }
                  },
                  required: ["title", "summary", "children"]
                }
              }
            },
            required: ["title", "summary", "children"]
          }
        }
      });
      const data = safeParseJson(interaction2.output_text, null);
      if (!data) {
        res.status(502).json({ error: "Could not generate mind map." });
        return;
      }
      res.json({ title: `Mind Map: ${data.title}`, kind: "mind_map", mindMap: data, content: data.summary || "" });
      return;
    }
    if (type === "flashcards") {
      const interaction2 = await ai.interactions.create({
        model: "gemini-helium",
        input: `Create 8 high-yield study flashcards grounded strictly in these sources:${extra}

${contextText}`,
        system_instruction: `Return JSON with a short title and cards array of {front, back}. Make questions crisp and answers accurate with 1 helpful emoji on the back. ${languageDirective(language)}`,
        generation_config: { thinking_level: "minimal" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              cards: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    front: { type: "string" },
                    back: { type: "string" }
                  },
                  required: ["front", "back"]
                }
              }
            },
            required: ["title", "cards"]
          }
        }
      });
      const data = safeParseJson(interaction2.output_text, null);
      if (!data?.cards?.length) {
        res.status(502).json({ error: "Could not generate flashcards." });
        return;
      }
      res.json({ title: data.title || "Studio Flashcards", kind: "flashcards", flashcards: data.cards, content: `${data.cards.length} flashcards created from your selected sources.` });
      return;
    }
    if (type === "quiz") {
      const interaction2 = await ai.interactions.create({
        model: "gemini-helium",
        input: `Create 6 multiple-choice quiz questions grounded strictly in these sources:${extra}

${contextText}`,
        system_instruction: `Each question must have exactly 4 distinct options, an unambiguous correctAnswer matching one option verbatim (no emojis inside options or correctAnswer), and a clear explanation with 1 helpful emoji. ${languageDirective(language)}`,
        generation_config: { thinking_level: "minimal" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              questions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    question: { type: "string" },
                    options: { type: "array", items: { type: "string" } },
                    correctAnswer: { type: "string" },
                    explanation: { type: "string" }
                  },
                  required: ["question", "options", "correctAnswer", "explanation"]
                }
              }
            },
            required: ["title", "questions"]
          }
        }
      });
      const data = safeParseJson(interaction2.output_text, null);
      if (!data?.questions?.length) {
        res.status(502).json({ error: "Could not generate quiz." });
        return;
      }
      res.json({ title: data.title || "Studio Quiz", kind: "quiz", quiz: data.questions, content: `${data.questions.length} quiz questions created from your sources.` });
      return;
    }
    if (type === "data_table") {
      const interaction2 = await ai.interactions.create({
        model: "gemini-helium",
        input: `Extract a clean, structured comparison/data table strictly from these sources:${extra}

${contextText}`,
        system_instruction: `Return JSON with title, columns (3-5 short headers), and rows (array of string arrays matching columns length). ${languageDirective(language)}`,
        generation_config: { thinking_level: "minimal" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              columns: { type: "array", items: { type: "string" } },
              rows: {
                type: "array",
                items: {
                  type: "array",
                  items: { type: "string" }
                }
              }
            },
            required: ["title", "columns", "rows"]
          }
        }
      });
      const data = safeParseJson(interaction2.output_text, null);
      if (!data?.columns?.length) {
        res.status(502).json({ error: "Could not generate data table." });
        return;
      }
      res.json({ title: data.title || "Data Table", kind: "data_table", tableData: data, content: `Structured table with ${data.columns.length} columns and ${data.rows?.length || 0} rows.` });
      return;
    }
    const markdownPrompts = {
      study_guide: {
        title: "Study Guide",
        prompt: "Create a comprehensive Study Guide in clean Markdown with: ## Short-Answer Quiz (5 questions), ## Answer Key, ## Essay / Discussion Questions (3 prompts), and ## Glossary of Key Terms. Use clear bullet points and a few friendly emojis."
      },
      briefing_doc: {
        title: "Briefing Doc",
        prompt: "Create an executive Briefing Doc in clean Markdown with: ## Executive Summary, ## Core Themes & Findings, ## Key Facts & Evidence (with [1], [2] source references), and ## Strategic Takeaways. Add light tasteful emojis in headings."
      },
      faq: {
        title: "FAQ",
        prompt: "Create a crisp Frequently Asked Questions (FAQ) document in clean Markdown with 7-8 essential Q&A pairs strictly answered from the sources, with light helpful emojis."
      },
      timeline: {
        title: "Timeline",
        prompt: "Extract a chronological Timeline in clean Markdown listing dates/stages, key events/milestones, and people or concepts involved strictly from the sources. If explicit dates are absent, organize by logical sequence/phases."
      }
    };
    const spec = markdownPrompts[String(type)] || markdownPrompts.study_guide;
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `${spec.prompt}${extra}

SOURCES:
${contextText}`,
      system_instruction: `Ground every statement strictly in the provided sources. ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false
    });
    const contentOut = interaction.output_text?.trim();
    if (!contentOut) {
      res.status(502).json({ error: `Could not generate ${spec.title}.` });
      return;
    }
    res.json({
      title: spec.title,
      kind: String(type),
      content: contentOut
    });
  } catch (err) {
    handleGeminiError(res, err, "Studio generation failed. Please try again.");
  }
});
app.post("/api/notebook/audio-overview", aiRateLimiter, async (req, res) => {
  try {
    const { sources = [], focusPrompt = "", length = "short", language = "en" } = req.body ?? {};
    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: "Select at least one source before generating an Audio Overview." });
      return;
    }
    const turnTarget = length === "default" ? 12 : 8;
    const ai = getGeminiClient();
    const scriptRes = await ai.interactions.create({
      model: "gemini-helium",
      input: `Write an engaging, upbeat Deep Dive podcast script of exactly ${turnTarget} alternating turns between two hosts named Alex and Sam discussing these sources.${focusPrompt ? ` Focus specifically on: ${String(focusPrompt).slice(0, 300)}` : ""}

SOURCES:
${contextText}`,
      system_instruction: `Alex is an enthusiastic, warm lead host who guides the conversation. Sam is a curious, sharp co-host who unpacks nuances and asks great clarifying questions. Make the dialogue sound natural and conversational (each turn 2-3 concise spoken sentences, NO markdown symbols, NO emojis in spoken script lines). Stay strictly faithful to the sources. ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            script: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  speaker: { type: "string", enum: ["Alex", "Sam"] },
                  text: { type: "string" }
                },
                required: ["speaker", "text"]
              }
            }
          },
          required: ["title", "script"]
        }
      }
    });
    const parsed = safeParseJson(
      scriptRes.output_text,
      { title: "Deep Dive Audio Overview", script: [] }
    );
    if (!parsed.script?.length) {
      res.status(502).json({ error: "Could not draft the podcast script from your sources." });
      return;
    }
    let audioBase64 = "";
    let audioError = "";
    try {
      const audioAi = getAudioGeminiClient();
      const ttsInput = parsed.script.slice(0, 14).map((line) => ({
        type: "text",
        text: `${line.speaker}: ${line.text.trim()}`,
        annotations: [
          {
            type: "speech_metadata",
            speaker: line.speaker,
            style: line.speaker === "Alex" ? "Enthusiastic, bright, warm podcast host" : "Curious, articulate, friendly podcast co-host"
          }
        ]
      }));
      const ttsRes = await audioAi.interactions.create({
        model: "gemini-3.8-flash-tts",
        input: ttsInput,
        response_format: { type: "audio" },
        generation_config: {
          speech_config: {
            speakers: [
              { speaker: "Alex", voice: "Puck" },
              { speaker: "Sam", voice: "Kore" }
            ]
          }
        },
        store: false
      });
      if (ttsRes.output_audio?.data) {
        audioBase64 = ttsRes.output_audio.data;
      } else {
        audioError = "Audio synthesis returned no audio data. You can read or play the transcript below.";
      }
    } catch (ttsErr) {
      const msg = ttsErr instanceof Error ? ttsErr.message : String(ttsErr);
      console.warn("TTS synthesis fallback:", msg);
      audioError = "Voice audio synthesis is temporarily unavailable \u2014 your full 2-host transcript is ready below.";
    }
    res.json({
      title: parsed.title || "Deep Dive Audio Overview",
      script: parsed.script,
      audioBase64,
      mimeType: "audio/wav",
      audioError
    });
  } catch (err) {
    handleGeminiError(res, err, "Could not create Audio Overview right now. Please try again.");
  }
});
app.post("/api/notebook/audio-qa", aiRateLimiter, async (req, res) => {
  try {
    const { question = "", sources = [], language = "en" } = req.body ?? {};
    const q = String(question || "").trim().slice(0, 1e3);
    if (!q) {
      res.status(400).json({ error: "Ask the hosts a question first." });
      return;
    }
    const { contextText, cleanSources } = buildGroundedContext(sources);
    if (!cleanSources.length) {
      res.status(400).json({ error: "Select at least one source first." });
      return;
    }
    const ai = getGeminiClient();
    const scriptRes = await ai.interactions.create({
      model: "gemini-helium",
      input: `A listener just jumped in mid-podcast and asked: "${q}"

Write a quick, friendly 2-turn exchange (Alex answers directly from the sources, Sam adds one crisp takeaway). No markdown or emojis in spoken text.

SOURCES:
${contextText}`,
      system_instruction: `Answer strictly from the sources as podcast hosts Alex and Sam. ${languageDirective(language)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            script: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  speaker: { type: "string", enum: ["Alex", "Sam"] },
                  text: { type: "string" }
                },
                required: ["speaker", "text"]
              }
            }
          },
          required: ["script"]
        }
      }
    });
    const parsed = safeParseJson(
      scriptRes.output_text,
      { script: [] }
    );
    let audioBase64 = "";
    if (parsed.script?.length) {
      try {
        const audioAi = getAudioGeminiClient();
        const ttsRes = await audioAi.interactions.create({
          model: "gemini-3.8-flash-tts",
          input: parsed.script.map((line) => ({
            type: "text",
            text: `${line.speaker}: ${line.text}`,
            annotations: [
              {
                type: "speech_metadata",
                speaker: line.speaker,
                style: line.speaker === "Alex" ? "Warm helpful podcast host" : "Friendly co-host"
              }
            ]
          })),
          response_format: { type: "audio" },
          generation_config: {
            speech_config: {
              speakers: [
                { speaker: "Alex", voice: "Puck" },
                { speaker: "Sam", voice: "Kore" }
              ]
            }
          },
          store: false
        });
        audioBase64 = ttsRes.output_audio?.data || "";
      } catch {
      }
    }
    res.json({ script: parsed.script, audioBase64, mimeType: "audio/wav" });
  } catch (err) {
    handleGeminiError(res, err, "Could not ask the hosts right now.");
  }
});
app.all("/api/*", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});
async function startServer() {
  if (!IS_PROD) {
    const vitePkg = "vite";
    const { createServer: createViteServer } = await import(
      /* @vite-ignore */
      vitePkg
    );
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`STUDYVERSE server listening on http://localhost:${PORT}`);
  });
}
var IS_SERVERLESS = Boolean(
  process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.FUNCTIONS_WORKER_RUNTIME
);
if (!IS_SERVERLESS) {
  startServer().catch((err) => {
    console.error("Failed to start STUDYVERSE server:", err);
    process.exit(1);
  });
}
export {
  app
};
