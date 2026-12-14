import fs from "node:fs";
import path from "node:path";
import { AssetManifestSchema, DeckStructuredSchema } from "../schemas/types.js";
import type { AssetManifest } from "../schemas/types.js";
import { isDirectCliInvocation } from "./lib/manifest.js";

export interface ValidationIssue {
  severity: "ERROR" | "WARN";
  slideNumber?: number;
  rule: string;
  message: string;
}

export interface ValidateDeckResult {
  passed: boolean;
  issues: ValidationIssue[];
  headlineStory: string[];
}

// Supports both English and Vietnamese presentation outputs
const GENERIC_HEADLINE_PATTERNS: RegExp[] = [
  /^(introduction|overview|agenda|background|applications|benefits|challenges|pros and cons|solution|solutions|conclusion|summary|references|thank you|q&a)$/i,
  /^(giới thiệu|tổng quan|mở đầu|nội dung|ứng dụng|ưu điểm|nhược điểm|thách thức|giải pháp|kết luận|tài liệu tham khảo|cảm ơn)$/i,
];

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function validateDeck(projectDir: string): ValidateDeckResult {
  const issues: ValidationIssue[] = [];
  const deckPath = path.join(projectDir, "final", "03-deck-structured.json");
  const manifestPath = path.join(projectDir, "final", "04-asset-manifest.json");

  if (!fs.existsSync(deckPath)) {
    return {
      passed: false,
      issues: [
        {
          severity: "ERROR",
          rule: "MISSING_DECK",
          message: `Deck file not found at ${deckPath}`,
        },
      ],
      headlineStory: [],
    };
  }

  let rawDeck: unknown;
  try {
    rawDeck = JSON.parse(fs.readFileSync(deckPath, "utf-8"));
  } catch (err) {
    return {
      passed: false,
      issues: [
        {
          severity: "ERROR",
          rule: "SCHEMA_INVALID",
          message: `Failed to parse ${deckPath} as JSON: ${(err as Error).message}`,
        },
      ],
      headlineStory: [],
    };
  }

  const deckParsed = DeckStructuredSchema.safeParse(rawDeck);
  if (!deckParsed.success) {
    return {
      passed: false,
      issues: deckParsed.error.issues.map((e) => ({
        severity: "ERROR",
        rule: "SCHEMA_INVALID",
        message: `${e.path.join(".")}: ${e.message}`,
      })),
      headlineStory: [],
    };
  }

  let manifest: AssetManifest | null = null;
  if (fs.existsSync(manifestPath)) {
    try {
      const rawManifest: unknown = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
      const manifestParsed = AssetManifestSchema.safeParse(rawManifest);
      if (!manifestParsed.success) {
        return {
          passed: false,
          issues: manifestParsed.error.issues.map((e) => ({
            severity: "ERROR",
            rule: "SCHEMA_INVALID",
            message: `manifest.${e.path.join(".")}: ${e.message}`,
          })),
          headlineStory: [],
        };
      }
      manifest = manifestParsed.data;
    } catch (err) {
      return {
        passed: false,
        issues: [
          {
            severity: "ERROR",
            rule: "SCHEMA_INVALID",
            message: `Failed to parse ${manifestPath} as JSON: ${(err as Error).message}`,
          },
        ],
        headlineStory: [],
      };
    }
  }

  const deck = deckParsed.data;
  const assetById = new Map(manifest?.items.map((item) => [item.id, item]) ?? []);

  let consecutiveThreeBullets = 0;
  const headlineStory: string[] = [];

  for (const slide of deck.slides) {
    headlineStory.push(`${slide.slideNumber}. ${slide.headline}`);

    // Rule 1: Reject generic topic-based headlines; require message-driven claims
    const cleanHeadline = slide.headline
      .normalize("NFC")
      .trim()
      .replace(/[:.\-–—!?]+$/g, "")
      .trim();
    if (
      GENERIC_HEADLINE_PATTERNS.some((rx) => rx.test(cleanHeadline)) ||
      countWords(cleanHeadline) < 3
    ) {
      issues.push({
        severity: "ERROR",
        slideNumber: slide.slideNumber,
        rule: "GENERIC_HEADLINE",
        message: `Headline "${slide.headline}" is too generic. Rewrite as a message-driven claim.`,
      });
    }

    // Rule 2: Prevent overloaded slides; keep depth in speakerNotes
    const onSlideWordCount = slide.onSlideCopy.reduce(
      (sum, line) => sum + countWords(line),
      0
    );
    if (onSlideWordCount > 60) {
      issues.push({
        severity: "WARN",
        slideNumber: slide.slideNumber,
        rule: "SLIDE_OVERLOADED",
        message: `On-slide copy has ${onSlideWordCount} words (recommended <= 50). Move supporting detail to speakerNotes.`,
      });
    }

    // Rule 3: Flag mechanical 3-bullet repetition across 4+ consecutive slides
    if (slide.onSlideCopy.length === 3) {
      consecutiveThreeBullets++;
      if (consecutiveThreeBullets >= 4) {
        issues.push({
          severity: "WARN",
          slideNumber: slide.slideNumber,
          rule: "REPETITIVE_THREE_PART",
          message: `${consecutiveThreeBullets} consecutive slides use a 3-bullet structure. Vary slide pacing and layout.`,
        });
      }
    } else {
      consecutiveThreeBullets = 0;
    }

    // Rule 4: Surface unresolved data placeholders
    const unresolvedData = slide.factTags.filter((f) => f.tag === "NEEDS_USER_DATA");
    if (unresolvedData.length > 0) {
      issues.push({
        severity: "WARN",
        slideNumber: slide.slideNumber,
        rule: "UNRESOLVED_DATA",
        message: `${unresolvedData.length} claim(s) tagged NEEDS_USER_DATA still require real evidence.`,
      });
    }

    // Rule 5: Verify visual reference exists in manifest
    if (slide.visualRefId) {
      if (!manifest) {
        issues.push({
          severity: "ERROR",
          slideNumber: slide.slideNumber,
          rule: "BROKEN_ASSET_REF",
          message: `visualRefId "${slide.visualRefId}" cannot be resolved because 04-asset-manifest.json is missing.`,
        });
      } else if (!assetById.has(slide.visualRefId)) {
        issues.push({
          severity: "ERROR",
          slideNumber: slide.slideNumber,
          rule: "BROKEN_ASSET_REF",
          message: `visualRefId "${slide.visualRefId}" does not exist in 04-asset-manifest.json.`,
        });
      }
    }
  }

  const passed = !issues.some((i) => i.severity === "ERROR");
  return { passed, issues, headlineStory };
}

if (isDirectCliInvocation(import.meta.url)) {
  const projectDir = process.argv[2];
  if (!projectDir) {
    console.error("Usage: npx tsx scripts/validate-deck.ts <workspace/project-slug>");
    process.exit(1);
  }
  const result = validateDeck(projectDir);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.passed ? 0 : 1);
}
