import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import sharp from "sharp";
import { z } from "zod";
import type { AssetItem } from "../schemas/types.js";
import {
  isDirectCliInvocation,
  padSlideNumber,
  readManifest,
  resolveSafeChildPath,
  writeFileAtomic,
  writeManifest,
} from "./lib/manifest.js";

export const WATERMARK_DOMAIN_BLOCKLIST = [
  "shutterstock.com",
  "gettyimages.com",
  "istockphoto.com",
  "alamy.com",
  "123rf.com",
  "dreamstime.com",
  "depositphotos.com",
  "vecteezy.com",
] as const;

export const WebSearchProviderSchema = z.enum([
  "unsplash",
  "pexels",
  "serper",
  "tavily",
]);
export type WebSearchProvider = z.infer<typeof WebSearchProviderSchema>;

const MIN_WIDTH_PX = 1000;
const MIN_HEIGHT_PX = 560;
const MAX_SEARCH_CANDIDATES = 5;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
const MAX_REDIRECT_HOPS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

interface SearchCandidate {
  url: string;
  credit?: string;
}

type CandidateVerificationResult =
  | {
      ok: true;
      outputBuffer: Buffer;
      ext: "png" | "jpg";
      finalUrl: string;
      credit: string;
    }
  | {
      ok: false;
      reason: string;
    };

function normalizeHostname(rawHostname: string): string {
  return rawHostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
}

function isPrivateIpv4Octets(a: number, b: number): boolean {
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 || // 10.0.0.0/8 (RFC 1918)
    a === 127 || // 127.0.0.0/8 (loopback)
    (a === 169 && b === 254) || // 169.254.0.0/16 (link-local / cloud metadata)
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 (RFC 1918)
    (a === 192 && b === 168) || // 192.168.0.0/16 (RFC 1918)
    (a === 100 && b >= 64 && b <= 127) // 100.64.0.0/10 (CGNAT)
  );
}

function parseIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

export function isPrivateOrLoopbackHost(rawHostname: string): boolean {
  const host = normalizeHostname(rawHostname);
  if (!host) return true;

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::" ||
    host === "::1"
  ) {
    return true;
  }

  const ipv4 = parseIpv4(host);
  if (ipv4) {
    return isPrivateIpv4Octets(ipv4[0], ipv4[1]);
  }

  // IPv6 unique local (fc00::/7) and link-local (fe80::/10)
  if (/^(fc|fd)[0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) {
    return true;
  }

  // IPv4-mapped IPv6: dotted (::ffff:127.0.0.1) or Node URL hex-normalized (::ffff:7f00:1)
  if (host.startsWith("::ffff:")) {
    const mapped = host.slice("::ffff:".length);
    const mappedIpv4 = parseIpv4(mapped);
    if (mappedIpv4) {
      return isPrivateIpv4Octets(mappedIpv4[0], mappedIpv4[1]);
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1]!, 16);
      const a = (hi >> 8) & 0xff;
      const b = hi & 0xff;
      return isPrivateIpv4Octets(a, b);
    }
    return true;
  }

  return false;
}

export function isBlockedDomain(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return true;
    }
    const hostname = normalizeHostname(parsed.hostname);
    return WATERMARK_DOMAIN_BLOCKLIST.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
    );
  } catch {
    return true;
  }
}

function validateRemoteUrl(urlStr: string, contextLabel: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    return `Invalid image URL (${contextLabel}): ${urlStr}`;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return `Unsupported URL protocol (${contextLabel}): ${urlStr}`;
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return `Blocked private or loopback host (${contextLabel}): ${urlStr}`;
  }
  if (isBlockedDomain(urlStr)) {
    return contextLabel === "redirect"
      ? `Blocked watermarked stock domain after redirect: ${urlStr}`
      : `Blocked watermarked stock domain: ${urlStr}`;
  }
  return null;
}

function assertWebFetchEligibleRoute(item: AssetItem): void {
  const allowed =
    item.route === "WEB_SEARCH" ||
    (item.route === "USER_REQUEST" &&
      item.status === "NEEDS_USER_ACTION" &&
      Boolean(item.fallbackReason));
  if (!allowed) {
    throw new Error(
      `Asset "${item.id}" has route "${item.route}" (status "${item.status}"), expected "WEB_SEARCH" (or downgraded "USER_REQUEST" pending retry).`
    );
  }
}

function sanitizeCredit(creditText: string | undefined, urlStr: string): string {
  const cleaned = creditText?.trim().replace(/\s+/g, " ");
  if (cleaned) {
    return cleaned;
  }
  return new URL(urlStr).hostname;
}

