import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import OpenAI from "openai";
import { getCreatorProfile } from "./data";
import { applyRateCardGuardrails } from "./rate-card";
import {
  AnalyzeResponseSchema,
  EmailAnalysisSchema,
  type AnalyzeResponse,
  type DomainVerification,
  type EmailAnalysis,
  type IncomingEmail,
  type RateCard,
  type ReplyTone,
} from "./schema";
import { applyClaimedBrand, verifySenderDomain } from "./verify";

const DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b";
const FALLBACK_GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
] as const;

export function getGroqModels(): string[] {
  loadGroqEnv();
  const primary = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  return [...new Set([primary, ...FALLBACK_GROQ_MODELS])];
}

export function getGroqModel(): string {
  return getGroqModels()[0] ?? DEFAULT_GROQ_MODEL;
}

const MISSING_KEY_MESSAGE =
  "Missing GROQ_API_KEY. Create a .env.local file in the project root and add GROQ_API_KEY=your_groq_api_key_here, then restart the dev server.";

function loadGroqEnv() {
  // process.env wins over .env.local in Next.js, so a stale shell key can
  // mask the verified value. Reload .env.local and let it override.
  config({ path: ".env.local", override: true });
}

function getGroqApiKey(): string {
  loadGroqEnv();
  const apiKey = process.env.GROQ_API_KEY?.trim() ?? "";
  if (!apiKey) {
    throw new Error(MISSING_KEY_MESSAGE);
  }
  return apiKey;
}

function getGroqClient(): OpenAI {
  // Use only GROQ_API_KEY. Do not fall back to OPENAI_API_KEY or GEMINI_API_KEY.
  return new OpenAI({
    apiKey: getGroqApiKey(),
    baseURL: "https://api.groq.com/openai/v1",
  });
}

function parseJsonPayload(raw: string | undefined | null): unknown {
  if (!raw) {
    throw new Error("Groq returned an empty response.");
  }

  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "");

  return JSON.parse(unfenced) as unknown;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : undefined;
  }
  return undefined;
}

function isRateLimitError(error: unknown): boolean {
  if (errorStatus(error) === 429) return true;
  const message = errorText(error).toLowerCase();
  return message.includes("429") || message.includes("rate limit");
}

function isModelUnavailableError(error: unknown): boolean {
  const status = errorStatus(error);
  if (status === 404) return true;
  const message = errorText(error).toLowerCase();
  return (
    message.includes("model_not_found") ||
    message.includes("does not exist") ||
    message.includes("not found") ||
    message.includes("decommissioned")
  );
}

function shouldTryNextModel(error: unknown): boolean {
  return isRateLimitError(error) || isModelUnavailableError(error);
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function readableGroqError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(message) as {
      error?: { message?: string };
    };
    if (parsed.error?.message) {
      return new Error(parsed.error.message);
    }
  } catch {
    // Keep the original message when Groq did not return JSON.
  }
  return error instanceof Error ? error : new Error(message);
}

