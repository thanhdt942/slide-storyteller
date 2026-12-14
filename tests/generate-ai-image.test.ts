import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { AssetManifestSchema } from "../schemas/types.js";
import type { AssetManifest } from "../schemas/types.js";
import {
  MANDATORY_NEGATIVE_SUFFIX,
  generateAiImage,
} from "../scripts/generate-ai-image.js";

const tempDirs: string[] = [];

function createAiWorkspace(includeArtDirection: boolean): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slide-storyteller-ai-"));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  fs.mkdirSync(path.join(dir, "final"), { recursive: true });

  if (includeArtDirection) {
    fs.writeFileSync(
      path.join(dir, "assets", "art-direction.md"),
      [
        "# Art Direction & Visual Style Lock",
        "- Medium: Editorial gouache illustration",
        "- Palette: #F8F9FA background, #0F172A slate, #2563EB cobalt accent",
        "- Lighting: Soft diffused daylight",
        "- Composition: Subject anchored right third, open left negative space",
      ].join("\n"),
      "utf-8"
    );
  }

  const manifest: AssetManifest = {
    projectSlug: "ai-test",
    styleLockFile: "assets/art-direction.md",
    generatedAt: "2026-12-14T15:00:00.000Z",
    summary: { total: 1, ready: 0, needsUserAction: 0, pending: 1 },
    items: [
      {
        id: "slide-01-hero",
        slideNumber: 1,
        route: "AI_GENERATE",
        status: "PROPOSED",
        purpose: "Establish analytical tension visually",
        description: "Editorial metaphor of precision lens aligning scattered light beams",
        aspectRatio: "16:9",
        aiPrompt:
          "Minimalist glass prism converging scattered light beams into one sharp cobalt line",
      },
    ],
  };

  fs.writeFileSync(
    path.join(dir, "final", "04-asset-manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf-8"
  );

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

describe("generateAiImage", () => {
  it("fails fast with a clear error when assets/art-direction.md is missing", async () => {
    const projectDir = createAiWorkspace(false);

    await expect(
      generateAiImage({
        projectDir,
        assetId: "slide-01-hero",
        dryRun: true,
      })
    ).rejects.toThrow(/art-direction\.md/i);
  });

  it("writes the fully assembled style-locked prompt in --dry-run mode and sets status APPROVED", async () => {
    const projectDir = createAiWorkspace(true);

    const result = await generateAiImage({
      projectDir,
      assetId: "slide-01-hero",
      dryRun: true,
    });

    expect(result.status).toBe("APPROVED");
    expect(result.provider).toBe("dry-run");
    expect(result.file).toBe("assets/slide-01-prompt.txt");

    const savedPrompt = fs.readFileSync(
      path.join(projectDir, "assets", "slide-01-prompt.txt"),
      "utf-8"
    );
    expect(savedPrompt).toContain("Editorial gouache illustration");
    expect(savedPrompt).toContain(
      "Minimalist glass prism converging scattered light beams into one sharp cobalt line"
    );
    expect(savedPrompt).toContain(MANDATORY_NEGATIVE_SUFFIX);

    const manifest = AssetManifestSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(projectDir, "final", "04-asset-manifest.json"), "utf-8")
      )
    );
    expect(manifest.items[0]?.status).toBe("APPROVED");
    expect(manifest.summary.pending).toBe(1);
    expect(manifest.summary.ready).toBe(0);
  });

  it("saves assets/slide-XX-gen.png and sets status READY when OpenAI provider returns base64 image", async () => {
    const projectDir = createAiWorkspace(true);
    const pngBytes = await sharp({
      create: {
        width: 1280,
        height: 720,
        channels: 3,
        background: { r: 15, g: 23, b: 42 },
      },
    })
      .png()
      .toBuffer();

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      expect(url).toBe("https://api.openai.com/v1/images/generations");
      const body = JSON.parse(String(init?.body ?? "{}")) as { prompt: string; model: string };
      expect(body.model).toBe("gpt-image-1");
      expect(body.prompt).toContain(MANDATORY_NEGATIVE_SUFFIX);

      return new Response(
        JSON.stringify({
          data: [{ b64_json: pngBytes.toString("base64") }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    };

    const result = await generateAiImage({
      projectDir,
      assetId: "slide-01-hero",
      provider: "openai",
      env: { OPENAI_API_KEY: "sk-test-key" },
      fetchImpl: fakeFetch,
    });

    expect(result.status).toBe("READY");
    expect(result.provider).toBe("openai");
    expect(result.file).toBe("assets/slide-01-gen.png");

    const absPng = path.join(projectDir, "assets", "slide-01-gen.png");
    expect(fs.existsSync(absPng)).toBe(true);
    const meta = await sharp(absPng).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(1280);

    const manifest = AssetManifestSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(projectDir, "final", "04-asset-manifest.json"), "utf-8")
      )
    );
    expect(manifest.items[0]?.status).toBe("READY");
    expect(manifest.items[0]?.targetFile).toBe("assets/slide-01-gen.png");
    expect(manifest.summary.ready).toBe(1);
  });

  it("fails fast when a live provider API key is missing", async () => {
    const projectDir = createAiWorkspace(true);

    await expect(
      generateAiImage({
        projectDir,
        assetId: "slide-01-hero",
        provider: "gemini",
        env: {},
      })
    ).rejects.toThrow(/GEMINI_API_KEY/);
  });

  it("supports gemini and fal provider adapters and writes valid PNGs", async () => {
    const pngBytes = await sharp({
      create: {
        width: 1200,
        height: 675,
        channels: 3,
        background: { r: 37, g: 99, b: 235 },
      },
    })
      .png()
      .toBuffer();

    const geminiDir = createAiWorkspace(true);
    const geminiResult = await generateAiImage({
      projectDir: geminiDir,
      assetId: "slide-01-hero",
      provider: "gemini",
      env: { GEMINI_API_KEY: "gem-test-key" },
      fetchImpl: async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        expect(url).toContain("generativelanguage.googleapis.com");
        expect(url).not.toContain("gem-test-key");
        const headers = new Headers(init?.headers);
        expect(headers.get("x-goog-api-key")).toBe("gem-test-key");
        return new Response(
          JSON.stringify({
            predictions: [{ bytesBase64Encoded: pngBytes.toString("base64") }],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      },
    });
    expect(geminiResult.status).toBe("READY");
    expect(geminiResult.file).toBe("assets/slide-01-gen.png");

    const falDir = createAiWorkspace(true);
    const falResult = await generateAiImage({
      projectDir: falDir,
      assetId: "slide-01-hero",
      provider: "fal",
      env: { FAL_KEY: "fal-test-key" },
      fetchImpl: async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.startsWith("https://fal.run/")) {
          return new Response(
            JSON.stringify({ images: [{ url: "https://cdn.fal.media/out.png" }] }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        return new Response(new Uint8Array(pngBytes), {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      },
    });
    expect(falResult.status).toBe("READY");
    expect(falResult.file).toBe("assets/slide-01-gen.png");
    expect(fs.existsSync(path.join(falDir, "assets", "slide-01-gen.png"))).toBe(true);
  });

  it("rejects non-AI_GENERATE assets, styleLockFile path traversal, invalid FAL_IMAGE_MODEL, and --dry-run=false CLI flag", async () => {
    const dir = createAiWorkspace(true);
    const manifestPath = path.join(dir, "final", "04-asset-manifest.json");
    const manifest = AssetManifestSchema.parse(
      JSON.parse(fs.readFileSync(manifestPath, "utf-8"))
    );

    // Invalid FAL_IMAGE_MODEL rejected
    await expect(
      generateAiImage({
        projectDir: dir,
        assetId: "slide-01-hero",
        provider: "fal",
        env: { FAL_KEY: "fal-key", FAL_IMAGE_MODEL: "../evil?x=1" },
      })
    ).rejects.toThrow(/Invalid FAL_IMAGE_MODEL/i);

    // Non-AI_GENERATE route rejected
    manifest.items[0]!.route = "WEB_SEARCH";
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
    await expect(
      generateAiImage({
        projectDir: dir,
        assetId: "slide-01-hero",
        dryRun: true,
      })
    ).rejects.toThrow(/expected "AI_GENERATE"/i);

    // styleLockFile path traversal rejected
    manifest.items[0]!.route = "AI_GENERATE";
    manifest.styleLockFile = "../../etc/passwd";
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
    await expect(
      generateAiImage({
        projectDir: dir,
        assetId: "slide-01-hero",
        dryRun: true,
      })
    ).rejects.toThrow(/escapes project boundary/i);

    const { parseGenerateCliArgs } = await import("../scripts/generate-ai-image.js");
    expect(() =>
      parseGenerateCliArgs([
        "--project",
        "workspace/demo",
        "--id",
        "slide-01-hero",
        "--dry-run=false",
      ])
    ).toThrow();
    expect(() =>
      parseGenerateCliArgs([
        "--project",
        "workspace/demo",
        "--id",
        "slide-01-hero",
        "--prvider",
        "openai",
      ])
    ).toThrow();
  });

  it("preserves concurrent manifest updates to other assets across async provider calls", async () => {
    const projectDir = createAiWorkspace(true);
    const manifestPath = path.join(projectDir, "final", "04-asset-manifest.json");
    const initial = AssetManifestSchema.parse(
      JSON.parse(fs.readFileSync(manifestPath, "utf-8"))
    );
    initial.items.push({
      id: "slide-02-web",
      slideNumber: 2,
      route: "WEB_SEARCH",
      status: "APPROVED",
      purpose: "Second slide photo",
      description: "Server racks",
      aspectRatio: "16:9",
      searchQuery: "server racks",
    });
    initial.summary.total = 2;
    initial.summary.pending = 2;
    fs.writeFileSync(manifestPath, JSON.stringify(initial, null, 2), "utf-8");

    const pngBytes = await sharp({
      create: {
        width: 1200,
        height: 675,
        channels: 3,
        background: { r: 15, g: 23, b: 42 },
      },
    })
      .png()
      .toBuffer();

    const fakeFetch: typeof fetch = async () => {
      // Simulate another asset script completing slide-02-web while OpenAI call is in flight
      const concurrent = AssetManifestSchema.parse(
        JSON.parse(fs.readFileSync(manifestPath, "utf-8"))
      );
      concurrent.items[1]!.status = "READY";
      concurrent.items[1]!.targetFile = "assets/slide-02-web.jpg";
      concurrent.summary.ready = 1;
      concurrent.summary.pending = 1;
      fs.writeFileSync(manifestPath, JSON.stringify(concurrent, null, 2), "utf-8");

      return new Response(
        JSON.stringify({ data: [{ b64_json: pngBytes.toString("base64") }] }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    };

    const result = await generateAiImage({
      projectDir,
      assetId: "slide-01-hero",
      provider: "openai",
      env: { OPENAI_API_KEY: "sk-test" },
      fetchImpl: fakeFetch,
    });

    expect(result.status).toBe("READY");
    const finalManifest = AssetManifestSchema.parse(
      JSON.parse(fs.readFileSync(manifestPath, "utf-8"))
    );
    expect(finalManifest.items[0]?.status).toBe("READY");
    expect(finalManifest.items[1]?.status).toBe("READY");
    expect(finalManifest.items[1]?.targetFile).toBe("assets/slide-02-web.jpg");
    expect(finalManifest.summary).toEqual({
      total: 2,
      ready: 2,
      needsUserAction: 0,
      pending: 0,
    });
  });
});