function appendCreditIdempotent(creditsPath: string, creditLine: string): void {
  const existing = fs.existsSync(creditsPath)
    ? fs.readFileSync(creditsPath, "utf-8")
    : "# Visual Asset Attribution & Credits\n\n";
  const targetLine = creditLine.trim();
  const existingLines = existing.split(/\r?\n/).map((line) => line.trim());
  if (existingLines.includes(targetLine)) {
    return;
  }
  const separator = existing.endsWith("\n") || existing.length === 0 ? "" : "\n";
  writeFileAtomic(creditsPath, `${existing}${separator}${creditLine}`);
}

async function cancelBodySafely(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    // Ignore body cancellation errors on early abort.
  }
}

async function readResponseBufferWithLimit(
  res: Response,
  maxBytes: number
): Promise<Buffer> {
  const declaredLen = Number(res.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    await cancelBodySafely(res);
    throw new Error(`Image exceeds maximum allowed size (${maxBytes} bytes).`);
  }

  if (!res.body) {
    const arr = Buffer.from(await res.arrayBuffer());
    if (arr.byteLength > maxBytes) {
      throw new Error(`Image exceeds maximum allowed size (${maxBytes} bytes).`);
    }
    return arr;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error(`Image exceeds maximum allowed size (${maxBytes} bytes).`);
    }
    chunks.push(value);
  }

  return Buffer.concat(chunks, total);
}

async function verifyRemoteImageCandidate(params: {
  imageUrl: string;
  creditText?: string;
  fetchImpl: typeof fetch;
}): Promise<CandidateVerificationResult> {
  const { imageUrl, creditText, fetchImpl } = params;

  const initialError = validateRemoteUrl(imageUrl, "initial URL");
  if (initialError) {
    return { ok: false, reason: initialError };
  }

  let currentUrl = imageUrl;
  let finalResponse: Response | null = null;

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const res = await fetchImpl(currentUrl, {
        headers: { "User-Agent": "slide-storyteller-asset-fetcher/1.0" },
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (REDIRECT_STATUSES.has(res.status)) {
        const location = res.headers.get("location");
        await cancelBodySafely(res);
        if (!location) {
          return {
            ok: false,
            reason: `HTTP ${res.status} redirect missing Location header for ${currentUrl}`,
          };
        }
        if (hop === MAX_REDIRECT_HOPS) {
          return {
            ok: false,
            reason: `Too many redirects (>${MAX_REDIRECT_HOPS}) while fetching ${imageUrl}`,
          };
        }
        const nextUrl = new URL(location, currentUrl).toString();
        const redirectError = validateRemoteUrl(nextUrl, "redirect");
        if (redirectError) {
          return { ok: false, reason: redirectError };
        }
        currentUrl = nextUrl;
        continue;
      }

      // Also inspect res.url when an adapter/environment followed redirects automatically
      if (res.url) {
        const resolvedError = validateRemoteUrl(res.url, "redirect");
        if (resolvedError) {
          await cancelBodySafely(res);
          return { ok: false, reason: resolvedError };
        }
        currentUrl = res.url;
      }

      finalResponse = res;
      break;
    }
  } catch (err) {
    return {
      ok: false,
      reason: `Network error while fetching image: ${(err as Error).message}`,
    };
  }

  if (!finalResponse) {
    return { ok: false, reason: `Failed to resolve image response for ${imageUrl}` };
  }

  let buffer: Buffer;
  try {
    if (!finalResponse.ok) {
      await cancelBodySafely(finalResponse);
      return {
        ok: false,
        reason: `HTTP ${finalResponse.status} while fetching ${currentUrl}`,
      };
    }
    const contentType = finalResponse.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("image/")) {
      await cancelBodySafely(finalResponse);
      return {
        ok: false,
        reason: `URL did not return an image (content-type: ${contentType})`,
      };
    }
    buffer = await readResponseBufferWithLimit(finalResponse, MAX_IMAGE_BYTES);
  } catch (err) {
    return {
      ok: false,
      reason: `Network error while fetching image: ${(err as Error).message}`,
    };
  }

  try {
    const meta = await sharp(buffer).metadata();
    if (
      !meta.width ||
      !meta.height ||
      meta.width < MIN_WIDTH_PX ||
      meta.height < MIN_HEIGHT_PX
    ) {
      return {
        ok: false,
        reason: `Resolution too low (${meta.width ?? 0}x${meta.height ?? 0}px; minimum required is ${MIN_WIDTH_PX}x${MIN_HEIGHT_PX}px).`,
      };
    }

    const keepAsPng = meta.format === "png" || Boolean(meta.hasAlpha);
    const ext: "png" | "jpg" = keepAsPng ? "png" : "jpg";
    const outputBuffer =
      meta.format === "png" || (meta.format === "jpeg" && !keepAsPng)
        ? buffer
        : keepAsPng
          ? await sharp(buffer).png().toBuffer()
          : await sharp(buffer).jpeg({ quality: 92 }).toBuffer();

    return {
      ok: true,
      outputBuffer,
      ext,
      finalUrl: currentUrl,
      credit: sanitizeCredit(creditText, currentUrl),
    };
  } catch (err) {
    return {
      ok: false,
      reason: `Failed to inspect image metadata: ${(err as Error).message}`,
    };
  }
}