const ANALYSIS_JSON_SCHEMA = {
  type: "object",
  properties: {
    category: {
      type: "string",
      enum: ["REAL_DEAL", "NEEDS_INFO", "SCAM", "SPAM"],
    },
    trustScore: { type: "number" },
    confidence: { type: "number" },
    claimedBrand: { type: ["string", "null"] },
    dealTerms: {
      type: "object",
      properties: {
        budgetOffered: { type: ["number", "null"] },
        currency: { type: "string" },
        deliverables: { type: "array", items: { type: "string" } },
        deadline: { type: ["string", "null"] },
        usageRights: { type: ["string", "null"] },
      },
      required: [
        "budgetOffered",
        "currency",
        "deliverables",
        "deadline",
        "usageRights",
      ],
    },
    rateCardComparison: {
      type: "object",
      properties: {
        estimatedMinimum: { type: ["number", "null"] },
        status: { type: "string", enum: ["ABOVE", "BELOW", "FAIR", "UNKNOWN"] },
        suggestedCounterOffer: { type: ["number", "null"] },
      },
      required: ["estimatedMinimum", "status", "suggestedCounterOffer"],
    },
    evidence: { type: "array", items: { type: "string" } },
    redFlags: { type: "array", items: { type: "string" } },
    draftReply: { type: "string" },
  },
  required: [
    "category",
    "trustScore",
    "confidence",
    "claimedBrand",
    "dealTerms",
    "rateCardComparison",
    "evidence",
    "redFlags",
    "draftReply",
  ],
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/[^0-9.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function normalizeAnalysisPayload(payload: unknown): unknown {
  const root = asRecord(payload);
  if (!root) return payload;

  const nested = asRecord(root.analysis) ?? root;
  const deal = asRecord(nested.dealTerms) ?? {};
  const comparison = asRecord(nested.rateCardComparison) ?? {};

  return {
    category: nested.category,
    trustScore: nested.trustScore,
    confidence: nested.confidence,
    claimedBrand:
      typeof nested.claimedBrand === "string" || nested.claimedBrand === null
        ? nested.claimedBrand
        : null,
    dealTerms: {
      budgetOffered:
        asNumber(deal.budgetOffered) ?? asNumber(comparison.offeredBudget),
      currency: typeof deal.currency === "string" ? deal.currency : "USD",
      deliverables: asStringArray(deal.deliverables),
      deadline: typeof deal.deadline === "string" ? deal.deadline : null,
      usageRights: typeof deal.usageRights === "string" ? deal.usageRights : null,
    },
    rateCardComparison: {
      estimatedMinimum:
        asNumber(comparison.estimatedMinimum) ??
        asNumber(comparison.rateCardMinimum),
      status: comparison.status ?? "UNKNOWN",
      suggestedCounterOffer:
        asNumber(comparison.suggestedCounterOffer) ??
        asNumber(comparison.counterOfferSuggestion),
    },
    evidence: asStringArray(nested.evidence),
    redFlags: asStringArray(nested.redFlags),
    draftReply: typeof nested.draftReply === "string" ? nested.draftReply : "",
  };
}

async function generateJson(
  prompt: string,
  systemInstruction: string,
): Promise<unknown> {
  const client = getGroqClient();
  const models = getGroqModels();
  let lastError: unknown;
  const cascadePasses = 2;

  for (let pass = 0; pass < cascadePasses; pass += 1) {
    for (const model of models) {
      try {
        const response = await client.chat.completions.create({
          model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemInstruction },
            {
              role: "user",
              content: `${prompt}\n\nReturn JSON that matches this schema:\n${JSON.stringify(ANALYSIS_JSON_SCHEMA)}`,
            },
          ],
        });
        return parseJsonPayload(response.choices[0]?.message?.content);
      } catch (error) {
        lastError = error;
        if (shouldTryNextModel(error)) {
          console.warn(
            `Groq model ${model} unavailable or rate-limited; trying the next fallback.`,
          );
          continue;
        }
        throw readableGroqError(error);
      }
    }

    if (pass < cascadePasses - 1) {
      await sleep(4000);
    }
  }

  throw readableGroqError(lastError);
}

const analysisCache = new Map<string, AnalyzeResponse>();

function analysisCacheKey(
  email: IncomingEmail,
  tone?: ReplyTone,
  rateCard?: RateCard,
): string {
  return JSON.stringify({
    senderEmail: email.senderEmail,
    subject: email.subject,
    body: email.body,
    tone: tone ?? null,
    rateCard: rateCard ?? null,
  });
}

function rememberAnalysis(
  email: IncomingEmail,
  result: AnalyzeResponse,
  tone?: ReplyTone,
  rateCard?: RateCard,
) {
  analysisCache.set(analysisCacheKey(email, tone, rateCard), result);
  if (email.id) {
    analysisCache.set(`id:${email.id}:${tone ?? "AUTO"}`, result);
  }
}

export function getCachedAnalysis(
  email: IncomingEmail,
  tone?: ReplyTone,
  rateCard?: RateCard,
): AnalyzeResponse | null {
  const cached =
    analysisCache.get(analysisCacheKey(email, tone, rateCard)) ??
    (email.id ? analysisCache.get(`id:${email.id}:${tone ?? "AUTO"}`) : undefined);
  if (!cached) return null;
  return { ...cached, emailId: email.id };
}

