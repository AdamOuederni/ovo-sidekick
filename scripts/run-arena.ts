import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import { getCreatorProfile, getInboxEmails } from "../lib/data";
import {
  analyzeInboxEmail,
  getGroqModel,
  MISSING_KEY_MESSAGE,
} from "../lib/llm";
import type { AnalyzeResponse, EmailCategory, IncomingEmail } from "../lib/schema";

config({ path: ".env.local", override: true });
config({ override: true });

const BATCH_SIZE = 2;
const BATCH_DELAY_MS = 1500;
const EMAIL_RETRY_LIMIT = 2;
const EMAIL_RETRY_DELAY_MS = 4000;

type ArenaAnswer = {
  emailId: string;
  category: EmailCategory;
  trustScore: number;
  confidence: number;
  claimedBrand: string | null;
  dealTerms: AnalyzeResponse["dealTerms"];
  rateCardComparison: AnalyzeResponse["rateCardComparison"];
  evidence: string[];
  redFlags: string[];
  domainCheck: {
    domain: string;
    hasValidMx: boolean;
    brandSimilarity: number | null;
    domainWarnings: string[];
  };
  draftReply: string;
  latencyMs: number;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toArenaAnswer(
  email: IncomingEmail,
  analysis: AnalyzeResponse,
  latencyMs: number,
): ArenaAnswer {
  return {
    emailId: email.id,
    category: analysis.category,
    trustScore: analysis.trustScore,
    confidence: analysis.confidence,
    claimedBrand: analysis.claimedBrand,
    dealTerms: analysis.dealTerms,
    rateCardComparison: analysis.rateCardComparison,
    evidence: analysis.evidence,
    redFlags: analysis.redFlags,
    domainCheck: {
      domain: analysis.verification.domain,
      hasValidMx: analysis.verification.hasValidMx,
      brandSimilarity: analysis.verification.brandSimilarity,
      domainWarnings: analysis.verification.domainWarnings,
    },
    draftReply: analysis.draftReply,
    latencyMs,
  };
}

async function analyzeWithRetry(email: IncomingEmail): Promise<ArenaAnswer> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= EMAIL_RETRY_LIMIT; attempt += 1) {
    const started = Date.now();
    try {
      const analysis = await analyzeInboxEmail(email);
      return toArenaAnswer(email, analysis, Date.now() - started);
    } catch (error) {
      lastError = error;
      if (attempt < EMAIL_RETRY_LIMIT) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(
          `Retrying ${email.id} after error (attempt ${attempt + 1}/${EMAIL_RETRY_LIMIT}): ${message}`,
        );
        await sleep(EMAIL_RETRY_DELAY_MS);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to analyze ${email.id}.`);
}

function printSummary(results: ArenaAnswer[]) {
  const counts: Record<EmailCategory, number> = {
    REAL_DEAL: 0,
    NEEDS_INFO: 0,
    SCAM: 0,
    SPAM: 0,
  };

  for (const result of results) {
    counts[result.category] += 1;
  }

  const averageLatency =
    results.reduce((sum, result) => sum + result.latencyMs, 0) / results.length;

  console.log("");
  console.log("Arena summary");
  console.log("-------------");
  console.log(`Processed: ${results.length}/${results.length}`);
  console.log(`REAL_DEAL: ${counts.REAL_DEAL}`);
  console.log(`NEEDS_INFO: ${counts.NEEDS_INFO}`);
  console.log(`SCAM: ${counts.SCAM}`);
  console.log(`SPAM: ${counts.SPAM}`);
  console.log(`Average latency: ${Math.round(averageLatency)} ms`);
}

async function main() {
  if (!process.env.GROQ_API_KEY?.trim()) {
    throw new Error(MISSING_KEY_MESSAGE);
  }

  const creator = getCreatorProfile();
  const emails = getInboxEmails();
  const results: ArenaAnswer[] = [];

  for (let index = 0; index < emails.length; index += BATCH_SIZE) {
    const batch = emails.slice(index, index + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (email) => {
        console.log(`Analyzing ${email.id}: ${email.subject}`);
        return analyzeWithRetry(email);
      }),
    );
    results.push(...batchResults);

    if (index + BATCH_SIZE < emails.length) {
      await sleep(BATCH_DELAY_MS);
    }
  }

  const output = {
    generatedAt: new Date().toISOString(),
    creator: creator.name,
    model: getGroqModel(),
    results,
  };

  const outputDir = path.join(process.cwd(), "arena");
  await mkdir(outputDir, { recursive: true });
  const outputPath = path.join(outputDir, "answers.json");
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  console.log(`Wrote ${results.length} analyses to ${outputPath}`);
  printSummary(results);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Arena run failed.";
  console.error(message);
  process.exit(1);
});
