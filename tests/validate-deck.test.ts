import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { AssetManifest, DeckStructured, SlideContent } from "../schemas/types.js";
import { validateDeck } from "../scripts/validate-deck.js";

const tempDirs: string[] = [];

function createProjectFixture(
  deck: unknown,
  manifest?: unknown
): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slide-storyteller-validate-"));
  tempDirs.push(dir);
  const finalDir = path.join(dir, "final");
  fs.mkdirSync(finalDir, { recursive: true });
  fs.writeFileSync(
    path.join(finalDir, "03-deck-structured.json"),
    typeof deck === "string" ? deck : JSON.stringify(deck, null, 2),
    "utf-8"
  );
  if (manifest !== undefined) {
    fs.writeFileSync(
      path.join(finalDir, "04-asset-manifest.json"),
      typeof manifest === "string" ? manifest : JSON.stringify(manifest, null, 2),
      "utf-8"
    );
  }
  return dir;
}

function makeSlide(overrides: Partial<SlideContent> = {}): SlideContent {
  return {
    slideNumber: 1,
    part: "PART 1 — THE SHIFT",
    headline: "Retrieval precision drives twice the quality gains of bigger models",
    keyTakeaway: "Optimize retrieval before upgrading LLM tier.",
    onSlideCopy: [
      "Poor chunk boundaries drop recall by 38% across internal docs.",
      "Hybrid reranking lifts top-3 precision from 54% to 89%.",
    ],
    speakerNotes: "Walk through internal eval findings before showing architecture.",
    factTags: [
      {
        claim: "Hybrid reranking lifts top-3 precision from 54% to 89%",
        tag: "VERIFIED",
        source: "Q3 internal retrieval benchmark",
      },
    ],
    visualRefId: null,
    ...overrides,
  };
}

function makeDeck(slides: SlideContent[], language = "en"): DeckStructured {
  return {
    projectSlug: "retrieval-strategy",
    title: "Fixing Retrieval Before Scaling Models",
    language,
    strategy: {
      audience: "Engineering leadership",
      objective: "Approve a 6-week retrieval evaluation sprint",
      keyMessage: "Better retrieval doubles answer quality at a third of the cost",
      context: "15-minute architecture review",
    },
    narrativeArc: "Hook -> Context -> Conflict -> Insight -> Resolution -> Takeaway",
    slides,
  };
}