function persistVerifiedImage(params: {
  resolvedProjectDir: string;
  manifestPath: string;
  assetId: string;
  verified: Extract<CandidateVerificationResult, { ok: true }>;
}): { status: "READY"; file: string } {
  const { resolvedProjectDir, manifestPath, assetId, verified } = params;
  const manifest = readManifest(manifestPath);
  const item = manifest.items.find((i) => i.id === assetId);
  if (!item) {
    throw new Error(`Asset ID not found: ${assetId}`);
  }

  const relPath = `assets/slide-${padSlideNumber(item.slideNumber)}-web.${verified.ext}`;
  const absPath = resolveSafeChildPath(resolvedProjectDir, relPath);
  writeFileAtomic(absPath, verified.outputBuffer);

  item.route = "WEB_SEARCH";
  item.status = "READY";
  item.targetFile = relPath;
  item.sourceUrl = verified.finalUrl;
  item.credit = verified.credit;
  delete item.fallbackReason;
  writeManifest(manifestPath, manifest);

  const creditsPath = path.join(resolvedProjectDir, "assets", "credits.md");
  const creditLine = `- **Slide ${item.slideNumber}** (\`${relPath}\`): ${item.credit} — ${verified.finalUrl}\n`;
  appendCreditIdempotent(creditsPath, creditLine);

  return { status: "READY", file: relPath };
}

function downgradeItem(
  manifestPath: string,
  assetId: string,
  reason: string
): { status: "FALLBACK_USER_REQUEST"; reason: string } {
  const manifest = readManifest(manifestPath);
  const item = manifest.items.find((i) => i.id === assetId);
  if (!item) {
    throw new Error(`Asset ID not found: ${assetId}`);
  }
  item.route = "USER_REQUEST";
  item.status = "NEEDS_USER_ACTION";
  item.fallbackReason = reason;
  delete item.sourceUrl;
  delete item.credit;
  if (item.targetFile && /-web\./i.test(item.targetFile)) {
    delete item.targetFile;
  }
  writeManifest(manifestPath, manifest);
  return { status: "FALLBACK_USER_REQUEST", reason };
}

