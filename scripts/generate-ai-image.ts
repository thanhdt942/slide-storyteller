import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import sharp from "sharp";
import { z } from "zod";
import type { AspectRatio, AssetItem } from "../schemas/types.js";
import {
  isDirectCliInvocation,
  padSlideNumber,
  readManifest,
  resolveSafeChildPath,
  writeFileAtomic,
  writeManifest,
} from "./lib/manifest.js";

export const ImageGenProviderSchema = z.enum(["gemini", "openai", "fal", "dry-run"]);
export type ImageGenProvider = z.infer<typeof ImageGenProviderSchema>;

export const MANDATORY_NEGATIVE_SUFFIX =
  "Strict rules: no text, no letters, no numbers, no UI labels, no watermark, clean presentation-ready composition.";

const REQUEST_TIMEOUT_MS = 60_000;
const FAL_MODEL_PATTERN = /^[a-zA-Z0-9._-]+(\/[a-zA-Z0-9._-]+)*$/;

interface ProviderGenerateContext {
  prompt: string;
  aspectRatio: AspectRatio;
  env: NodeJS.ProcessEnv;
  fetchImpl: typeof fetch;
}

type LiveProviderName = Exclude<ImageGenProvider, "dry-run">;
type LiveProviderAdapter = (ctx: ProviderGenerateContext) => Promise<Buffer>;

const OPENAI_SIZE_MAP: Record<AspectRatio, string> = {
  "16:9": "1536x1024",
  "4:3": "1536x1024",
  "1:1": "1024x1024",
  "9:16": "1024x1536",
};

const FAL_SIZE_MAP: Record<AspectRatio, string> = {
  "16:9": "landscape_16_9",
  "4:3": "landscape_4_3",
  "1:1": "square_hd",
  "9:16": "portrait_16_9",
};

export function composeStyledPrompt(artDirectionContent: string, item: AssetItem): string {
  const cleanedArtDirection = artDirectionContent
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
  const subjectPrompt = (item.aiPrompt ?? item.description).trim();
  if (!subjectPrompt) {
    throw new Error(`Asset "${item.id}" has neither aiPrompt nor description.`);
  }

  return [
    "=== VISUAL STYLE LOCK (ART DIRECTION) ===",
    cleanedArtDirection,
    "",
    "=== SLIDE VISUAL SUBJECT ===",
    `Slide ${padSlideNumber(item.slideNumber)} (${item.aspectRatio}): ${subjectPrompt}`,
    "",
    "=== MANDATORY CONSTRAINTS ===",
    MANDATORY_NEGATIVE_SUFFIX,
  ].join("\n");
}

async function generateWithGemini(ctx: ProviderGenerateContext): Promise<Buffer> {
  const apiKey = ctx.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY for provider "gemini".');
  }
  const model = ctx.env.GEMINI_IMAGE_MODEL?.trim() || "imagen-3.0-generate-002";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:predict`;

  const res = await ctx.fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      instances: [{ prompt: ctx.prompt }],
      parameters: {
        sampleCount: 1,
        aspectRatio: ctx.aspectRatio,
      },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Gemini image API failed (HTTP ${res.status}): ${detail.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    predictions?: Array<{ bytesBase64Encoded?: string }>;
  };
  const b64 = json.predictions?.[0]?.bytesBase64Encoded;
  if (!b64) {
    throw new Error("Gemini image API returned no image payload.");
  }
  return Buffer.from(b64, "base64");
}

async function generateWithOpenAI(ctx: ProviderGenerateContext): Promise<Buffer> {
  const apiKey = ctx.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('Missing OPENAI_API_KEY for provider "openai".');
  }
  const model = ctx.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-1";

  const res = await ctx.fetchImpl("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      prompt: ctx.prompt,
      size: OPENAI_SIZE_MAP[ctx.aspectRatio],
      n: 1,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`OpenAI image API failed (HTTP ${res.status}): ${detail.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const first = json.data?.[0];
  if (first?.b64_json) {
    return Buffer.from(first.b64_json, "base64");
  }
  if (first?.url) {
    const imgRes = await ctx.fetchImpl(first.url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!imgRes.ok) {
      throw new Error(`Failed to download OpenAI generated image (HTTP ${imgRes.status}).`);
    }
    return Buffer.from(await imgRes.arrayBuffer());
  }
  throw new Error("OpenAI image API returned neither b64_json nor url.");
}

