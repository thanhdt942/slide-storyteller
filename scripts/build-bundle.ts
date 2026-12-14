import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DeckStructuredSchema } from "../schemas/types.js";
import type { AssetItem, AssetManifest } from "../schemas/types.js";
import {
  isDirectCliInvocation,
  padSlideNumber,
  readManifest,
  resolveSafeChildPath,
  writeFileAtomic,
  writeManifest,
} from "./lib/manifest.js";

export type MermaidRenderOutcome = "RENDERED" | "UNAVAILABLE" | "FAILED";
export type MermaidRenderer = (
  mmdPath: string,
  svgPath: string
) => boolean | MermaidRenderOutcome;

export interface BuildBundleOptions {
  renderMermaid?: MermaidRenderer;
}

export interface BuildBundleResult {
  passed: boolean;
  manifestPath: string;
  todoPath: string;
  summary: AssetManifest["summary"];
  missingReadyFiles: string[];
  diagramsWritten: string[];
  diagramsRendered: string[];
  failedAssets: string[];
}

const MMDC_TIMEOUT_MS = 30_000;

function defaultRenderMermaid(mmdPath: string, svgPath: string): MermaidRenderOutcome {
  const probe = spawnSync("mmdc", ["-i", mmdPath, "-o", svgPath], {
    stdio: "pipe",
    encoding: "utf-8",
    timeout: MMDC_TIMEOUT_MS,
  });

  const errCode = (probe.error as NodeJS.ErrnoException | undefined)?.code;
  if (errCode === "ENOENT") {
    return "UNAVAILABLE";
  }
  if (probe.error || probe.status !== 0 || !fs.existsSync(svgPath)) {
    return "FAILED";
  }
  return "RENDERED";
}

function normalizeRenderOutcome(result: boolean | MermaidRenderOutcome): MermaidRenderOutcome {
  if (result === true) return "RENDERED";
  if (result === false) return "UNAVAILABLE";
  return result;
}

function loadSlideTitles(projectDir: string): Map<number, string> {
  const titles = new Map<number, string>();
  const deckPath = path.join(projectDir, "final", "03-deck-structured.json");
  if (!fs.existsSync(deckPath)) return titles;
  try {
    const parsed = DeckStructuredSchema.safeParse(
      JSON.parse(fs.readFileSync(deckPath, "utf-8"))
    );
    if (parsed.success) {
      for (const slide of parsed.data.slides) {
        titles.set(slide.slideNumber, slide.headline);
      }
    }
  } catch {
    // Deck file is optional for TODO enrichment; manifest remains authoritative.
  }
  return titles;
}

function renderTodoUserAssets(
  items: AssetItem[],
  slideTitles: Map<number, string>
): string {
  const header = [
    "# TODO: User-Supplied Visual Assets",
    "",
    "The following visuals require your direct input (proprietary screenshots, internal data views, custom photography, or downgraded web image searches). Drop each file into the exact path listed below; links in `final/02-slide-deck-content.md` resolve automatically once saved.",
    "",
    "",
  ].join("\n");

  if (items.length === 0) {
    return `${header}All visual assets are ready or handled. No user action required.\n`;
  }

  const sorted = [...items].sort((a, b) => a.slideNumber - b.slideNumber);
  const sections = sorted.map((item) => {
    const slidePadded = padSlideNumber(item.slideNumber);
    const title = slideTitles.get(item.slideNumber) ?? item.description;
    const dropInPath = item.targetFile ?? `assets/slide-${slidePadded}-user.png`;
    const searchHint = item.searchQuery?.trim() || "None specified";
    const fallbackLine = item.fallbackReason?.trim() || "N/A (direct user asset request)";

    return [
      `## Slide ${slidePadded} — ${title}`,
      `- **Why this visual matters:** ${item.purpose}`,
      `- **Required content:** ${item.description}`,
      `- **Suggested search keywords / source:** ${searchHint}`,
      `- **Fallback reason (if downgraded):** ${fallbackLine}`,
      `- **Drop-in file path:** \`${dropInPath}\` (links in \`02-slide-deck-content.md\` resolve automatically once saved here).`,
      "",
    ].join("\n");
  });

  return `${header}${sections.join("\n")}`;
}

