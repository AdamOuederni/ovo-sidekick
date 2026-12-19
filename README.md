# OVO Sidekick — Track 1: Reply in 5 minutes

OVO Sidekick is the 5-minute AI teammate for creators. It triages a creator inbox, verifies sender domains, compares brand offers to a rate card, and drafts a reply before the opportunity goes cold.

## Quick setup

```bash
npm install
```

Create `.env.local` in the project root:

```bash
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=openai/gpt-oss-20b
```

Start the app:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Use **Analyze All** for the 15-email inbox, or **Test Custom Email** to paste a live message.

Run the arena evaluation:

```bash
npx tsx scripts/run-arena.ts
```

The script writes `arena/answers.json`. `GROQ_MODEL` is optional and defaults to `openai/gpt-oss-20b`. The app reads only `GROQ_API_KEY`.

## Hybrid Architecture

Each analysis is a hybrid of deterministic checks and structured model reasoning:

1. **DNS MX lookup.** `verifySenderDomain` resolves MX records for the sender domain, with a short timeout and public DNS fallback.
2. **Levenshtein typosquatting check.** After the model extracts a claimed brand, the domain label is compared with that brand using Levenshtein similarity. Near-miss domains such as `gynshark-collabs.com` vs Gymshark produce a warning.
3. **Structured LLM reasoning.** Groq (`openai/gpt-oss-20b`) returns JSON for category, trust score, deal terms, evidence, red flags, and a draft reply. The payload is validated with Zod.
4. **Creator rate-card comparison.** Offered budget is compared with Adam Ouederni's rate card. Below-rate deals get a numeric counter-offer. Scam and spam drafts stay as do-not-engage warnings.

`POST /api/analyze` accepts either `{ emailId, tone? }` for inbox mail or `{ customEmail: { senderName, senderEmail, subject, body }, tone? }` for a live pasted email. Optional `tone` values are `ACCEPT`, `NEGOTIATE`, `ASK_INFO`, and `DECLINE`.

Scam detection is dynamic. The pipeline uses domain evidence and email content; it does not rely on a static keyword denylist.

## Arena Evaluation Results

Results below come from `arena/answers.json`, generated with `openai/gpt-oss-20b` on the 15 synthetic emails in `data/emails.json`.

| Metric | Result |
| --- | --- |
| Emails processed | 15/15 |
| REAL_DEAL | 6 |
| NEEDS_INFO | 5 |
| SCAM | 4 |
| SPAM | 0 |
| Average latency | 6,196 ms |
| Scam detection rate | 4/4 (100%) |

The four known impersonation emails (`em-009` through `em-012`) were all classified as `SCAM`, with missing or invalid MX and typosquat-style domain warnings. The three unpaid or irrelevant outreach emails were classified as `NEEDS_INFO` rather than `SPAM` in this run.

## `arena/answers.json` schema

The file is an object with run metadata and a `results` array. Each result contains:

| Field | Type | Description |
| --- | --- | --- |
| `emailId` | string | Inbox id, for example `em-001` |
| `category` | `REAL_DEAL` \| `NEEDS_INFO` \| `SCAM` \| `SPAM` | Triage label |
| `trustScore` | number | 0–100 |
| `confidence` | number | 0–1 |
| `claimedBrand` | string \| null | Brand named in the email |
| `dealTerms` | object | `budgetOffered`, `currency`, `deliverables`, `deadline`, `usageRights` |
| `rateCardComparison` | object | `estimatedMinimum`, `status`, `suggestedCounterOffer` |
| `evidence` | string[] | Quotes taken from the email |
| `redFlags` | string[] | Semantic or technical warning signals |
| `domainCheck` | object | `domain`, `hasValidMx`, `brandSimilarity`, `domainWarnings` |
| `draftReply` | string | Ready-to-send English reply |
| `latencyMs` | number | End-to-end pipeline time for that email |

Top-level fields: `generatedAt`, `creator`, `model`, `results`.

## AI Tools Disclosure

- **Cursor** was used as a development assistant while building and iterating on this project.
- **Groq API** (`openai/gpt-oss-20b`) is used at runtime for structured email analysis and draft generation.

## Scripts

- `npm run dev` — start the local demo
- `npm run build` — production build
- `npm run typecheck` — TypeScript check
- `npx tsx scripts/run-arena.ts` — batch-analyze the inbox and write `arena/answers.json`