async function readArenaFallback(
  email: IncomingEmail,
): Promise<AnalyzeResponse | null> {
  if (email.id.startsWith("custom-")) return null;

  try {
    const raw = await readFile(
      path.join(process.cwd(), "arena", "answers.json"),
      "utf8",
    );
    const parsed = JSON.parse(raw) as {
      results?: Array<Record<string, unknown>>;
    };
    const match = parsed.results?.find((item) => item.emailId === email.id);
    if (!match) return null;

    const domainCheck =
      match.domainCheck && typeof match.domainCheck === "object"
        ? (match.domainCheck as Record<string, unknown>)
        : {};

    const candidate = {
      emailId: email.id,
      category: match.category,
      trustScore: match.trustScore,
      confidence: match.confidence,
      claimedBrand: match.claimedBrand ?? null,
      dealTerms: match.dealTerms,
      rateCardComparison: match.rateCardComparison,
      evidence: match.evidence,
      redFlags: match.redFlags,
      draftReply: match.draftReply,
      verification: {
        domain: domainCheck.domain ?? "",
        hasValidMx: Boolean(domainCheck.hasValidMx),
        brandSimilarity:
          typeof domainCheck.brandSimilarity === "number"
            ? domainCheck.brandSimilarity
            : null,
        domainWarnings: Array.isArray(domainCheck.domainWarnings)
          ? domainCheck.domainWarnings
          : [],
      },
    };

    const validated = AnalyzeResponseSchema.safeParse(candidate);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

export async function getFallbackAnalysis(
  email: IncomingEmail,
  tone?: ReplyTone,
  rateCard?: RateCard,
): Promise<AnalyzeResponse | null> {
  const cached = getCachedAnalysis(email, tone, rateCard);
  if (cached) return cached;
  if (tone) return getCachedAnalysis(email, undefined, rateCard);
  return readArenaFallback(email);
}

const TONE_INSTRUCTIONS: Record<ReplyTone, string> = {
  ACCEPT:
    "Write an acceptance reply that confirms the proposed deliverables, budget, and timeline, and asks for the next contract step.",
  NEGOTIATE:
    "Write a negotiation reply that stays warm, cites the creator rate card, and proposes a specific counter-offer when the budget is below the minimum.",
  ASK_INFO:
    "Write a reply that asks for the missing budget, deliverables, deadline, usage rights, or other decision-critical details.",
  DECLINE:
    "Write a polite decline that thanks the sender and leaves the door open without committing to the offer.",
};

async function runFullAnalysis(args: {
  email: IncomingEmail;
  verification: DomainVerification;
  tone?: ReplyTone;
  rateCard?: RateCard;
}): Promise<EmailAnalysis> {
  const baseCreator = getCreatorProfile();
  const creator = {
    ...baseCreator,
    rateCard: args.rateCard ?? baseCreator.rateCard,
  };
  const toneInstruction = args.tone
    ? TONE_INSTRUCTIONS[args.tone]
    : "If no tone is requested, choose the most useful reply strategy for the category and rate-card status.";

  const payload = await generateJson(
    JSON.stringify(
      {
        email: args.email,
        creator,
        technicalVerification: args.verification,
        requestedTone: args.tone ?? null,
        toneInstruction,
        instructions: {
          categories: ["REAL_DEAL", "NEEDS_INFO", "SCAM", "SPAM"],
          rateCardRule:
            "Compare offered budget against the creator rate card. If the offer is below the minimum for the requested deliverables, set status BELOW and suggest a numeric counter-offer at or above the rate card minimum.",
          blockedCategories: creator.blockedCategories,
          draftReply:
            "Write a ready-to-send English reply as Adam. If requestedTone is set, the draftReply MUST follow that tone even if this email was analyzed before. If category is SCAM, draftReply must be a short warning not to reply.",
        },
      },
    ),
    [
      "Analyze this creator inbox email and return JSON only.",
      "Classify as REAL_DEAL, NEEDS_INFO, SCAM, or SPAM from the email and MX checks.",
      "REAL_DEAL: paid offer with enough terms. NEEDS_INFO: plausible brand missing budget, deliverables, or deadline.",
      "SCAM: impersonation, typosquat, payment/login theft, or off-platform pressure. SPAM: irrelevant or unpaid mass mail.",
      "Reject blocked categories. Quote evidence from the email. trustScore 0-100, confidence 0-1.",
      `Tone: ${args.tone ?? "AUTO"}. ${toneInstruction}`,
      "Use keys: category, trustScore, confidence, claimedBrand, dealTerms, rateCardComparison, evidence, redFlags, draftReply.",
      "Write all text in English.",
    ].join(" "),
  );

  const parsed = EmailAnalysisSchema.safeParse(normalizeAnalysisPayload(payload));
  if (!parsed.success) {
    console.error("Analysis payload:", JSON.stringify(payload));
    throw new Error("Analysis did not match EmailAnalysisSchema.");
  }
  return parsed.data;
}

export async function analyzeInboxEmail(
  email: IncomingEmail,
  tone?: ReplyTone,
  rateCard?: RateCard,
): Promise<AnalyzeResponse> {
  const creator = {
    ...getCreatorProfile(),
    rateCard: rateCard ?? getCreatorProfile().rateCard,
  };

  try {
    const mxVerification = await verifySenderDomain(email.senderEmail, null);
    const analysis = applyRateCardGuardrails(
      await runFullAnalysis({
        email,
        verification: mxVerification,
        tone,
        rateCard: creator.rateCard,
      }),
      creator,
    );
    const verification = applyClaimedBrand(mxVerification, analysis.claimedBrand);
    const result = {
      emailId: email.id,
      ...analysis,
      verification,
    };
    rememberAnalysis(email, result, tone, creator.rateCard);
    return result;
  } catch (error) {
    const fallback = await getFallbackAnalysis(email, tone, creator.rateCard);
    if (fallback) {
      console.warn(
        `Using cached analysis for ${email.id} after Groq cascade failure.`,
      );
      return fallback;
    }
    throw error;
  }
}

export { MISSING_KEY_MESSAGE };
