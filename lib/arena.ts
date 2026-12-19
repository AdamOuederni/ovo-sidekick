import answersJson from "../arena/answers.json";
import { z } from "zod";
import { getInboxEmails } from "./data";
import { EmailCategorySchema, type EmailCategory } from "./schema";

const ArenaDomainCheckSchema = z.object({
  domain: z.string(),
  hasValidMx: z.boolean(),
  brandSimilarity: z.number().nullable(),
  domainWarnings: z.array(z.string()),
});

const ArenaResultSchema = z.object({
  emailId: z.string(),
  category: EmailCategorySchema,
  latencyMs: z.number(),
  domainCheck: ArenaDomainCheckSchema,
});

const ArenaFileSchema = z.object({
  generatedAt: z.string(),
  creator: z.string(),
  model: z.string(),
  results: z.array(ArenaResultSchema),
});

export type ArenaMetrics = {
  evaluated: number;
  inboxTotal: number;
  categories: Record<EmailCategory, number>;
  dealsFound: number;
  scamsFlagged: number;
  averageLatencyMs: number;
  averageLatencySeconds: number;
  validMxCount: number;
  validMxPercent: number;
  domainWarningCount: number;
  domainWarningPercent: number;
  generatedAt: string;
  model: string;
};

const EMPTY_CATEGORIES: Record<EmailCategory, number> = {
  REAL_DEAL: 0,
  NEEDS_INFO: 0,
  SCAM: 0,
  SPAM: 0,
};

function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function getArenaAnswersFile(): unknown {
  return answersJson;
}

export function getArenaMetrics(): ArenaMetrics {
  const parsed = ArenaFileSchema.parse(answersJson);
  const inboxTotal = getInboxEmails().length;
  const evaluated = parsed.results.length;
  const categories = { ...EMPTY_CATEGORIES };

  let latencyTotal = 0;
  let validMxCount = 0;
  let domainWarningCount = 0;

  for (const result of parsed.results) {
    categories[result.category] += 1;
    latencyTotal += result.latencyMs;
    if (result.domainCheck.hasValidMx) validMxCount += 1;
    if (
      !result.domainCheck.hasValidMx ||
      result.domainCheck.domainWarnings.length > 0
    ) {
      domainWarningCount += 1;
    }
  }

  const averageLatencyMs =
    evaluated > 0 ? Math.round(latencyTotal / evaluated) : 0;

  return {
    evaluated,
    inboxTotal,
    categories,
    dealsFound: categories.REAL_DEAL,
    scamsFlagged: categories.SCAM + categories.SPAM,
    averageLatencyMs,
    averageLatencySeconds: Number((averageLatencyMs / 1000).toFixed(1)),
    validMxCount,
    validMxPercent: percent(validMxCount, evaluated),
    domainWarningCount,
    domainWarningPercent: percent(domainWarningCount, evaluated),
    generatedAt: parsed.generatedAt,
    model: parsed.model,
  };
}
