import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AssetManifestSchema, ProjectStateSchema } from "../schemas/types.js";
import type { AssetManifest, DeckStructured } from "../schemas/types.js";
import { initProject } from "../scripts/init-project.js";
import { buildBundle } from "../scripts/build-bundle.js";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("initProject", () => {
  it("scaffolds workspace directories, valid state.json, interpolated drafts, and empty credits without art-direction", () => {
    const workspaceRoot = makeTempDir("slide-storyteller-ws-");

    const result = initProject({
      slug: "q4-ai-strategy",
      topic: "Enterprise AI Adoption Strategy",
      language: "vi",
      lenses: ["BUSINESS_STRATEGY", "RESEARCH_TECH"],
      workspaceRoot,
    });

    expect(fs.existsSync(path.join(result.projectDir, "drafts", "working-draft.md"))).toBe(true);
    expect(fs.existsSync(path.join(result.projectDir, "drafts", "visual-tracker.md"))).toBe(true);
    expect(fs.existsSync(path.join(result.projectDir, "assets", "credits.md"))).toBe(true);
    expect(fs.existsSync(path.join(result.projectDir, "final"))).toBe(true);
    // Art direction must NOT be auto-created so generate-ai-image fails fast until locked in FINALIZE
    expect(fs.existsSync(path.join(result.projectDir, "assets", "art-direction.md"))).toBe(false);

    const parsedState = ProjectStateSchema.parse(
      JSON.parse(fs.readFileSync(result.statePath, "utf-8"))
    );
    expect(parsedState.projectSlug).toBe("q4-ai-strategy");
    expect(parsedState.topic).toBe("Enterprise AI Adoption Strategy");
    expect(parsedState.language).toBe("vi");
    expect(parsedState.state).toBe("DISCOVER");
    expect(parsedState.iterationCount).toBe(0);
    expect(parsedState.lenses).toEqual(["BUSINESS_STRATEGY", "RESEARCH_TECH"]);

    const draftText = fs.readFileSync(
      path.join(result.projectDir, "drafts", "working-draft.md"),
      "utf-8"
    );
    expect(draftText).toContain("Enterprise AI Adoption Strategy");
    expect(draftText).toContain("q4-ai-strategy");
    expect(draftText).toContain("vi");
  });

  it("refuses to overwrite an existing project unless force is true", () => {
    const workspaceRoot = makeTempDir("slide-storyteller-ws-");

    initProject({
      slug: "existing-deck",
      topic: "Initial Topic",
      workspaceRoot,
    });

    expect(() =>
      initProject({
        slug: "existing-deck",
        topic: "Second Topic",
        workspaceRoot,
      })
    ).toThrow(/already exists/i);

    const overwritten = initProject({
      slug: "existing-deck",
      topic: "Second Topic",
      force: true,
      workspaceRoot,
    });

    expect(overwritten.state.topic).toBe("Second Topic");
  });

  it("rejects unsafe slugs containing path traversal characters", () => {
    const workspaceRoot = makeTempDir("slide-storyteller-ws-");

    expect(() =>
      initProject({
        slug: "../escape",
        topic: "Unsafe",
        workspaceRoot,
      })
    ).toThrow(/invalid slug/i);
  });

  it("does not delete an existing workspace when --force is paired with invalid inputs (e.g., >2 lenses)", () => {
    const workspaceRoot = makeTempDir("slide-storyteller-ws-");
    const initial = initProject({
      slug: "preserve-me",
      topic: "Original Safe Deck",
      workspaceRoot,
    });
    const sentinelFile = path.join(initial.projectDir, "drafts", "important-notes.md");
    fs.writeFileSync(sentinelFile, "precious user draft", "utf-8");

    expect(() =>
      initProject({
        slug: "preserve-me",
        topic: "Broken Overwrite",
        lenses: ["BUSINESS_STRATEGY", "RESEARCH_TECH", "PITCH_PROPOSAL"],
        force: true,
        workspaceRoot,
      })
    ).toThrow();

    expect(fs.existsSync(sentinelFile)).toBe(true);
    expect(fs.readFileSync(sentinelFile, "utf-8")).toBe("precious user draft");
  });

  it("performs single-pass template interpolation when topic contains template tokens", () => {
    const workspaceRoot = makeTempDir("slide-storyteller-ws-");
    const result = initProject({
      slug: "literal-token",
      topic: "Using {{DATE}} placeholders safely",
      workspaceRoot,
    });

    const draft = fs.readFileSync(
      path.join(result.projectDir, "drafts", "working-draft.md"),
      "utf-8"
    );
    expect(draft).toContain("# Working Draft — Using {{DATE}} placeholders safely");
  });

  it("parses CLI flags strictly: supports repeatable --lens and rejects --force=false and unknown flags", async () => {
    const { parseInitCliArgs } = await import("../scripts/init-project.js");

    const parsed = parseInitCliArgs([
      "--slug",
      "multi-lens",
      "--topic",
      "Test Topic",
      "--lens",
      "BUSINESS_STRATEGY",
      "--lens",
      "RESEARCH_TECH",
      "--force",
    ]);
    expect(parsed.lenses).toEqual(["BUSINESS_STRATEGY", "RESEARCH_TECH"]);
    expect(parsed.force).toBe(true);

    expect(() =>
      parseInitCliArgs([
        "--slug",
        "bad-bool",
        "--topic",
        "Test",
        "--force=false",
      ])
    ).toThrow();

    expect(() =>
      parseInitCliArgs(["--slug", "bad-flag", "--topic", "Test", "--unknown-flag"])
    ).toThrow();
  });
});

