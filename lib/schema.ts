import { z } from "zod";

export const EmailCategorySchema = z.enum([
  "REAL_DEAL",
  "NEEDS_INFO",
  "SCAM",
  "SPAM",
]);

export const ReplyToneSchema = z.enum([
  "ACCEPT",
  "NEGOTIATE",
  "ASK_INFO",
  "DECLINE",
]);

export const RateCardStatusSchema = z.enum([
  "ABOVE",
  "BELOW",
  "FAIR",
  "UNKNOWN",
]);

const NullableNumberSchema = z.preprocess((value) => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return value;
}, z.number().nullable());

export const DealTermsSchema = z.object({
  budgetOffered: NullableNumberSchema,
  currency: z.string(),
  deliverables: z.array(z.string()),
  deadline: z.string().nullable(),
  usageRights: z.string().nullable(),
});

export const RateCardComparisonSchema = z.object({
  estimatedMinimum: NullableNumberSchema,
  status: RateCardStatusSchema,
  suggestedCounterOffer: NullableNumberSchema,
});

export const EmailAnalysisSchema = z.object({
  category: EmailCategorySchema,
  trustScore: z.coerce.number().min(0).max(100),
  confidence: z.coerce.number().min(0).max(1),
  claimedBrand: z.string().nullable(),
  dealTerms: DealTermsSchema,
  rateCardComparison: RateCardComparisonSchema,
  evidence: z.array(z.string()),
  redFlags: z.array(z.string()),
  draftReply: z.string(),
});

export const QuickExtractionSchema = z.object({
  claimedBrand: z.string().nullable(),
  intentSummary: z.string(),
});

export const IncomingEmailSchema = z.object({
  id: z.string(),
  senderName: z.string(),
  senderEmail: z.string(),
  subject: z.string(),
  body: z.string(),
  receivedAt: z.string(),
});

export const RateCardSchema = z.object({
  tiktok: z.number().positive(),
  reel: z.number().positive(),
  youtubeIntegration: z.number().positive(),
  story: z.number().positive(),
});

export const CreatorProfileSchema = z.object({
  name: z.string(),
  niche: z.string(),
  followers: z.number(),
  email: z.string(),
  rateCard: RateCardSchema,
  blockedCategories: z.array(z.string()),
  tonePreference: z.string(),
});

export const CustomEmailInputSchema = z.object({
  senderName: z.string().trim().min(1),
  senderEmail: z.string().trim().min(1),
  subject: z.string().trim().min(1),
  body: z.string().trim().min(1),
});

export const AnalyzeByIdRequestSchema = z.object({
  emailId: z.string().min(1),
  tone: ReplyToneSchema.optional(),
  rateCard: RateCardSchema.optional(),
});

export const AnalyzeCustomRequestSchema = z.object({
  customEmail: CustomEmailInputSchema,
  tone: ReplyToneSchema.optional(),
  rateCard: RateCardSchema.optional(),
});

export const AnalyzeRequestSchema = z.union([
  AnalyzeCustomRequestSchema,
  AnalyzeByIdRequestSchema,
]);

export const DomainVerificationSchema = z.object({
  domain: z.string(),
  hasValidMx: z.boolean(),
  brandSimilarity: z.number().nullable(),
  domainWarnings: z.array(z.string()),
});

export const AnalyzeResponseSchema = EmailAnalysisSchema.extend({
  emailId: z.string(),
  verification: DomainVerificationSchema,
});

export type EmailCategory = z.infer<typeof EmailCategorySchema>;
export type ReplyTone = z.infer<typeof ReplyToneSchema>;
export type EmailAnalysis = z.infer<typeof EmailAnalysisSchema>;
export type QuickExtraction = z.infer<typeof QuickExtractionSchema>;
export type IncomingEmail = z.infer<typeof IncomingEmailSchema>;
export type CreatorProfile = z.infer<typeof CreatorProfileSchema>;
export type DomainVerification = z.infer<typeof DomainVerificationSchema>;
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;
export type CustomEmailInput = z.infer<typeof CustomEmailInputSchema>;
export type RateCard = z.infer<typeof RateCardSchema>;
