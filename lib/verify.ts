import { Resolver, resolveMx } from "node:dns/promises";
import type { DomainVerification } from "./schema";

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (let i = 0; i < a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i + 1;

    for (let j = 0; j < b.length; j += 1) {
      const nextDiagonal = previous[j + 1];
      const substitutionCost = a[i] === b[j] ? 0 : 1;
      previous[j + 1] = Math.min(
        previous[j + 1] + 1,
        previous[j] + 1,
        diagonal + substitutionCost,
      );
      diagonal = nextDiagonal;
    }
  }

  return previous[b.length];
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function extractDomain(senderEmail: string): string {
  const atIndex = senderEmail.lastIndexOf("@");
  if (atIndex === -1) return "";
  return senderEmail.slice(atIndex + 1).trim().toLowerCase();
}

function registrableLabel(domain: string): string {
  const host = domain.replace(/^www\./, "");
  const parts = host.split(".").filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  return parts[parts.length - 2];
}

function similarityRatio(a: string, b: string): number {
  if (!a || !b) return 0;
  const distance = levenshtein(a, b);
  return 1 - distance / Math.max(a.length, b.length);
}

function bestBrandSimilarity(domain: string, claimedBrand: string): number {
  const brand = normalizeToken(claimedBrand);
  if (!brand) return 0;

  const label = registrableLabel(domain);
  const tokens = label.split(/[-_]/).map(normalizeToken).filter(Boolean);
  const joined = normalizeToken(label);
  const candidates = new Set([joined, ...tokens]);

  let best = 0;
  for (const candidate of candidates) {
    best = Math.max(best, similarityRatio(candidate, brand));

    // Compare a sliding window so "gynsharkcollabs" can still match "gymshark".
    if (candidate.length >= brand.length) {
      for (let i = 0; i <= candidate.length - brand.length; i += 1) {
        const window = candidate.slice(i, i + brand.length);
        best = Math.max(best, similarityRatio(window, brand));
      }
    }
  }

  return Number(best.toFixed(3));
}

function domainContainsExactBrand(domain: string, claimedBrand: string): boolean {
  const brand = normalizeToken(claimedBrand);
  const label = normalizeToken(registrableLabel(domain));
  return Boolean(brand) && label.includes(brand);
}

const DNS_TIMEOUT_MS = 1500;

async function lookupMx(domain: string) {
  try {
    return await resolveMx(domain);
  } catch {
    // Node's default resolver can fail on some Windows setups even when
    // system DNS works. Retry with public resolvers, still using resolveMx.
    const resolver = new Resolver();
    resolver.setServers(["8.8.8.8", "1.1.1.1"]);
    return resolver.resolveMx(domain);
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function applyClaimedBrand(
  verification: DomainVerification,
  claimedBrand: string | null,
): DomainVerification {
  const domainWarnings = verification.domainWarnings.filter(
    (warning) =>
      !warning.includes("possible typosquat") &&
      !warning.includes("does not align with claimed brand"),
  );

  let brandSimilarity: number | null = null;
  if (claimedBrand && verification.domain) {
    brandSimilarity = bestBrandSimilarity(verification.domain, claimedBrand);
    const exactBrandMatch = domainContainsExactBrand(
      verification.domain,
      claimedBrand,
    );

    if (!exactBrandMatch && brandSimilarity >= 0.72) {
      domainWarnings.push(
        `Sender domain "${verification.domain}" is similar to claimed brand "${claimedBrand}" but is not an exact brand match. This is a possible typosquat.`,
      );
    } else if (!exactBrandMatch && brandSimilarity < 0.5) {
      domainWarnings.push(
        `Sender domain "${verification.domain}" does not align with claimed brand "${claimedBrand}".`,
      );
    }
  }

  return {
    ...verification,
    brandSimilarity,
    domainWarnings,
  };
}

export async function verifySenderDomain(
  senderEmail: string,
  claimedBrand: string | null,
): Promise<DomainVerification> {
  const domain = extractDomain(senderEmail);
  const domainWarnings: string[] = [];
  let hasValidMx = false;

  if (!domain) {
    domainWarnings.push("Sender email does not contain a valid domain.");
  } else {
    try {
      const records = await withTimeout(lookupMx(domain), DNS_TIMEOUT_MS);
      hasValidMx = records.length > 0;
      if (!hasValidMx) {
        domainWarnings.push(`No MX records were returned for ${domain}.`);
      }
    } catch (error) {
      hasValidMx = false;
      const timedOut =
        error instanceof Error && error.message.includes("Timed out");
      domainWarnings.push(
        timedOut
          ? `MX lookup timed out for ${domain}.`
          : `MX lookup failed for ${domain}.`,
      );
    }
  }

  return applyClaimedBrand(
    {
      domain,
      hasValidMx,
      brandSimilarity: null,
      domainWarnings,
    },
    claimedBrand,
  );
}