export async function downloadAndVerifyImage(params: {
  projectDir: string;
  assetId: string;
  imageUrl: string;
  creditText?: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  status: "READY" | "FALLBACK_USER_REQUEST";
  reason?: string;
  file?: string;
}> {
  const { projectDir, assetId, imageUrl, creditText } = params;
  const fetchImpl = params.fetchImpl ?? fetch;
  const resolvedProjectDir = path.resolve(projectDir);
  const manifestPath = path.join(resolvedProjectDir, "final", "04-asset-manifest.json");
  const manifest = readManifest(manifestPath);
  const item = manifest.items.find((i) => i.id === assetId);
  if (!item) {
    throw new Error(`Asset ID not found: ${assetId}`);
  }
  assertWebFetchEligibleRoute(item);

  const verified = await verifyRemoteImageCandidate({
    imageUrl,
    creditText,
    fetchImpl,
  });

  if (!verified.ok) {
    return downgradeItem(manifestPath, assetId, verified.reason);
  }

  return persistVerifiedImage({
    resolvedProjectDir,
    manifestPath,
    assetId,
    verified,
  });
}

const PROVIDER_ENV_KEYS: Record<WebSearchProvider, string> = {
  unsplash: "UNSPLASH_ACCESS_KEY",
  pexels: "PEXELS_API_KEY",
  serper: "SERPER_API_KEY",
  tavily: "TAVILY_API_KEY",
};

async function fetchSearchCandidates(params: {
  provider: WebSearchProvider;
  query: string;
  apiKey: string;
  fetchImpl: typeof fetch;
}): Promise<SearchCandidate[]> {
  const { provider, query, apiKey, fetchImpl } = params;

  switch (provider) {
    case "unsplash": {
      const endpoint = new URL("https://api.unsplash.com/search/photos");
      endpoint.searchParams.set("query", query);
      endpoint.searchParams.set("per_page", String(MAX_SEARCH_CANDIDATES));
      endpoint.searchParams.set("orientation", "landscape");

      const res = await fetchImpl(endpoint.toString(), {
        headers: { Authorization: `Client-ID ${apiKey}` },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Unsplash search failed with HTTP ${res.status}`);
      const json = (await res.json()) as {
        results?: Array<{
          urls?: { full?: string; regular?: string };
          user?: { name?: string };
        }>;
      };
      return (json.results ?? [])
        .map((r) => ({
          url: r.urls?.regular ?? r.urls?.full ?? "",
          credit: r.user?.name ? `${r.user.name} / Unsplash` : "Unsplash",
        }))
        .filter((c) => Boolean(c.url))
        .slice(0, MAX_SEARCH_CANDIDATES);
    }

    case "pexels": {
      const endpoint = new URL("https://api.pexels.com/v1/search");
      endpoint.searchParams.set("query", query);
      endpoint.searchParams.set("per_page", String(MAX_SEARCH_CANDIDATES));
      endpoint.searchParams.set("orientation", "landscape");

      const res = await fetchImpl(endpoint.toString(), {
        headers: { Authorization: apiKey },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Pexels search failed with HTTP ${res.status}`);
      const json = (await res.json()) as {
        photos?: Array<{
          src?: { large2x?: string; original?: string };
          photographer?: string;
        }>;
      };
      return (json.photos ?? [])
        .map((p) => ({
          url: p.src?.large2x ?? p.src?.original ?? "",
          credit: p.photographer ? `${p.photographer} / Pexels` : "Pexels",
        }))
        .filter((c) => Boolean(c.url))
        .slice(0, MAX_SEARCH_CANDIDATES);
    }

    case "serper": {
      const res = await fetchImpl("https://google.serper.dev/images", {
        method: "POST",
        headers: {
          "X-API-KEY": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ q: query, num: MAX_SEARCH_CANDIDATES }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Serper search failed with HTTP ${res.status}`);
      const json = (await res.json()) as {
        images?: Array<{ imageUrl?: string; source?: string; domain?: string }>;
      };
      return (json.images ?? [])
        .map((img) => ({
          url: img.imageUrl ?? "",
          credit: img.source ?? img.domain,
        }))
        .filter((c) => Boolean(c.url))
        .slice(0, MAX_SEARCH_CANDIDATES);
    }

    case "tavily": {
      const res = await fetchImpl("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          include_images: true,
          max_results: MAX_SEARCH_CANDIDATES,
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Tavily search failed with HTTP ${res.status}`);
      const json = (await res.json()) as {
        images?: Array<string | { url?: string; description?: string }>;
      };
      return (json.images ?? [])
        .map((img) =>
          typeof img === "string"
            ? { url: img }
            : { url: img.url ?? "", credit: img.description }
        )
        .filter((c) => Boolean(c.url))
        .slice(0, MAX_SEARCH_CANDIDATES);
    }
  }
}

export async function searchAndFetchWebImage(params: {
  projectDir: string;
  assetId: string;
  provider: WebSearchProvider;
  query?: string;
  apiKey?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<{
  status: "READY" | "FALLBACK_USER_REQUEST";
  reason?: string;
  file?: string;
  attemptedUrls: string[];
}> {
  const { projectDir, assetId, provider } = params;
  const env = params.env ?? process.env;
  const fetchImpl = params.fetchImpl ?? fetch;
  const resolvedProjectDir = path.resolve(projectDir);
  const manifestPath = path.join(resolvedProjectDir, "final", "04-asset-manifest.json");
  const manifest = readManifest(manifestPath);
  const item = manifest.items.find((i) => i.id === assetId);
  if (!item) {
    throw new Error(`Asset ID not found: ${assetId}`);
  }
  assertWebFetchEligibleRoute(item);

  const query = (params.query ?? item.searchQuery ?? "").trim();
  if (!query) {
    const fb = downgradeItem(
      manifestPath,
      assetId,
      `Missing searchQuery for search provider "${provider}".`
    );
    return { ...fb, attemptedUrls: [] };
  }

  const envKeyName = PROVIDER_ENV_KEYS[provider];
  const apiKey = (params.apiKey ?? env[envKeyName] ?? "").trim();
  if (!apiKey) {
    const fb = downgradeItem(
      manifestPath,
      assetId,
      `Missing ${envKeyName} for web search provider "${provider}".`
    );
    return { ...fb, attemptedUrls: [] };
  }

  let candidates: SearchCandidate[];
  try {
    candidates = await fetchSearchCandidates({
      provider,
      query,
      apiKey,
      fetchImpl,
    });
  } catch (err) {
    const fb = downgradeItem(
      manifestPath,
      assetId,
      `Web search error (${provider}): ${(err as Error).message}`
    );
    return { ...fb, attemptedUrls: [] };
  }

  if (candidates.length === 0) {
    const fb = downgradeItem(
      manifestPath,
      assetId,
      `No image candidates returned by ${provider} for query "${query}".`
    );
    return { ...fb, attemptedUrls: [] };
  }

  const attemptedUrls: string[] = [];
  const failureReasons: string[] = [];

  for (const candidate of candidates.slice(0, MAX_SEARCH_CANDIDATES)) {
    attemptedUrls.push(candidate.url);
    const verified = await verifyRemoteImageCandidate({
      imageUrl: candidate.url,
      creditText: candidate.credit,
      fetchImpl,
    });
    if (verified.ok) {
      const persisted = persistVerifiedImage({
        resolvedProjectDir,
        manifestPath,
        assetId,
        verified,
      });
      return {
        status: persisted.status,
        file: persisted.file,
        attemptedUrls,
      };
    }
    failureReasons.push(verified.reason);
  }

  const summaryReason = `All ${attemptedUrls.length} ${provider} candidates failed quality gates. Last reason: ${
    failureReasons[failureReasons.length - 1] ?? "Unknown error"
  }`;
  const fb = downgradeItem(manifestPath, assetId, summaryReason);
  return { ...fb, attemptedUrls };
}

export interface FetchCliArgs {
  projectDir: string;
  assetId: string;
  directUrl?: string;
  searchProvider?: WebSearchProvider;
  query?: string;
  creditText?: string;
}

export function parseFetchCliArgs(argv: string[]): FetchCliArgs {
  const { values, positionals } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      project: { type: "string" },
      id: { type: "string" },
      url: { type: "string" },
      "search-provider": { type: "string" },
      query: { type: "string" },
      credit: { type: "string" },
    },
  });

  if (positionals.length > 0 || !values.project || !values.id) {
    throw new Error(
      "Usage: npx tsx scripts/fetch-web-image.ts --project <workspace/slug> --id <asset_id> [--url <direct_url> | --search-provider <unsplash|pexels|serper|tavily>] [--query <text>] [--credit <text>]"
    );
  }

  if (values.url && values["search-provider"]) {
    throw new Error(
      "--url and --search-provider are mutually exclusive; pass only one."
    );
  }

  const searchProvider = values["search-provider"]
    ? WebSearchProviderSchema.parse(values["search-provider"])
    : undefined;

  return {
    projectDir: values.project,
    assetId: values.id,
    directUrl: values.url,
    searchProvider,
    query: values.query,
    creditText: values.credit,
  };
}

async function runCli(): Promise<void> {
  dotenv.config();
  const args = parseFetchCliArgs(process.argv.slice(2));

  if (args.directUrl) {
    const result = await downloadAndVerifyImage({
      projectDir: args.projectDir,
      assetId: args.assetId,
      imageUrl: args.directUrl,
      creditText: args.creditText,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const manifestPath = path.join(
    path.resolve(args.projectDir),
    "final",
    "04-asset-manifest.json"
  );
  const manifest = readManifest(manifestPath);
  const item = manifest.items.find((i) => i.id === args.assetId);
  if (!item) {
    throw new Error(`Asset ID not found: ${args.assetId}`);
  }
  assertWebFetchEligibleRoute(item);

  const resolvedProviderRaw =
    args.searchProvider ?? process.env.WEB_SEARCH_PROVIDER?.trim();
  if (resolvedProviderRaw) {
    const provider = WebSearchProviderSchema.parse(resolvedProviderRaw);
    const result = await searchAndFetchWebImage({
      projectDir: args.projectDir,
      assetId: args.assetId,
      provider,
      query: args.query,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (item.sourceUrl) {
    const result = await downloadAndVerifyImage({
      projectDir: args.projectDir,
      assetId: args.assetId,
      imageUrl: item.sourceUrl,
      creditText: args.creditText ?? item.credit,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const fallback = downgradeItem(
    manifestPath,
    args.assetId,
    "No --url, manifest sourceUrl, or --search-provider / WEB_SEARCH_PROVIDER configured."
  );
  console.log(JSON.stringify(fallback, null, 2));
}

if (isDirectCliInvocation(import.meta.url)) {
  runCli().catch((err) => {
    console.error(`Error: ${(err as Error).message}`);
    process.exit(1);
  });
}
