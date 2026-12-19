import type { CreatorProfile, EmailAnalysis } from "./schema";

type RateKey = keyof CreatorProfile["rateCard"];

function detectRateKeys(deliverables: string[]): RateKey[] {
  const keys = new Set<RateKey>();

  for (const item of deliverables) {
    const text = item.toLowerCase();
    if (text.includes("tiktok") || text.includes("tik tok")) keys.add("tiktok");
    if (text.includes("reel")) keys.add("reel");
    if (
      text.includes("youtube") ||
      text.includes("integration") ||
      text.includes("long-form")
    ) {
      keys.add("youtubeIntegration");
    }
    if (text.includes("story") || text.includes("stories")) keys.add("story");
  }

  return [...keys];
}

function countStoryUnits(deliverables: string[]): number {
  let count = 0;
  for (const item of deliverables) {
    const text = item.toLowerCase();
    if (!text.includes("story") && !text.includes("stories")) continue;
    const match = text.match(/(\d+)/);
    count += match ? Number(match[1]) : 1;
  }
  return count;
}

export function estimateRateCardMinimum(
  deliverables: string[],
  rateCard: CreatorProfile["rateCard"],
): number | null {
  const keys = detectRateKeys(deliverables);
  if (keys.length === 0) return null;

  let total = 0;
  for (const key of keys) {
    if (key === "story") {
      total += rateCard.story * Math.max(1, countStoryUnits(deliverables));
    } else {
      total += rateCard[key];
    }
  }
  return total;
}

export function applyRateCardGuardrails(
  analysis: EmailAnalysis,
  creator: CreatorProfile,
): EmailAnalysis {
  const estimatedMinimum = estimateRateCardMinimum(
    analysis.dealTerms.deliverables,
    creator.rateCard,
  );
  const budget = analysis.dealTerms.budgetOffered;

  let status: EmailAnalysis["rateCardComparison"]["status"] = "UNKNOWN";
  let suggestedCounterOffer: number | null = null;

  if (estimatedMinimum !== null && budget !== null) {
    if (budget < estimatedMinimum) {
      status = "BELOW";
      suggestedCounterOffer = estimatedMinimum;
    } else if (budget > estimatedMinimum * 1.1) {
      status = "ABOVE";
    } else {
      status = "FAIR";
    }
  } else if (estimatedMinimum !== null) {
    suggestedCounterOffer = estimatedMinimum;
  }

  const next: EmailAnalysis = {
    ...analysis,
    rateCardComparison: {
      estimatedMinimum:
        estimatedMinimum ?? analysis.rateCardComparison.estimatedMinimum,
      status:
        estimatedMinimum !== null && budget !== null
          ? status
          : analysis.rateCardComparison.status === "UNKNOWN"
            ? status
            : analysis.rateCardComparison.status,
      suggestedCounterOffer:
        suggestedCounterOffer ?? analysis.rateCardComparison.suggestedCounterOffer,
    },
  };

  if (next.category === "SCAM" || next.category === "SPAM") {
    next.rateCardComparison = {
      estimatedMinimum: null,
      status: "UNKNOWN",
      suggestedCounterOffer: null,
    };
  }

  if (next.category === "SCAM") {
    next.draftReply =
      "Do not reply. This message shows signs of impersonation or fraud. Archive it, avoid every link, and do not share personal, banking, or login details.";
  }

  return next;
}
