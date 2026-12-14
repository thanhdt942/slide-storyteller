import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AssetManifestSchema } from "../../schemas/types.js";
import type { AssetItem, AssetManifest } from "../../schemas/types.js";

export function padSlideNumber(slideNumber: number): string {
  return String(slideNumber).padStart(2, "0");
}

export function computeManifestSummary(items: AssetItem[]): AssetManifest["summary"] {
  let ready = 0;
  let needsUserAction = 0;
  let pending = 0;

  for (const item of items) {
    if (item.status === "READY") {
      ready++;
    } else if (item.status === "NEEDS_USER_ACTION") {
      needsUserAction++;
    } else if (item.status === "PROPOSED" || item.status === "APPROVED") {
      pending++;
    }
  }

  return {
    total: items.length,
    ready,
    needsUserAction,
    pending,
  };
}

export function writeFileAtomic(filePath: string, content: string | Buffer): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const suffix = crypto.randomBytes(6).toString("hex");
  const tempPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${suffix}.tmp`);
  try {
    fs.writeFileSync(tempPath, content);
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
    } catch {
      // Best-effort cleanup of temp file.
    }
    throw err;
  }
}

export function readManifest(manifestPath: string): AssetManifest {
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Asset manifest not found at ${manifestPath}`);
  }
  const raw: unknown = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
  return AssetManifestSchema.parse(raw);
}

export function writeManifest(
  manifestPath: string,
  manifest: AssetManifest
): AssetManifest {
  const updated: AssetManifest = AssetManifestSchema.parse({
    ...manifest,
    generatedAt: new Date().toISOString(),
    summary: computeManifestSummary(manifest.items),
  });
  writeFileAtomic(manifestPath, `${JSON.stringify(updated, null, 2)}\n`);
  return updated;
}

export function resolveSafeChildPath(baseDir: string, relativePath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativePath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)
  ) {
    throw new Error(`Path escapes project boundary: ${relativePath}`);
  }
  return resolvedTarget;
}

export function isDirectCliInvocation(importMetaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === path.resolve(fileURLToPath(importMetaUrl));
}