async function generateWithFal(ctx: ProviderGenerateContext): Promise<Buffer> {
  const apiKey = ctx.env.FAL_KEY?.trim();
  if (!apiKey) {
    throw new Error('Missing FAL_KEY for provider "fal".');
  }
  const model = ctx.env.FAL_IMAGE_MODEL?.trim() || "fal-ai/flux-pro/v1.1";
  const segments = model.split("/");
  if (
    !FAL_MODEL_PATTERN.test(model) ||
    segments.some((seg) => seg === "." || seg === "..")
  ) {
    throw new Error(
      `Invalid FAL_IMAGE_MODEL "${model}". Expected a slash-delimited fal model identifier (e.g., fal-ai/flux-pro/v1.1).`
    );
  }

  const res = await ctx.fetchImpl(`https://fal.run/${model}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Key ${apiKey}`,
    },
    body: JSON.stringify({
      prompt: ctx.prompt,
      image_size: FAL_SIZE_MAP[ctx.aspectRatio],
      num_images: 1,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`fal.ai image API failed (HTTP ${res.status}): ${detail.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    images?: Array<{ url?: string }>;
  };
  const imageUrl = json.images?.[0]?.url;
  if (!imageUrl) {
    throw new Error("fal.ai image API returned no image URL.");
  }

  const imgRes = await ctx.fetchImpl(imageUrl, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!imgRes.ok) {
    throw new Error(`Failed to download fal.ai generated image (HTTP ${imgRes.status}).`);
  }
  return Buffer.from(await imgRes.arrayBuffer());
}

const LIVE_PROVIDERS: Record<LiveProviderName, LiveProviderAdapter> = {
  gemini: generateWithGemini,
  openai: generateWithOpenAI,
  fal: generateWithFal,
};

function resolveProvider(params: {
  provider?: ImageGenProvider;
  dryRun?: boolean;
  env: NodeJS.ProcessEnv;
}): ImageGenProvider {
  if (params.dryRun) {
    return "dry-run";
  }
  const raw = params.provider ?? params.env.IMAGE_GEN_PROVIDER?.trim();
  if (!raw) {
    throw new Error(
      'No image generation provider configured. Pass --dry-run, --provider <gemini|openai|fal|dry-run>, or set IMAGE_GEN_PROVIDER in .env.'
    );
  }
  const parsed = ImageGenProviderSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Unsupported image generation provider "${raw}". Expected one of: gemini, openai, fal, dry-run.`
    );
  }
  return parsed.data;
}