describe("buildBundle", () => {
  function setupFinalWorkspace(manifest: AssetManifest, deck?: DeckStructured): string {
    const projectDir = makeTempDir("slide-storyteller-bundle-");
    fs.mkdirSync(path.join(projectDir, "assets"), { recursive: true });
    fs.mkdirSync(path.join(projectDir, "final"), { recursive: true });
    fs.writeFileSync(
      path.join(projectDir, "final", "04-asset-manifest.json"),
      JSON.stringify(manifest, null, 2),
      "utf-8"
    );
    if (deck) {
      fs.writeFileSync(
        path.join(projectDir, "final", "03-deck-structured.json"),
        JSON.stringify(deck, null, 2),
        "utf-8"
      );
    }
    return projectDir;
  }

  it("writes Mermaid source, renders SVG when renderer succeeds, generates TODO_USER_ASSETS.md, and recalculates summary", () => {
    const manifest: AssetManifest = {
      projectSlug: "bundle-demo",
      styleLockFile: "assets/art-direction.md",
      generatedAt: "2026-12-14T15:00:00.000Z",
      summary: { total: 0, ready: 0, needsUserAction: 0, pending: 0 },
      items: [
        {
          id: "slide-01-ai",
          slideNumber: 1,
          route: "AI_GENERATE",
          status: "APPROVED",
          purpose: "Establish editorial tone",
          description: "Minimalist compass metaphor",
          aspectRatio: "16:9",
          aiPrompt: "Minimalist architectural compass on clean background",
        },
        {
          id: "slide-02-diagram",
          slideNumber: 2,
          route: "DATA_DIAGRAM",
          status: "APPROVED",
          purpose: "Show request flow across layers",
          description: "3-stage pipeline diagram",
          aspectRatio: "16:9",
          mermaidCode: "flowchart LR\n  A[Ingest] --> B[Index] --> C[Query]",
        },
        {
          id: "slide-03-web-downgraded",
          slideNumber: 3,
          route: "USER_REQUEST",
          status: "NEEDS_USER_ACTION",
          purpose: "Prove latency spike in production",
          description: "16:9 screenshot of staging latency dashboard",
          aspectRatio: "16:9",
          searchQuery: "Staging environment -> Monitoring -> Latency view",
          fallbackReason: "Blocked watermarked stock domain",
        },
        {
          id: "slide-04-ready",
          slideNumber: 4,
          route: "USER_REQUEST",
          status: "READY",
          purpose: "Show customer team workshop",
          description: "Photo of workshop whiteboard",
          aspectRatio: "16:9",
          targetFile: "assets/slide-04-user.png",
        },
      ],
    };

    const projectDir = setupFinalWorkspace(manifest);
    fs.writeFileSync(path.join(projectDir, "assets", "slide-04-user.png"), "fake-png-bytes");

    const result = buildBundle(projectDir, {
      renderMermaid: (_mmdPath, svgPath) => {
        fs.writeFileSync(svgPath, "<svg></svg>", "utf-8");
        return true;
      },
    });

    expect(result.passed).toBe(true);
    expect(result.missingReadyFiles).toEqual([]);
    expect(result.summary).toEqual({
      total: 4,
      ready: 2,
      needsUserAction: 1,
      pending: 1,
    });

    expect(fs.existsSync(path.join(projectDir, "assets", "slide-02-diagram.mmd"))).toBe(true);
    expect(fs.existsSync(path.join(projectDir, "assets", "slide-02-diagram.svg"))).toBe(true);

    const todoContent = fs.readFileSync(result.todoPath, "utf-8");
    expect(todoContent).toContain("## Slide 03");
    expect(todoContent).toContain("Prove latency spike in production");
    expect(todoContent).toContain("Blocked watermarked stock domain");
    expect(todoContent).toContain("`assets/slide-03-user.png`");
    expect(todoContent).not.toContain("## Slide 04");

    const updatedManifest = AssetManifestSchema.parse(
      JSON.parse(fs.readFileSync(result.manifestPath, "utf-8"))
    );
    expect(updatedManifest.summary).toEqual({
      total: 4,
      ready: 2,
      needsUserAction: 1,
      pending: 1,
    });
    const diagramItem = updatedManifest.items.find((i) => i.id === "slide-02-diagram");
    expect(diagramItem?.status).toBe("READY");
    expect(diagramItem?.targetFile).toBe("assets/slide-02-diagram.svg");

    // Verify idempotency: running a second time yields identical summary and TODO content
    const secondRun = buildBundle(projectDir, {
      renderMermaid: (_mmdPath, svgPath) => {
        fs.writeFileSync(svgPath, "<svg></svg>", "utf-8");
        return true;
      },
    });
    expect(secondRun.summary).toEqual(result.summary);
    expect(fs.readFileSync(secondRun.todoPath, "utf-8")).toBe(todoContent);
  });

  it("keeps DATA_DIAGRAM pending with .mmd target when Mermaid renderer is unavailable", () => {
    const manifest: AssetManifest = {
      projectSlug: "no-mmdc",
      styleLockFile: "assets/art-direction.md",
      generatedAt: "2026-12-14T15:00:00.000Z",
      summary: { total: 1, ready: 0, needsUserAction: 0, pending: 1 },
      items: [
        {
          id: "slide-02-diagram",
          slideNumber: 2,
          route: "DATA_DIAGRAM",
          status: "APPROVED",
          purpose: "Show architecture layers",
          description: "Layer stack diagram",
          aspectRatio: "16:9",
          mermaidCode: "graph TD\n  A --> B",
        },
      ],
    };

    const projectDir = setupFinalWorkspace(manifest);
    const result = buildBundle(projectDir, {
      renderMermaid: () => false,
    });

    expect(result.passed).toBe(true);
    expect(result.diagramsWritten).toEqual(["assets/slide-02-diagram.mmd"]);
    expect(result.diagramsRendered).toEqual([]);
    expect(result.summary).toEqual({
      total: 1,
      ready: 0,
      needsUserAction: 0,
      pending: 1,
    });
  });

  it("fails verification when a READY asset does not exist on disk", () => {
    const manifest: AssetManifest = {
      projectSlug: "missing-ready",
      styleLockFile: "assets/art-direction.md",
      generatedAt: "2026-12-14T15:00:00.000Z",
      summary: { total: 1, ready: 1, needsUserAction: 0, pending: 0 },
      items: [
        {
          id: "slide-01-ghost",
          slideNumber: 1,
          route: "AI_GENERATE",
          status: "READY",
          purpose: "Hero visual",
          description: "Abstract light beam",
          aspectRatio: "16:9",
          targetFile: "assets/slide-01-gen.png",
        },
      ],
    };

    const projectDir = setupFinalWorkspace(manifest);
    const result = buildBundle(projectDir);

    expect(result.passed).toBe(false);
    expect(result.missingReadyFiles).toEqual(["assets/slide-01-gen.png"]);
  });

  it("allows route NONE with status READY and no targetFile, but rejects directory paths for READY assets", () => {
    const manifest: AssetManifest = {
      projectSlug: "edge-cases",
      styleLockFile: "assets/art-direction.md",
      generatedAt: "2026-12-14T15:00:00.000Z",
      summary: { total: 2, ready: 2, needsUserAction: 0, pending: 0 },
      items: [
        {
          id: "slide-01-breather",
          slideNumber: 1,
          route: "NONE",
          status: "READY",
          purpose: "Intentional typography breather slide",
          description: "No image needed",
          aspectRatio: "16:9",
        },
        {
          id: "slide-02-dir",
          slideNumber: 2,
          route: "USER_REQUEST",
          status: "READY",
          purpose: "Should reject directory path",
          description: "Invalid directory target",
          aspectRatio: "16:9",
          targetFile: "assets",
        },
      ],
    };

    const projectDir = setupFinalWorkspace(manifest);
    const result = buildBundle(projectDir);

    expect(result.passed).toBe(false);
    expect(result.missingReadyFiles).toEqual(["assets"]);
  });

  it("marks DATA_DIAGRAM as FAILED when Mermaid rendering errors instead of keeping a stale SVG READY", () => {
    const manifest: AssetManifest = {
      projectSlug: "stale-svg",
      styleLockFile: "assets/art-direction.md",
      generatedAt: "2026-12-14T15:00:00.000Z",
      summary: { total: 1, ready: 1, needsUserAction: 0, pending: 0 },
      items: [
        {
          id: "slide-02-diagram",
          slideNumber: 2,
          route: "DATA_DIAGRAM",
          status: "READY",
          purpose: "Architecture flow",
          description: "Flowchart",
          aspectRatio: "16:9",
          targetFile: "assets/slide-02-diagram.svg",
          mermaidCode: "flowchart LR\n  A --> --> INVALID",
        },
      ],
    };

    const projectDir = setupFinalWorkspace(manifest);
    fs.writeFileSync(path.join(projectDir, "assets", "slide-02-diagram.svg"), "<svg>stale</svg>");

    const result = buildBundle(projectDir, {
      renderMermaid: () => "FAILED",
    });

    expect(result.passed).toBe(false);
    expect(result.failedAssets).toEqual(["slide-02-diagram"]);
    const updated = AssetManifestSchema.parse(
      JSON.parse(fs.readFileSync(result.manifestPath, "utf-8"))
    );
    expect(updated.items[0]?.status).toBe("FAILED");
  });
});
