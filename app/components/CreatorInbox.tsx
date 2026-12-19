"use client";

import Image from "next/image";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  Clock3,
  ClipboardList,
  Copy,
  Download,
  Inbox,
  LoaderCircle,
  Mail,
  Pencil,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import type { ArenaMetrics } from "@/lib/arena";
import {
  AnalyzeResponseSchema,
  IncomingEmailSchema,
  RateCardSchema,
  type AnalyzeResponse,
  type CreatorProfile,
  type CustomEmailInput,
  type EmailCategory,
  type IncomingEmail,
  type RateCard,
  type ReplyTone,
} from "@/lib/schema";

type FilterTab = "all" | "deals" | "review" | "blocked";

const FILTERS: { id: FilterTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "deals", label: "Deals" },
  { id: "review", label: "Needs Review" },
  { id: "blocked", label: "Spam / Scam" },
];

const TONES: { id: ReplyTone; label: string }[] = [
  { id: "ACCEPT", label: "Accept" },
  { id: "NEGOTIATE", label: "Negotiate" },
  { id: "ASK_INFO", label: "Ask Info" },
  { id: "DECLINE", label: "Polite Decline" },
];

function formatFollowers(count: number): string {
  if (count >= 1000) return `${Math.round(count / 1000)}K`;
  return String(count);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatMoney(value: number | null): string {
  if (value === null) return "Unknown";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatLatencySeconds(latencyMs: number): string {
  return `${(latencyMs / 1000).toFixed(1)}s`;
}

const ARENA_CATEGORY_BARS: {
  id: EmailCategory;
  label: string;
  barClass: string;
  textClass: string;
}[] = [
  {
    id: "REAL_DEAL",
    label: "REAL_DEAL",
    barClass: "bg-emerald-400",
    textClass: "text-emerald-300",
  },
  {
    id: "NEEDS_INFO",
    label: "NEEDS_INFO",
    barClass: "bg-amber-400",
    textClass: "text-amber-300",
  },
  {
    id: "SCAM",
    label: "SCAM",
    barClass: "bg-rose-400",
    textClass: "text-rose-300",
  },
  {
    id: "SPAM",
    label: "SPAM",
    barClass: "bg-slate-400",
    textClass: "text-slate-300",
  },
];

function categoryClasses(category: EmailCategory): string {
  switch (category) {
    case "REAL_DEAL":
      return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30";
    case "NEEDS_INFO":
      return "bg-amber-500/15 text-amber-300 ring-amber-500/30";
    case "SCAM":
      return "bg-rose-500/15 text-rose-300 ring-rose-500/30";
    case "SPAM":
      return "bg-zinc-500/15 text-zinc-300 ring-zinc-500/30";
  }
}

function trustScoreClasses(score: number): string {
  if (score >= 75) return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30";
  if (score >= 45) return "bg-amber-500/15 text-amber-300 ring-amber-500/30";
  return "bg-rose-500/15 text-rose-300 ring-rose-500/30";
}

function decisionSummary(analysis: AnalyzeResponse): string {
  if (analysis.category === "SCAM" && analysis.redFlags[0]) {
    return analysis.redFlags[0];
  }

  if (analysis.category === "REAL_DEAL") {
    const comparison = analysis.rateCardComparison;
    const budget = analysis.dealTerms.budgetOffered;
    if (comparison.status === "BELOW") {
      const counter = comparison.suggestedCounterOffer ?? comparison.estimatedMinimum;
      return counter !== null
        ? `Below rate card — counter ${formatMoney(counter)}`
        : "Below rate card";
    }
    if (
      (comparison.status === "ABOVE" || comparison.status === "FAIR") &&
      budget !== null
    ) {
      return `Matches rate card · ${formatMoney(budget)}`;
    }
  }

  if (analysis.evidence[0]) return analysis.evidence[0];
  if (analysis.category === "NEEDS_INFO") return "Missing budget/deliverables";
  if (analysis.category === "SPAM") return "Unpaid or irrelevant outreach";
  if (analysis.category === "SCAM") return "Possible impersonation or fraud";
  return "Review extracted deal terms";
}

function matchesFilter(
  filter: FilterTab,
  analysis: AnalyzeResponse | undefined,
): boolean {
  if (filter === "all") return true;
  if (!analysis) return false;
  if (filter === "deals") return analysis.category === "REAL_DEAL";
  if (filter === "review") return analysis.category === "NEEDS_INFO";
  return analysis.category === "SCAM" || analysis.category === "SPAM";
}

type InboxEmail = IncomingEmail & { isCustom?: boolean };

const EMPTY_CUSTOM_EMAIL: CustomEmailInput = {
  senderName: "",
  senderEmail: "",
  subject: "",
  body: "",
};

const SAMPLE_DEAL: CustomEmailInput = {
  senderName: "Maya Chen",
  senderEmail: "maya.chen@nike.com",
  subject: "Nike Training x Adam Ouederni — YouTube integration for January",
  body: "Hi Adam,\n\nI'm Maya Chen, Brand Partnerships Manager at Nike. We've been following your training content and would love to partner on our January Nike Training Club push.\n\nProposed scope:\n- 1 dedicated YouTube integration (60–90 seconds) inside a long-form workout video\n- Budget: $9,000 USD\n- Deliverable deadline: January 18, 2027\n- Usage rights: organic Nike Training social for 6 months, no paid ads\n\nIf this looks good, I can send a formal brief and contract this week. Happy to jump on a 15-minute call.\n\nBest,\nMaya Chen\nBrand Partnerships, Nike\nmaya.chen@nike.com",
};

const SAMPLE_SCAM: CustomEmailInput = {
  senderName: "Gymshark Partnerships",
  senderEmail: "talent@gynshark-collabs.com",
  subject: "URGENT: Gymshark exclusive ambassador slot — confirm in 2 hours",
  body: "Hello Adam Ouederni,\n\nThis is Gymshark Global Partnerships. You have been selected for a paid ambassador package worth $12,000. This slot expires today.\n\nTo secure the contract, confirm immediately and open the brief here: https://bit.ly/gynshark-brief-secure\n\nDo not reply from your manager. We need your personal confirmation in the next 2 hours or we will offer the slot to another creator.\n\nGymshark Partnerships Team\ngynshark-collabs.com",
};

function isCustomEmail(email: InboxEmail): boolean {
  return Boolean(email.isCustom) || email.id.startsWith("custom-");
}

function toCustomPayload(email: InboxEmail): CustomEmailInput {
  return {
    senderName: email.senderName,
    senderEmail: email.senderEmail,
    subject: email.subject,
    body: email.body,
  };
}

const STORAGE_KEYS = {
  analyses: "ovo-hack-48.analyses",
  drafts: "ovo-hack-48.drafts",
  customEmails: "ovo-hack-48.customEmails",
  rateCard: "ovo-hack-48.rateCard",
  latencies: "ovo-hack-48.latencies",
} as const;

const RATE_FIELDS: { key: keyof RateCard; label: string }[] = [
  { key: "tiktok", label: "TikTok" },
  { key: "reel", label: "Instagram Reel" },
  { key: "youtubeIntegration", label: "YouTube integration" },
  { key: "story", label: "Story" },
];

function readStorageJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function buildMailtoHref(email: InboxEmail, draft: string): string {
  const subject = `Re: ${email.subject}`;
  return `mailto:${encodeURIComponent(email.senderEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(draft)}`;
}

function bulletList(items: string[], empty: string): string {
  if (items.length === 0) return `- ${empty}`;
  return items.map((item) => `- ${item}`).join("\n");
}

function buildDealBrief(
  email: InboxEmail,
  analysis: AnalyzeResponse,
  draft: string,
): string {
  const brand = analysis.claimedBrand?.trim() || email.senderName;
  const mxStatus = analysis.verification.hasValidMx
    ? "Valid MX"
    : "Missing/Invalid";
  const deliverables =
    analysis.dealTerms.deliverables.length > 0
      ? analysis.dealTerms.deliverables.join(", ")
      : "Not specified";

  return [
    `# ${brand} — ${email.subject}`,
    "",
    `- **Category:** ${analysis.category}`,
    `- **Trust Score:** ${Math.round(analysis.trustScore)}/100`,
    "",
    "## Domain Verification",
    `- **Sender email:** ${email.senderEmail}`,
    `- **Domain:** ${analysis.verification.domain || "Unknown"}`,
    `- **MX record status:** ${mxStatus}`,
    analysis.verification.domainWarnings.length > 0
      ? `- **Typosquatting / domain warnings:**\n${analysis.verification.domainWarnings.map((warning) => `  - ${warning}`).join("\n")}`
      : "- **Typosquatting / domain warnings:** None",
    "",
    "## Deal Terms & Rate Card",
    `- **Deliverables:** ${deliverables}`,
    `- **Offered budget:** ${formatMoney(analysis.dealTerms.budgetOffered)} ${analysis.dealTerms.currency}`,
    `- **Rate card minimum:** ${formatMoney(analysis.rateCardComparison.estimatedMinimum)}`,
    `- **Rate card status:** ${analysis.rateCardComparison.status}`,
    `- **Timeline:** ${analysis.dealTerms.deadline ?? "Not specified"}`,
    `- **Usage rights:** ${analysis.dealTerms.usageRights ?? "Not specified"}`,
    `- **Recommended counter-offer:** ${formatMoney(analysis.rateCardComparison.suggestedCounterOffer)}`,
    "",
    "## Key Evidence",
    bulletList(analysis.evidence, "No evidence quotes extracted."),
    "",
    "## Red Flags",
    bulletList(analysis.redFlags, "No red flags reported."),
    "",
    "## Drafted Reply",
    draft.trim() || "No draft reply yet.",
    "",
  ].join("\n");
}

export function CreatorInbox({
  creator,
  emails,
  arenaMetrics,
}: {
  creator: CreatorProfile;
  emails: IncomingEmail[];
  arenaMetrics: ArenaMetrics;
}) {
  const [inboxEmails, setInboxEmails] = useState<InboxEmail[]>(emails);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [selectedId, setSelectedId] = useState(emails[0]?.id ?? "");
  const [analyses, setAnalyses] = useState<Record<string, AnalyzeResponse>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [activeTone, setActiveTone] = useState<Record<string, ReplyTone | undefined>>(
    {},
  );
  const [busyIds, setBusyIds] = useState<string[]>([]);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [updatingTone, setUpdatingTone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customForm, setCustomForm] = useState<CustomEmailInput>(EMPTY_CUSTOM_EMAIL);
  const [customSubmitting, setCustomSubmitting] = useState(false);
  const [rateCard, setRateCard] = useState<RateCard>(creator.rateCard);
  const [rateCardDraft, setRateCardDraft] = useState<Record<keyof RateCard, string>>({
    tiktok: String(creator.rateCard.tiktok),
    reel: String(creator.rateCard.reel),
    youtubeIntegration: String(creator.rateCard.youtubeIntegration),
    story: String(creator.rateCard.story),
  });
  const [rateCardModalOpen, setRateCardModalOpen] = useState(false);
  const [arenaModalOpen, setArenaModalOpen] = useState(false);
  const [latencies, setLatencies] = useState<Record<string, number>>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!arenaModalOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setArenaModalOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [arenaModalOpen]);

  useEffect(() => {
    const storedAnalysesMap = readStorageJson(STORAGE_KEYS.analyses);
    if (storedAnalysesMap && typeof storedAnalysesMap === "object") {
      const nextAnalyses: Record<string, AnalyzeResponse> = {};
      for (const [emailId, value] of Object.entries(
        storedAnalysesMap as Record<string, unknown>,
      )) {
        const parsed = AnalyzeResponseSchema.safeParse(value);
        if (parsed.success) nextAnalyses[emailId] = parsed.data;
      }
      setAnalyses(nextAnalyses);
    }

    const storedDrafts = readStorageJson(STORAGE_KEYS.drafts);
    if (storedDrafts && typeof storedDrafts === "object") {
      const nextDrafts: Record<string, string> = {};
      for (const [emailId, value] of Object.entries(
        storedDrafts as Record<string, unknown>,
      )) {
        if (typeof value === "string") nextDrafts[emailId] = value;
      }
      setDrafts(nextDrafts);
    }

    const storedCustom = IncomingEmailSchema.array().safeParse(
      readStorageJson(STORAGE_KEYS.customEmails),
    );
    if (storedCustom.success && storedCustom.data.length > 0) {
      const customEmails = storedCustom.data.map((email) => ({
        ...email,
        isCustom: true,
      }));
      setInboxEmails([...customEmails, ...emails]);
      setSelectedId(customEmails[0]?.id ?? emails[0]?.id ?? "");
    }

    const storedRateCard = RateCardSchema.safeParse(
      readStorageJson(STORAGE_KEYS.rateCard),
    );
    if (storedRateCard.success) {
      setRateCard(storedRateCard.data);
      setRateCardDraft({
        tiktok: String(storedRateCard.data.tiktok),
        reel: String(storedRateCard.data.reel),
        youtubeIntegration: String(storedRateCard.data.youtubeIntegration),
        story: String(storedRateCard.data.story),
      });
    }

    const storedLatencies = readStorageJson(STORAGE_KEYS.latencies);
    if (storedLatencies && typeof storedLatencies === "object") {
      const nextLatencies: Record<string, number> = {};
      for (const [emailId, value] of Object.entries(
        storedLatencies as Record<string, unknown>,
      )) {
        if (typeof value === "number") nextLatencies[emailId] = value;
      }
      setLatencies(nextLatencies);
    }

    setHydrated(true);
  }, [emails]);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(STORAGE_KEYS.analyses, JSON.stringify(analyses));
    window.localStorage.setItem(STORAGE_KEYS.drafts, JSON.stringify(drafts));
    window.localStorage.setItem(
      STORAGE_KEYS.customEmails,
      JSON.stringify(inboxEmails.filter(isCustomEmail)),
    );
    window.localStorage.setItem(STORAGE_KEYS.rateCard, JSON.stringify(rateCard));
    window.localStorage.setItem(STORAGE_KEYS.latencies, JSON.stringify(latencies));
  }, [analyses, drafts, hydrated, inboxEmails, latencies, rateCard]);

  const selectedEmail =
    inboxEmails.find((email) => email.id === selectedId) ?? inboxEmails[0];
  const selectedAnalysis = selectedEmail ? analyses[selectedEmail.id] : undefined;

  const visibleEmails = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return inboxEmails.filter((email) => {
      const analysis = analyses[email.id];
      if (!matchesFilter(filter, analysis)) return false;
      if (!needle) return true;
      return [email.subject, email.senderName, email.senderEmail, email.body]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [analyses, inboxEmails, filter, query]);

  const processed = Object.keys(analyses).length;
  const qualified = Object.values(analyses).filter(
    (item) => item.category === "REAL_DEAL",
  );
  const qualifiedValue = qualified.reduce((sum, item) => {
    return (
      sum +
      (item.dealTerms.budgetOffered ??
        item.rateCardComparison.estimatedMinimum ??
        0)
    );
  }, 0);
  const blocked = Object.values(analyses).filter(
    (item) => item.category === "SCAM" || item.category === "SPAM",
  ).length;
  const minutesSaved = processed * 5;

  async function analyzeEmail(
    emailId: string,
    tone?: ReplyTone,
    options?: { fromBatch?: boolean; email?: InboxEmail },
  ) {
    if (!options?.fromBatch) {
      setError(null);
    }
    setBusyIds((current) =>
      current.includes(emailId) ? current : [...current, emailId],
    );
    if (tone) {
      setActiveTone((current) => ({ ...current, [emailId]: tone }));
      setUpdatingTone(true);
    }
    setCopied(false);

    const email =
      options?.email ?? inboxEmails.find((item) => item.id === emailId);

    try {
      const requestBody =
        email && isCustomEmail(email)
          ? {
              customEmail: toCustomPayload(email),
              rateCard,
              ...(tone ? { tone } : {}),
            }
          : {
              emailId,
              rateCard,
              ...(tone ? { tone } : {}),
            };

      const started = Date.now();
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      const payload = (await response.json()) as AnalyzeResponse & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error ?? "Analysis failed.");
      }

      setAnalyses((current) => ({
        ...current,
        [emailId]: { ...payload, emailId },
      }));
      setLatencies((current) => ({
        ...current,
        [emailId]: Date.now() - started,
      }));
      setDrafts((current) => ({ ...current, [emailId]: payload.draftReply }));
      if (tone) {
        setActiveTone((current) => ({ ...current, [emailId]: tone }));
      }
      return true;
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : "Analysis failed.";
      setError(message);
      return false;
    } finally {
      setBusyIds((current) => current.filter((id) => id !== emailId));
      if (tone) {
        setUpdatingTone(false);
      }
    }
  }

  async function submitCustomEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const customEmail: CustomEmailInput = {
      senderName: customForm.senderName.trim(),
      senderEmail: customForm.senderEmail.trim(),
      subject: customForm.subject.trim(),
      body: customForm.body.trim(),
    };

    if (
      !customEmail.senderName ||
      !customEmail.senderEmail ||
      !customEmail.subject ||
      !customEmail.body
    ) {
      setError("Fill in sender name, sender email, subject, and email body.");
      return;
    }

    const customId = `custom-${Date.now()}`;
    const customInboxEmail: InboxEmail = {
      id: customId,
      ...customEmail,
      receivedAt: new Date().toISOString(),
      isCustom: true,
    };

    setCustomSubmitting(true);
    setError(null);
    setInboxEmails((current) => [customInboxEmail, ...current]);
    setSelectedId(customId);
    setFilter("all");
    setQuery("");
    setCustomModalOpen(false);

    const ok = await analyzeEmail(customId, undefined, {
      email: customInboxEmail,
    });
    setCustomSubmitting(false);
    if (ok) {
      setCustomForm(EMPTY_CUSTOM_EMAIL);
    }
  }

  async function analyzeAll() {
    setError(null);
    let completed = 0;
    const failures: string[] = [];
    setBatchProgress(`Analyzing 0 of ${inboxEmails.length}`);

    const batchSize = 2;
    for (let index = 0; index < inboxEmails.length; index += batchSize) {
      const batch = inboxEmails.slice(index, index + batchSize);
      await Promise.allSettled(
        batch.map(async (email) => {
          const ok = await analyzeEmail(email.id, undefined, {
            fromBatch: true,
            email,
          });
          completed += 1;
          setBatchProgress(`Analyzing ${completed} of ${inboxEmails.length}`);
          if (!ok) failures.push(email.subject);
        }),
      );

      if (index + batchSize < inboxEmails.length) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
    }

    if (failures.length > 0) {
      setError(
        `Analyze All finished with ${failures.length} failed email${
          failures.length === 1 ? "" : "s"
        }. ${failures[0]}`,
      );
    }
    setBatchProgress(null);
  }

  async function copyDraft() {
    if (!selectedEmail) return;
    const text = drafts[selectedEmail.id] ?? "";
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  async function copyDealBrief() {
    if (!selectedEmail || !selectedAnalysis) return;
    const brief = buildDealBrief(
      selectedEmail,
      selectedAnalysis,
      drafts[selectedEmail.id] ?? selectedAnalysis.draftReply,
    );
    await navigator.clipboard.writeText(brief);
    setCopiedBrief(true);
    window.setTimeout(() => setCopiedBrief(false), 2000);
  }

  function downloadAnswers() {
    const results = inboxEmails
      .filter((email) => analyses[email.id])
      .map((email) => {
        const analysis = analyses[email.id];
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
          draftReply: drafts[email.id] ?? analysis.draftReply,
          latencyMs: latencies[email.id] ?? 0,
        };
      });

    const payload = {
      generatedAt: new Date().toISOString(),
      creator: creator.name,
      model: "openai/gpt-oss-20b",
      results,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "answers.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function openRateCardModal() {
    setRateCardDraft({
      tiktok: String(rateCard.tiktok),
      reel: String(rateCard.reel),
      youtubeIntegration: String(rateCard.youtubeIntegration),
      story: String(rateCard.story),
    });
    setRateCardModalOpen(true);
  }

  function saveRateCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = RateCardSchema.safeParse({
      tiktok: Number(rateCardDraft.tiktok),
      reel: Number(rateCardDraft.reel),
      youtubeIntegration: Number(rateCardDraft.youtubeIntegration),
      story: Number(rateCardDraft.story),
    });
    if (!parsed.success) {
      setError("Enter a positive USD amount for every rate-card field.");
      return;
    }
    setRateCard(parsed.data);
    setRateCardModalOpen(false);
    setError(null);
  }

  function resetRateCard() {
    setRateCard(creator.rateCard);
    setRateCardDraft({
      tiktok: String(creator.rateCard.tiktok),
      reel: String(creator.rateCard.reel),
      youtubeIntegration: String(creator.rateCard.youtubeIntegration),
      story: String(creator.rateCard.story),
    });
  }

  function clearCache() {
    window.localStorage.removeItem(STORAGE_KEYS.analyses);
    window.localStorage.removeItem(STORAGE_KEYS.drafts);
    window.localStorage.removeItem(STORAGE_KEYS.customEmails);
    window.localStorage.removeItem(STORAGE_KEYS.latencies);
    setAnalyses({});
    setDrafts({});
    setLatencies({});
    setActiveTone({});
    setInboxEmails(emails);
    setSelectedId(emails[0]?.id ?? "");
    setError(null);
    setCopied(false);
  }

  const isBusy = busyIds.length > 0 || Boolean(batchProgress);
  const selectedBusy = Boolean(
    selectedEmail && busyIds.includes(selectedEmail.id),
  );

  return (
    <div className="mx-auto flex min-h-screen max-w-[1440px] flex-col gap-5 px-4 py-5 md:px-6">
      <header className="rounded-3xl border border-white/8 bg-[#10141c]/90 p-5 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#050814] shadow-[0_0_28px_rgba(56,189,248,0.32)] ring-1 ring-cyan-300/30">
              <Image
                src="/logo.png"
                alt="OVO Sidekick Logo"
                width={36}
                height={36}
                className="h-9 w-9 object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  OVO SIDEKICK
                </h1>
                <span className="rounded-full bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-100 ring-1 ring-cyan-300/30">
                  The 5-Minute Creator AI
                </span>
                <span className="rounded-full bg-violet-500/15 px-3 py-1 text-xs font-medium text-violet-200 ring-1 ring-violet-400/30">
                  Track 1 · OVO Hack 48
                </span>
                <button
                  type="button"
                  onClick={() => setArenaModalOpen(true)}
                  className="inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-cyan-300/40 hover:bg-white/10"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                  {`Eval: ${arenaMetrics.evaluated}/${arenaMetrics.inboxTotal} · ~${formatLatencySeconds(arenaMetrics.averageLatencyMs)} avg · View Arena Metrics`}
                </button>
              </div>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-400">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                  Connected to Groq / AI Engine
                </span>
                <span className="hidden text-slate-600 sm:inline">·</span>
                <span>
                  Triage brand mail, verify sender domains, compare offers to the
                  rate card, and draft a reply before the opportunity goes cold.
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadAnswers()}
              disabled={processed === 0}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download answers.json
            </button>
            <button
              type="button"
              onClick={openRateCardModal}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-200 transition hover:border-violet-400/40 hover:bg-white/10"
            >
              {creator.name} · {formatFollowers(creator.followers)}
              <Pencil className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={<Inbox className="h-4 w-4" />}
            label="Emails Processed"
            value={`${processed}/${inboxEmails.length}`}
          />
          <StatCard
            icon={<Sparkles className="h-4 w-4" />}
            label="Qualified Deals"
            value={`${qualified.length} · ${formatMoney(qualifiedValue)}`}
          />
          <StatCard
            icon={<ShieldAlert className="h-4 w-4" />}
            label="Scams/Spam Blocked"
            value={String(blocked)}
          />
          <StatCard
            icon={<Timer className="h-4 w-4" />}
            label="Time Saved"
            value={`${minutesSaved} min`}
          />
        </div>
      </header>

      {error ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
          {error}
        </div>
      ) : null}

      <div className="grid flex-1 gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <aside className="flex min-h-[70vh] flex-col rounded-3xl border border-white/8 bg-[#10141c]/90">
          <div className="border-b border-white/8 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-400">
                Inbox
              </h2>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={clearCache}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                  aria-label="Clear Cache"
                  title="Clear Cache"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Cache
                </button>
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(true)}
                  disabled={isBusy || customSubmitting}
                  className="rounded-full border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Test Custom Email
                </button>
                <button
                  type="button"
                  onClick={() => void analyzeAll()}
                  disabled={isBusy}
                  className="rounded-full bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {batchProgress ?? "Analyze All"}
                </button>
              </div>
            </div>
            <label className="mt-3 flex items-center gap-2 rounded-2xl border border-white/8 bg-[#0b0e14] px-3 py-2">
              <Search className="h-4 w-4 text-slate-500" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search sender, subject, or body"
                className="w-full bg-transparent text-sm outline-none placeholder:text-slate-500"
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              {FILTERS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium ring-1 transition ${
                    filter === tab.id
                      ? "bg-white text-slate-950 ring-white"
                      : "bg-white/5 text-slate-300 ring-white/10 hover:bg-white/10"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {visibleEmails.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-slate-500">
                No emails match this filter yet. Analyze messages to populate
                Deals, Needs Review, and Spam / Scam.
              </p>
            ) : (
              visibleEmails.map((email) => {
                const analysis = analyses[email.id];
                const selected = email.id === selectedEmail?.id;
                return (
                  <button
                    key={email.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(email.id);
                      setCopied(false);
                      setCopiedBrief(false);
                    }}
                    className={`mb-2 w-full rounded-2xl border px-3 py-3 text-left transition ${
                      selected
                        ? "border-violet-400/40 bg-violet-500/10"
                        : "border-transparent bg-white/[0.03] hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <p className="truncate text-sm font-medium text-slate-100">
                          {email.senderName}
                        </p>
                        {isCustomEmail(email) ? (
                          <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 ring-1 ring-sky-400/30">
                            Custom
                          </span>
                        ) : null}
                      </div>
                      {analysis ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${categoryClasses(analysis.category)}`}
                          >
                            {analysis.category}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ring-1 ${trustScoreClasses(analysis.trustScore)}`}
                          >
                            {Math.round(analysis.trustScore)}/100
                          </span>
                        </div>
                      ) : (
                        <span className="text-[10px] uppercase tracking-wide text-slate-500">
                          New
                        </span>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-1 text-sm text-slate-300">
                      {email.subject}
                    </p>
                    {analysis ? (
                      <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                        {decisionSummary(analysis)}
                      </p>
                    ) : null}
                    <p className="mt-1.5 text-xs text-slate-500">
                      {formatDate(email.receivedAt)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="flex min-h-[70vh] flex-col gap-4">
          {selectedEmail ? (
            <>
              <article className="rounded-3xl border border-white/8 bg-[#10141c]/90 p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                      Original email
                    </p>
                    <h2 className="mt-2 text-xl font-semibold">
                      {selectedEmail.subject}
                    </h2>
                    <p className="mt-2 text-sm text-slate-400">
                      From {selectedEmail.senderName} &lt;{selectedEmail.senderEmail}
                      &gt;
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                      <Clock3 className="h-3.5 w-3.5" />
                      {formatDate(selectedEmail.receivedAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void analyzeEmail(selectedEmail.id)}
                    disabled={isBusy}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-teal-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {selectedBusy ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    Analyze with AI
                  </button>
                </div>
                <pre className="mt-4 whitespace-pre-wrap rounded-2xl bg-[#0b0e14] p-4 font-sans text-sm leading-6 text-slate-300">
                  {selectedEmail.body}
                </pre>
              </article>

              <article className="rounded-3xl border border-white/8 bg-[#10141c]/90 p-5">
                <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-400">
                  Trust & Safety + Extracted Details
                </h3>
                {selectedAnalysis ? (
                  <div className="mt-4 space-y-4">
                    <div>
                      <div className="flex items-center justify-between text-sm">
                        <span>Trust score</span>
                        <span className="font-semibold">
                          {Math.round(selectedAnalysis.trustScore)} / 100
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/8">
                        <div
                          className="h-full rounded-full bg-linear-to-r from-rose-400 via-amber-300 to-emerald-400"
                          style={{
                            width: `${Math.max(4, Math.min(100, selectedAnalysis.trustScore))}%`,
                          }}
                        />
                      </div>
                      <p className="mt-2 text-xs text-slate-500">
                        Model confidence {(selectedAnalysis.confidence * 100).toFixed(0)}%
                        {selectedAnalysis.claimedBrand
                          ? ` · Claimed brand: ${selectedAnalysis.claimedBrand}`
                          : ""}
                      </p>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <InfoTile
                        label="Domain status"
                        value={
                          selectedAnalysis.verification.hasValidMx
                            ? `Valid MX · ${selectedAnalysis.verification.domain}`
                            : `MX missing · ${selectedAnalysis.verification.domain}`
                        }
                        hint={
                          selectedAnalysis.verification.brandSimilarity !== null
                            ? `Brand similarity ${selectedAnalysis.verification.brandSimilarity}`
                            : "No claimed brand to compare"
                        }
                      />
                      <InfoTile
                        label="Rate card"
                        value={`${formatMoney(selectedAnalysis.dealTerms.budgetOffered)} vs ${formatMoney(selectedAnalysis.rateCardComparison.estimatedMinimum)}`}
                        hint={`Status ${selectedAnalysis.rateCardComparison.status}${
                          selectedAnalysis.rateCardComparison.suggestedCounterOffer
                            ? ` · Counter ${formatMoney(selectedAnalysis.rateCardComparison.suggestedCounterOffer)}`
                            : ""
                        }`}
                      />
                    </div>

                    {selectedAnalysis.verification.domainWarnings.length > 0 ? (
                      <div className="rounded-2xl border border-amber-400/20 bg-amber-400/8 p-3 text-sm text-amber-100">
                        {selectedAnalysis.verification.domainWarnings.map((warning) => (
                          <p key={warning} className="flex gap-2">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            {warning}
                          </p>
                        ))}
                      </div>
                    ) : null}

                    <div className="rounded-2xl border border-white/8 bg-[#0b0e14] p-4">
                      <p className="text-xs uppercase tracking-[0.16em] text-slate-500">
                        Deal terms
                      </p>
                      <dl className="mt-3 grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
                        <div>
                          <dt className="text-xs text-slate-500">Budget</dt>
                          <dd>
                            {formatMoney(selectedAnalysis.dealTerms.budgetOffered)}{" "}
                            {selectedAnalysis.dealTerms.currency}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Deadline</dt>
                          <dd>{selectedAnalysis.dealTerms.deadline ?? "Not specified"}</dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-slate-500">Deliverables</dt>
                          <dd>
                            {selectedAnalysis.dealTerms.deliverables.length > 0
                              ? selectedAnalysis.dealTerms.deliverables.join(" · ")
                              : "Not specified"}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-slate-500">Usage rights</dt>
                          <dd>
                            {selectedAnalysis.dealTerms.usageRights ?? "Not specified"}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <ListBlock
                        title="Evidence"
                        items={selectedAnalysis.evidence}
                        empty="No quotes extracted yet."
                      />
                      <ListBlock
                        title="Red flags"
                        items={selectedAnalysis.redFlags}
                        empty="No red flags reported."
                      />
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">
                    Run Analyze with AI to score trust, verify the sender domain,
                    and extract deal terms.
                  </p>
                )}
              </article>

              <article className="rounded-3xl border border-white/8 bg-[#10141c]/90 p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-400">
                    Draft Reply (Ready in 5m)
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyDraft()}
                      disabled={!drafts[selectedEmail.id]}
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/8 disabled:opacity-50"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "Copied!" : "Copy Draft"}
                    </button>
                    {drafts[selectedEmail.id] ? (
                      <a
                        href={buildMailtoHref(
                          selectedEmail,
                          drafts[selectedEmail.id] ?? "",
                        )}
                        className="inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/8"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Open in Mail Client
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-500 opacity-50">
                        <Mail className="h-3.5 w-3.5" />
                        Open in Mail Client
                      </span>
                    )}
                    {selectedAnalysis ? (
                      <button
                        type="button"
                        onClick={() => void copyDealBrief()}
                        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          copiedBrief
                            ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                            : "border-white/10 text-slate-200 hover:bg-white/8"
                        }`}
                      >
                        {copiedBrief ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <ClipboardList className="h-3.5 w-3.5" />
                        )}
                        {copiedBrief ? "Copied Brief!" : "Copy Deal Brief"}
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {TONES.map((tone) => (
                    <button
                      key={tone.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void analyzeEmail(selectedEmail.id, tone.id)
                      }
                      className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition ${
                        activeTone[selectedEmail.id] === tone.id
                          ? "bg-teal-400 text-slate-950 ring-teal-300"
                          : "bg-white/5 text-slate-200 ring-white/10 hover:bg-white/10"
                      }`}
                    >
                      {tone.label}
                    </button>
                  ))}
                  {updatingTone ? (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                      Updating draft...
                    </span>
                  ) : null}
                </div>
                <textarea
                  value={drafts[selectedEmail.id] ?? ""}
                  onChange={(event) =>
                    setDrafts((current) => ({
                      ...current,
                      [selectedEmail.id]: event.target.value,
                    }))
                  }
                  placeholder="The AI draft will appear here after analysis."
                  className="mt-3 min-h-44 w-full rounded-2xl border border-white/8 bg-[#0b0e14] p-4 text-sm leading-6 text-slate-200 outline-none placeholder:text-slate-500"
                />
              </article>
            </>
          ) : (
            <div className="rounded-3xl border border-white/8 bg-[#10141c]/90 p-8 text-slate-400">
              Select an email to review it.
            </div>
          )}
        </section>
      </div>

      {arenaModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setArenaModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="arena-metrics-title"
            className="w-full max-w-2xl rounded-3xl border border-white/10 bg-[#10141c] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="arena-metrics-title" className="text-lg font-semibold">
                  Arena Metrics
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Live evaluation from arena/answers.json · {arenaMetrics.model}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArenaModalOpen(false)}
                className="rounded-full p-1.5 text-slate-400 transition hover:bg-white/8 hover:text-white"
                aria-label="Close arena metrics modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-white/8 bg-white/4 px-3 py-3">
                <p className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
                  Total Evaluated
                </p>
                <p className="mt-2 text-lg font-semibold">
                  {arenaMetrics.evaluated}/{arenaMetrics.inboxTotal}
                </p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-white/4 px-3 py-3">
                <p className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
                  Deals Found
                </p>
                <p className="mt-2 text-lg font-semibold text-emerald-300">
                  {arenaMetrics.dealsFound}
                </p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-white/4 px-3 py-3">
                <p className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
                  Scams Flagged
                </p>
                <p className="mt-2 text-lg font-semibold text-rose-300">
                  {arenaMetrics.scamsFlagged}
                </p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-white/4 px-3 py-3">
                <p className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
                  Avg Latency
                </p>
                <p className="mt-2 text-lg font-semibold text-cyan-200">
                  {formatLatencySeconds(arenaMetrics.averageLatencyMs)}
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-white/8 bg-white/4 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
                  Category Breakdown
                </p>
                <p className="text-xs text-slate-400">
                  {arenaMetrics.evaluated} emails
                </p>
              </div>
              <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-white/8">
                {ARENA_CATEGORY_BARS.map((category) => {
                  const count = arenaMetrics.categories[category.id];
                  const width =
                    arenaMetrics.evaluated > 0
                      ? (count / arenaMetrics.evaluated) * 100
                      : 0;
                  if (width <= 0) return null;
                  return (
                    <div
                      key={category.id}
                      className={category.barClass}
                      style={{ width: `${width}%` }}
                      title={`${category.label}: ${count}`}
                    />
                  );
                })}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {ARENA_CATEGORY_BARS.map((category) => {
                  const count = arenaMetrics.categories[category.id];
                  const width =
                    arenaMetrics.evaluated > 0
                      ? Math.round((count / arenaMetrics.evaluated) * 100)
                      : 0;
                  return (
                    <div key={category.id}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className={category.textClass}>{category.label}</span>
                        <span className="text-slate-400">
                          {count} · {width}%
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/8">
                        <div
                          className={`h-full ${category.barClass}`}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/8 bg-white/4 px-4 py-3">
                <p className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
                  Valid MX
                </p>
                <p className="mt-2 text-sm font-semibold text-slate-100">
                  {arenaMetrics.validMxCount}/{arenaMetrics.evaluated} ·{" "}
                  {arenaMetrics.validMxPercent}%
                </p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-white/4 px-4 py-3">
                <p className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
                  Domain Warnings
                </p>
                <p className="mt-2 text-sm font-semibold text-slate-100">
                  {arenaMetrics.domainWarningCount}/{arenaMetrics.evaluated} ·{" "}
                  {arenaMetrics.domainWarningPercent}%
                </p>
              </div>
            </div>

            <p className="mt-4 text-sm leading-6 text-slate-400">
              Hybrid architecture: DNS MX + Levenshtein + Groq multi-model
              cascade. Domain checks run before the model scores trust, extracts
              deal terms, and drafts a reply.
            </p>

            <div className="mt-4 flex justify-end">
              <a
                href="/api/arena-metrics?download=1"
                download="answers.json"
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" />
                Download arena/answers.json
              </a>
            </div>
          </div>
        </div>
      ) : null}

      {rateCardModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rate-card-title"
            className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#10141c] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="rate-card-title" className="text-lg font-semibold">
                  Creator Rate Card
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Edit minimum USD rates. Negotiate will use these values on the
                  next analysis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRateCardModalOpen(false)}
                className="rounded-full p-1.5 text-slate-400 transition hover:bg-white/8 hover:text-white"
                aria-label="Close rate card modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form className="mt-4 space-y-3" onSubmit={saveRateCard}>
              {RATE_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className="block text-xs font-medium uppercase tracking-[0.14em] text-slate-500"
                >
                  {field.label}
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={rateCardDraft[field.key]}
                    onChange={(event) =>
                      setRateCardDraft((current) => ({
                        ...current,
                        [field.key]: event.target.value,
                      }))
                    }
                    className="mt-1.5 w-full rounded-2xl border border-white/8 bg-[#0b0e14] px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-100 outline-none"
                    required
                  />
                </label>
              ))}
              <div className="flex flex-wrap justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetRateCard}
                  className="rounded-full border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/8"
                >
                  Reset to Defaults
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRateCardModalOpen(false)}
                    className="rounded-full border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/8"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-full bg-teal-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-teal-300"
                  >
                    Save Rate Card
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {customModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="custom-email-title"
            className="w-full max-w-xl rounded-3xl border border-white/10 bg-[#10141c] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="custom-email-title" className="text-lg font-semibold">
                  Test Custom Email
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Paste a live brand email to run the same DNS, scam, and rate-card
                  pipeline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="rounded-full p-1.5 text-slate-400 transition hover:bg-white/8 hover:text-white"
                aria-label="Close custom email modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCustomForm(SAMPLE_SCAM)}
                className="rounded-full bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 ring-1 ring-rose-400/30 transition hover:bg-rose-500/25"
              >
                Load Sample Scam
              </button>
              <button
                type="button"
                onClick={() => setCustomForm(SAMPLE_DEAL)}
                className="rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/30 transition hover:bg-emerald-500/25"
              >
                Load Sample Deal
              </button>
            </div>

            <form className="mt-4 space-y-3" onSubmit={(event) => void submitCustomEmail(event)}>
              <label className="block text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
                Sender Name
                <input
                  value={customForm.senderName}
                  onChange={(event) =>
                    setCustomForm((current) => ({
                      ...current,
                      senderName: event.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-2xl border border-white/8 bg-[#0b0e14] px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-100 outline-none"
                  required
                />
              </label>
              <label className="block text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
                Sender Email
                <input
                  type="email"
                  value={customForm.senderEmail}
                  onChange={(event) =>
                    setCustomForm((current) => ({
                      ...current,
                      senderEmail: event.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-2xl border border-white/8 bg-[#0b0e14] px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-100 outline-none"
                  required
                />
              </label>
              <label className="block text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
                Subject
                <input
                  value={customForm.subject}
                  onChange={(event) =>
                    setCustomForm((current) => ({
                      ...current,
                      subject: event.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-2xl border border-white/8 bg-[#0b0e14] px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-100 outline-none"
                  required
                />
              </label>
              <label className="block text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
                Email Body
                <textarea
                  value={customForm.body}
                  onChange={(event) =>
                    setCustomForm((current) => ({
                      ...current,
                      body: event.target.value,
                    }))
                  }
                  className="mt-1.5 min-h-36 w-full rounded-2xl border border-white/8 bg-[#0b0e14] px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-100 outline-none"
                  required
                />
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(false)}
                  className="rounded-full border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/8"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={customSubmitting || isBusy}
                  className="inline-flex items-center gap-2 rounded-full bg-teal-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {customSubmitting ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Analyze Custom Email
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-white/8 bg-white/4 px-4 py-3">
      <div className="flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-slate-500">
        {icon}
        {label}
      </div>
      <p className="mt-2 text-lg font-semibold">{value}</p>
    </div>
  );
}

function InfoTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-white/8 bg-[#0b0e14] p-4">
      <p className="text-xs uppercase tracking-[0.16em] text-slate-500">{label}</p>
      <p className="mt-2 text-sm font-medium text-slate-100">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

function ListBlock({
  title,
  items,
  empty,
}: {
  title: string;
  items: string[];
  empty: string;
}) {
  return (
    <div className="rounded-2xl border border-white/8 bg-[#0b0e14] p-4">
      <p className="text-xs uppercase tracking-[0.16em] text-slate-500">{title}</p>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-2 text-sm text-slate-300">
          {items.map((item) => (
            <li key={item} className="rounded-xl bg-white/4 px-3 py-2">
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