export async function generateAiImage(params: {
  projectDir: string;
  assetId: string;
  provider?: ImageGenProvider;
  dryRun?: boolean;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<{
  status: "READY" | "APPROVED";
  provider: ImageGenProvider;
  file: string;
  prompt: string;
}> {
  const resolvedProjectDir = path.resolve(params.projectDir);
  const manifestPath = path.join(resolvedProjectDir, "final", "04-asset-manifest.json");
  const env = params.env ?? process.env;
  const fetchImpl = params.fetchImpl ?? fetch;

  const manifest = readManifest(manifestPath);
  const styleLockRel = manifest.styleLockFile || "assets/art-direction.md";
  const styleLockAbs = resolveSafeChildPath(resolvedProjectDir, styleLockRel);

  if (!fs.existsSync(styleLockAbs) || !fs.statSync(styleLockAbs).isFile()) {
    throw new Error(
      `Visual Style Lock file missing at ${styleLockAbs}. Finalize assets/art-direction.md before generating AI images.`
    );
  }
  const artDirectionContent = fs.readFileSync(styleLockAbs, "utf-8").trim();
  if (!artDirectionContent) {
    throw new Error(`Visual Style Lock file at ${styleLockAbs} is empty.`);
  }

  const item = manifest.items.find((i) => i.id === params.assetId);
  if (!item) {
    throw new Error(`Asset ID not found: ${params.assetId}`);
  }
  if (item.route !== "AI_GENERATE") {
    throw new Error(
      `Asset "${params.assetId}" has route "${item.route}", expected "AI_GENERATE".`
    );
  }

  const provider = resolveProvider({
    provider: params.provider,
    dryRun: params.dryRun,
    env,
  });
  const prompt = composeStyledPrompt(artDirectionContent, item);
  const slidePadded = padSlideNumber(item.slideNumber);

  if (provider === "dry-run") {
    const relPromptPath = `assets/slide-${slidePadded}-prompt.txt`;
    const absPromptPath = resolveSafeChildPath(resolvedProjectDir, relPromptPath);
    writeFileAtomic(absPromptPath, `${prompt}\n`);

    const freshManifest = readManifest(manifestPath);
    const freshItem = freshManifest.items.find((i) => i.id === params.assetId);
    if (!freshItem) {
      throw new Error(`Asset ID not found while updating manifest: ${params.assetId}`);
    }
    freshItem.status = "APPROVED";
    writeManifest(manifestPath, freshManifest);

    return {
      status: "APPROVED",
      provider: "dry-run",
      file: relPromptPath,
      prompt,
    };
  }

  const rawImageBuffer = await LIVE_PROVIDERS[provider]({
    prompt,
    aspectRatio: item.aspectRatio,
    env,
    fetchImpl,
  });

  const pngBuffer = await sharp(rawImageBuffer).png().toBuffer();
  const relImagePath = `assets/slide-${slidePadded}-gen.png`;
  const absImagePath = resolveSafeChildPath(resolvedProjectDir, relImagePath);
  writeFileAtomic(absImagePath, pngBuffer);

  // Re-read manifest immediately before persisting so concurrent updates to other assets are preserved
  const freshManifest = readManifest(manifestPath);
  const freshItem = freshManifest.items.find((i) => i.id === params.assetId);
  if (!freshItem) {
    throw new Error(`Asset ID not found while updating manifest: ${params.assetId}`);
  }
  freshItem.targetFile = relImagePath;
  freshItem.status = "READY";
  writeManifest(manifestPath, freshManifest);

  return {
    status: "READY",
    provider,
    file: relImagePath,
    prompt,
  };
}

export interface GenerateCliArgs {
  projectDir: string;
  assetId: string;
  provider?: ImageGenProvider;
  dryRun: boolean;
}

export function parseGenerateCliArgs(argv: string[]): GenerateCliArgs {
  const { values, positionals } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      project: { type: "string" },
      id: { type: "string" },
      provider: { type: "string" },
      "dry-run": { type: "boolean", default: false },
    },
  });

  if (positionals.length > 0 || !values.project || !values.id) {
    throw new Error(
      "Usage: npx tsx scripts/generate-ai-image.ts --project <workspace/slug> --id <asset_id> [--provider <gemini|openai|fal|dry-run>] [--dry-run]"
    );
  }

  const provider = values.provider
    ? ImageGenProviderSchema.parse(values.provider)
    : undefined;

  return {
    projectDir: values.project,
    assetId: values.id,
    provider,
    dryRun: Boolean(values["dry-run"]),
  };
}

async function runCli(): Promise<void> {
  dotenv.config();
  const args = parseGenerateCliArgs(process.argv.slice(2));
  const result = await generateAiImage({
    projectDir: args.projectDir,
    assetId: args.assetId,
    provider: args.provider,
    dryRun: args.dryRun,
  });

  console.log(
    JSON.stringify(
      {
        status: result.status,
        provider: result.provider,
        file: result.file,
      },
      null,
      2
    )
  );
}

if (isDirectCliInvocation(import.meta.url)) {
  runCli().catch((err) => {
    console.error(`Error: ${(err as Error).message}`);
    process.exit(1);
  });
}
