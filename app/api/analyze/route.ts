import { getEmailById } from "@/lib/data";
import {
  analyzeInboxEmail,
  getFallbackAnalysis,
  MISSING_KEY_MESSAGE,
} from "@/lib/llm";
import {
  AnalyzeRequestSchema,
  AnalyzeResponseSchema,
  type IncomingEmail,
} from "@/lib/schema";

function toCustomIncomingEmail(customEmail: {
  senderName: string;
  senderEmail: string;
  subject: string;
  body: string;
}): IncomingEmail {
  return {
    id: `custom-${crypto.randomUUID()}`,
    senderName: customEmail.senderName,
    senderEmail: customEmail.senderEmail,
    subject: customEmail.subject,
    body: customEmail.body,
    receivedAt: new Date().toISOString(),
  };
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = AnalyzeRequestSchema.safeParse(body);

    if (!parsed.success) {
      return Response.json(
        {
          error:
            "Invalid request. Send { emailId, tone?, rateCard? } or { customEmail: { senderName, senderEmail, subject, body }, tone?, rateCard? }.",
        },
        { status: 400 },
      );
    }

    if (!process.env.GROQ_API_KEY?.trim()) {
      return Response.json({ error: MISSING_KEY_MESSAGE }, { status: 500 });
    }

    const tone = parsed.data.tone;
    let email: IncomingEmail | undefined;

    if ("customEmail" in parsed.data) {
      email = toCustomIncomingEmail(parsed.data.customEmail);
    } else {
      email = getEmailById(parsed.data.emailId);
      if (!email) {
        return Response.json(
          { error: `No email found for id ${parsed.data.emailId}.` },
          { status: 404 },
        );
      }
    }

    try {
      const result = await analyzeInboxEmail(email, tone, parsed.data.rateCard);
      return Response.json(AnalyzeResponseSchema.parse(result));
    } catch (error) {
      const fallback = await getFallbackAnalysis(
        email,
        tone,
        parsed.data.rateCard,
      );
      if (fallback) {
        return Response.json(AnalyzeResponseSchema.parse(fallback));
      }
      throw error;
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected analysis error.";
    const rateLimited =
      message.toLowerCase().includes("429") ||
      message.toLowerCase().includes("rate limit");
    const status = message.includes("GROQ_API_KEY") ? 500 : 502;
    return Response.json(
      {
        error: rateLimited
          ? "Groq is rate-limited and no cached analysis is available yet. Retry in a few seconds."
          : message,
      },
      { status },
    );
  }
}