export function buildBundle(
  projectDir: string,
  options: BuildBundleOptions = {}
): BuildBundleResult {
  const resolvedProjectDir = path.resolve(projectDir);
  const manifestPath = path.join(resolvedProjectDir, "final", "04-asset-manifest.json");
  const todoPath = path.join(resolvedProjectDir, "final", "TODO_USER_ASSETS.md");
  const renderMermaid = options.renderMermaid ?? defaultRenderMermaid;

  const manifest = readManifest(manifestPath);
  const slideTitles = loadSlideTitles(resolvedProjectDir);

  const diagramsWritten: string[] = [];
  const diagramsRendered: string[] = [];

  for (const item of manifest.items) {
    const slidePadded = padSlideNumber(item.slideNumber);

    // 1. Process DATA_DIAGRAM entries containing Mermaid source
    if (item.route === "DATA_DIAGRAM" && item.mermaidCode?.trim()) {
      const mmdRel = `assets/slide-${slidePadded}-diagram.mmd`;
      const svgRel = `assets/slide-${slidePadded}-diagram.svg`;
      const mmdAbs = resolveSafeChildPath(resolvedProjectDir, mmdRel);
      const svgAbs = resolveSafeChildPath(resolvedProjectDir, svgRel);

      writeFileAtomic(mmdAbs, `${item.mermaidCode.trimEnd()}\n`);
      diagramsWritten.push(mmdRel);

      const outcome = normalizeRenderOutcome(renderMermaid(mmdAbs, svgAbs));
      if (outcome === "RENDERED") {
        item.targetFile = svgRel;
        item.status = "READY";
        diagramsRendered.push(svgRel);
      } else if (outcome === "FAILED") {
        item.targetFile = mmdRel;
        item.status = "FAILED";
      } else {
        item.targetFile = mmdRel;
        if (item.status === "READY") {
          item.status = "APPROVED";
        }
      }
    }

    // 2. Normalize unresolved USER_REQUEST items so TODO_USER_ASSETS.md and summary stay aligned
    if (item.route === "USER_REQUEST" && item.status !== "READY" && item.status !== "FAILED") {
      item.status = "NEEDS_USER_ACTION";
      if (!item.targetFile) {
        item.targetFile = `assets/slide-${slidePadded}-user.png`;
      }
    }
  }

  // 3. Aggregate USER_REQUEST and NEEDS_USER_ACTION entries into final/TODO_USER_ASSETS.md
  const todoItems = manifest.items.filter(
    (item) =>
      item.status === "NEEDS_USER_ACTION" ||
      (item.route === "USER_REQUEST" && item.status !== "READY" && item.status !== "FAILED")
  );
  writeFileAtomic(todoPath, renderTodoUserAssets(todoItems, slideTitles));

  // 4. Recalculate manifest summary and persist atomically
  const updatedManifest = writeManifest(manifestPath, manifest);

  // 5. Verify every READY asset physically exists as a regular file on disk (route NONE exempt)
  const missingReadyFiles: string[] = [];
  const failedAssets: string[] = [];

  for (const item of updatedManifest.items) {
    if (item.status === "FAILED") {
      failedAssets.push(item.id);
    }
    if (item.status === "READY" && item.route !== "NONE") {
      if (!item.targetFile) {
        missingReadyFiles.push(`${item.id} (missing targetFile)`);
        continue;
      }
      try {
        const absPath = resolveSafeChildPath(resolvedProjectDir, item.targetFile);
        if (
          absPath === resolvedProjectDir ||
          !fs.existsSync(absPath) ||
          !fs.statSync(absPath).isFile()
        ) {
          missingReadyFiles.push(item.targetFile);
        }
      } catch {
        missingReadyFiles.push(item.targetFile);
      }
    }
  }

  const passed = missingReadyFiles.length === 0 && failedAssets.length === 0;

  return {
    passed,
    manifestPath,
    todoPath,
    summary: updatedManifest.summary,
    missingReadyFiles,
    diagramsWritten,
    diagramsRendered,
    failedAssets,
  };
}

if (isDirectCliInvocation(import.meta.url)) {
  const projectDir = process.argv[2];
  if (!projectDir) {
    console.error("Usage: npx tsx scripts/build-bundle.ts <workspace/project-slug>");
    process.exit(1);
  }
  try {
    const result = buildBundle(projectDir);
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.passed ? 0 : 1);
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    process.exit(1);
  }
}