function makeManifest(ids: string[]): AssetManifest {
  return {
    projectSlug: "retrieval-strategy",
    styleLockFile: "assets/art-direction.md",
    generatedAt: "2026-12-14T15:00:00.000Z",
    summary: {
      total: ids.length,
      ready: 0,
      needsUserAction: 0,
      pending: ids.length,
    },
    items: ids.map((id, idx) => ({
      id,
      slideNumber: idx + 1,
      route: "DATA_DIAGRAM",
      status: "APPROVED",
      purpose: "Illustrate retrieval pipeline bottlenecks",
      description: "Flowchart comparing naive chunking vs hybrid reranking",
      aspectRatio: "16:9",
      mermaidCode: "flowchart LR\n  A[Query] --> B[Reranker]",
    })),
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("validateDeck", () => {
  it("passes cleanly on a valid Level 3 fixture deck with matching manifest", () => {
    const deck = makeDeck([
      makeSlide({
        slideNumber: 1,
        headline: "Manual search failures cost support teams 14 hours per rep weekly",
        onSlideCopy: ["Average ticket resolution stalls during policy lookup."],
        visualRefId: "slide-01-diagram",
      }),
      makeSlide({
        slideNumber: 2,
        part: "PART 2 — ROOT CAUSE",
        headline: "Fixed-size chunking splits tables and breaks citation grounding",
        onSlideCopy: [
          "Naive 512-token splits sever headers from numeric rows.",
          "LLMs hallucinate when retrieved passages lack units.",
        ],
        visualRefId: null,
      }),
      makeSlide({
        slideNumber: 3,
        part: "PART 3 — RESOLUTION",
        headline: "Approving the 6-week retrieval sprint cuts inference spend by 42%",
        onSlideCopy: [
          "Ship structure-aware chunking in week 2.",
          "Gate production rollout on 200 golden eval queries.",
          "Avoid upgrading to flagship models for routine QA.",
        ],
        visualRefId: null,
      }),
    ]);

    const dir = createProjectFixture(deck, makeManifest(["slide-01-diagram"]));
    const result = validateDeck(dir);

    expect(result.passed).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.headlineStory).toEqual([
      "1. Manual search failures cost support teams 14 hours per rep weekly",
      "2. Fixed-size chunking splits tables and breaks citation grounding",
      "3. Approving the 6-week retrieval sprint cuts inference spend by 42%",
    ]);
  });

  it("flags GENERIC_HEADLINE errors for English and Vietnamese generic headers", () => {
    const deck = makeDeck([
      makeSlide({ slideNumber: 1, headline: "Introduction" }),
      makeSlide({ slideNumber: 2, headline: "Benefits:" }),
      makeSlide({ slideNumber: 3, headline: "Conclusion" }),
      makeSlide({ slideNumber: 4, headline: "Giới thiệu" }),
      makeSlide({ slideNumber: 5, headline: "Kết luận." }),
      makeSlide({ slideNumber: 6, headline: "Short Title" }),
    ]);

    const dir = createProjectFixture(deck);
    const result = validateDeck(dir);

    expect(result.passed).toBe(false);
    const genericErrors = result.issues.filter((i) => i.rule === "GENERIC_HEADLINE");
    expect(genericErrors).toHaveLength(6);
    expect(genericErrors.every((i) => i.severity === "ERROR")).toBe(true);
    expect(genericErrors.map((i) => i.slideNumber)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("flags SLIDE_OVERLOADED warning when onSlideCopy exceeds 60 words", () => {
    const sixtyFiveWords = Array.from({ length: 65 }, (_, i) => `word${i + 1}`).join(" ");
    const deck = makeDeck([
      makeSlide({
        slideNumber: 1,
        onSlideCopy: [sixtyFiveWords],
      }),
    ]);

    const dir = createProjectFixture(deck);
    const result = validateDeck(dir);

    expect(result.passed).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({
        severity: "WARN",
        slideNumber: 1,
        rule: "SLIDE_OVERLOADED",
      }),
    ]);
  });

  it("flags REPETITIVE_THREE_PART warning when 4 consecutive slides have exactly 3 bullets", () => {
    const threeBullets = ["First crisp point", "Second crisp point", "Third crisp point"];
    const deck = makeDeck([
      makeSlide({ slideNumber: 1, onSlideCopy: threeBullets }),
      makeSlide({ slideNumber: 2, onSlideCopy: threeBullets }),
      makeSlide({ slideNumber: 3, onSlideCopy: threeBullets }),
      makeSlide({ slideNumber: 4, onSlideCopy: threeBullets }),
    ]);

    const dir = createProjectFixture(deck);
    const result = validateDeck(dir);

    expect(result.passed).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({
        severity: "WARN",
        slideNumber: 4,
        rule: "REPETITIVE_THREE_PART",
      }),
    ]);
  });

  it("flags BROKEN_ASSET_REF error when visualRefId is missing from the manifest", () => {
    const deck = makeDeck([
      makeSlide({
        slideNumber: 1,
        visualRefId: "slide-01-missing",
      }),
    ]);

    const dir = createProjectFixture(deck, makeManifest(["slide-01-existing"]));
    const result = validateDeck(dir);

    expect(result.passed).toBe(false);
    expect(result.issues).toEqual([
      expect.objectContaining({
        severity: "ERROR",
        slideNumber: 1,
        rule: "BROKEN_ASSET_REF",
      }),
    ]);
  });

  it("flags UNRESOLVED_DATA warning for claims tagged NEEDS_USER_DATA", () => {
    const deck = makeDeck([
      makeSlide({
        slideNumber: 1,
        factTags: [
          {
            claim: "Annual enterprise churn rate after onboarding redesign",
            tag: "NEEDS_USER_DATA",
          },
        ],
      }),
    ]);

    const dir = createProjectFixture(deck);
    const result = validateDeck(dir);

    expect(result.passed).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({
        severity: "WARN",
        slideNumber: 1,
        rule: "UNRESOLVED_DATA",
      }),
    ]);
  });

  it("returns MISSING_DECK error when 03-deck-structured.json does not exist", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slide-storyteller-empty-"));
    tempDirs.push(dir);

    const result = validateDeck(dir);

    expect(result.passed).toBe(false);
    expect(result.issues).toEqual([
      expect.objectContaining({
        severity: "ERROR",
        rule: "MISSING_DECK",
      }),
    ]);
  });

  it("returns SCHEMA_INVALID error instead of throwing on malformed JSON", () => {
    const dir = createProjectFixture("{ not valid json");

    const result = validateDeck(dir);

    expect(result.passed).toBe(false);
    expect(result.issues[0]).toEqual(
      expect.objectContaining({
        severity: "ERROR",
        rule: "SCHEMA_INVALID",
      })
    );
  });

  it("flags NFD-normalized Vietnamese generic headlines and missing/malformed manifest when visualRefId is set", () => {
    // 4-word Vietnamese generic headline with trailing whitespace after punctuation
    const nfdVietnamese = `${"Tài liệu tham khảo".normalize("NFD")}. `;
    const deck = makeDeck([
      makeSlide({
        slideNumber: 1,
        headline: nfdVietnamese,
        visualRefId: "slide-01-img",
      }),
    ]);

    const dirMissingManifest = createProjectFixture(deck);
    const missingResult = validateDeck(dirMissingManifest);
    expect(missingResult.passed).toBe(false);
    expect(missingResult.issues.map((i) => i.rule)).toEqual([
      "GENERIC_HEADLINE",
      "BROKEN_ASSET_REF",
    ]);

    const dirBadManifest = createProjectFixture(deck, "{ bad json");
    const badManifestResult = validateDeck(dirBadManifest);
    expect(badManifestResult.passed).toBe(false);
    expect(badManifestResult.issues[0]?.rule).toBe("SCHEMA_INVALID");
  });
});
