import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { AssetManifestSchema } from "../schemas/types.js";
import type { AssetManifest } from "../schemas/types.js";
import {
  WATERMARK_DOMAIN_BLOCKLIST,
  downloadAndVerifyImage,
  isBlockedDomain,
  searchAndFetchWebImage,
} from "../scripts/fetch-web-image.js";

const tempDirs: string[] = [];

function createWorkspaceWithWebAsset(searchQuery = "modern solar farm aerial"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slide-storyteller-web-"));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  fs.mkdirSync(path.join(dir, "final"), { recursive: true });
  fs.writeFileSync(path.join(dir, "assets", "credits.md"), "# Credits\n\n", "utf-8");

  const manifest: AssetManifest = {
    projectSlug: "web-test",
    styleLockFile: "assets/art-direction.md",
    generatedAt: "2026-12-14T15:00:00.000Z",
    summary: { total: 1, ready: 0, needsUserAction: 0, pending: 1 },
    items: [
      {
        id: "slide-04-web",
        slideNumber: 4,
        route: "WEB_SEARCH",
        status: "APPROVED",
        purpose: "Show real-world grid-scale solar installation",
        description: "High-resolution aerial photo of a utility solar farm",
        aspectRatio: "16:9",
        searchQuery,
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

async function makePngBuffer(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 24, g: 64, b: 128 },
    },
  })
    .png()
    .toBuffer();
}

function makeFakeResponse(
  body: Buffer | string,
  init: { status?: number; contentType?: string } = {}
): Response {
  const status = init.status ?? 200;
  const contentType = init.contentType ?? "image/png";
  const payload = typeof body === "string" ? body : new Uint8Array(body);
  return new Response(payload, {
    status,
    headers: { "content-type": contentType },
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("isBlockedDomain", () => {
  it("blocks every domain in WATERMARK_DOMAIN_BLOCKLIST and their subdomains", () => {
    for (const domain of WATERMARK_DOMAIN_BLOCKLIST) {
      expect(isBlockedDomain(`https://${domain}/photo/123.jpg`)).toBe(true);
      expect(isBlockedDomain(`https://media.${domain}/photo/123.jpg`)).toBe(true);
      expect(isBlockedDomain(`https://cdn.sub.${domain}/img.png`)).toBe(true);
    }
  });

  it("blocks invalid URLs and non-http(s) schemes while allowing clean hosts", () => {
    expect(isBlockedDomain("not-a-url")).toBe(true);
    expect(isBlockedDomain("file:///etc/passwd")).toBe(true);
    expect(isBlockedDomain("https://images.unsplash.com/photo-123")).toBe(false);
    expect(isBlockedDomain("https://upload.wikimedia.org/wikipedia/commons/a.jpg")).toBe(false);
  });
});

describe("downloadAndVerifyImage", () => {
  it("auto-downgrades blocked watermarked stock domains to USER_REQUEST", async () => {
    const projectDir = createWorkspaceWithWebAsset();

    const result = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://media.gettyimages.com/id/12345/photo.jpg",
    });

    expect(result.status).toBe("FALLBACK_USER_REQUEST");
    expect(result.reason).toContain("Blocked watermarked stock domain");

    const manifest = AssetManifestSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(projectDir, "final", "04-asset-manifest.json"), "utf-8")
      )
    );
    const item = manifest.items[0];
    expect(item?.route).toBe("USER_REQUEST");
    expect(item?.status).toBe("NEEDS_USER_ACTION");
    expect(item?.fallbackReason).toBeTruthy();
    expect(manifest.summary.needsUserAction).toBe(1);
  });

  it("auto-downgrades HTTP 404 responses to USER_REQUEST with non-empty fallbackReason", async () => {
    const projectDir = createWorkspaceWithWebAsset();
    const fakeFetch: typeof fetch = async () =>
      makeFakeResponse("Not Found", { status: 404, contentType: "text/plain" });

    const result = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://images.unsplash.com/missing.jpg",
      fetchImpl: fakeFetch,
    });

    expect(result.status).toBe("FALLBACK_USER_REQUEST");
    expect(result.reason).toContain("404");

    const manifest = AssetManifestSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(projectDir, "final", "04-asset-manifest.json"), "utf-8")
      )
    );
    expect(manifest.items[0]?.route).toBe("USER_REQUEST");
    expect(manifest.items[0]?.status).toBe("NEEDS_USER_ACTION");
    expect(manifest.items[0]?.fallbackReason).toContain("404");
  });

  it("auto-downgrades undersized 400x300px images to USER_REQUEST", async () => {
    const projectDir = createWorkspaceWithWebAsset();
    const tinyPng = await makePngBuffer(400, 300);
    const fakeFetch: typeof fetch = async () =>
      makeFakeResponse(tinyPng, { status: 200, contentType: "image/png" });

    const result = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://images.unsplash.com/tiny.png",
      fetchImpl: fakeFetch,
    });

    expect(result.status).toBe("FALLBACK_USER_REQUEST");
    expect(result.reason).toContain("400x300px");

    const manifest = AssetManifestSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(projectDir, "final", "04-asset-manifest.json"), "utf-8")
      )
    );
    expect(manifest.items[0]?.route).toBe("USER_REQUEST");
    expect(manifest.items[0]?.status).toBe("NEEDS_USER_ACTION");
    expect(manifest.items[0]?.fallbackReason).toContain("Resolution too low");
  });

  it("saves verified high-resolution images, updates manifest to READY, and records attribution", async () => {
    const projectDir = createWorkspaceWithWebAsset();
    const hdPng = await makePngBuffer(1280, 720);
    const fakeFetch: typeof fetch = async () =>
      makeFakeResponse(hdPng, { status: 200, contentType: "image/png" });

    const result = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://images.unsplash.com/photo-hd.png",
      creditText: "Jane Photographer / Unsplash",
      fetchImpl: fakeFetch,
    });

    expect(result).toEqual({
      status: "READY",
      file: "assets/slide-04-web.png",
    });

    const savedPath = path.join(projectDir, "assets", "slide-04-web.png");
    expect(fs.existsSync(savedPath)).toBe(true);
    const savedMeta = await sharp(savedPath).metadata();
    expect(savedMeta.width).toBe(1280);
    expect(savedMeta.height).toBe(720);

    const manifest = AssetManifestSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(projectDir, "final", "04-asset-manifest.json"), "utf-8")
      )
    );
    expect(manifest.items[0]?.route).toBe("WEB_SEARCH");
    expect(manifest.items[0]?.status).toBe("READY");
    expect(manifest.items[0]?.targetFile).toBe("assets/slide-04-web.png");
    expect(manifest.items[0]?.credit).toBe("Jane Photographer / Unsplash");
    expect(manifest.items[0]?.fallbackReason).toBeUndefined();
    expect(manifest.summary.ready).toBe(1);

    const credits = fs.readFileSync(path.join(projectDir, "assets", "credits.md"), "utf-8");
    expect(credits).toContain("Jane Photographer / Unsplash");
    expect(credits).toContain("https://images.unsplash.com/photo-hd.png");

    // Re-running with identical image URL should not duplicate the attribution line
    await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://images.unsplash.com/photo-hd.png",
      creditText: "Jane Photographer / Unsplash",
      fetchImpl: fakeFetch,
    });
    const creditsAfterRerun = fs.readFileSync(
      path.join(projectDir, "assets", "credits.md"),
      "utf-8"
    );
    expect(creditsAfterRerun.match(/photo-hd\.png/g)).toHaveLength(1);
  });

  it("blocks HTTP redirects that land on watermarked stock domains", async () => {
    const projectDir = createWorkspaceWithWebAsset();
    const hdPng = await makePngBuffer(1280, 720);
    const fakeFetch: typeof fetch = async () => {
      const response = makeFakeResponse(hdPng, { status: 200, contentType: "image/png" });
      Object.defineProperty(response, "url", {
        value: "https://media.shutterstock.com/redirected-watermarked.png",
      });
      return response;
    };

    const result = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://proxy.example.com/image/123",
      fetchImpl: fakeFetch,
    });

    expect(result.status).toBe("FALLBACK_USER_REQUEST");
    expect(result.reason).toContain("redirect");
  });

  it("transcodes WebP images to valid JPEG bytes and rejects non-image 200 responses", async () => {
    const projectDir = createWorkspaceWithWebAsset();
    const htmlFetch: typeof fetch = async () =>
      makeFakeResponse("<html>not an image</html>", {
        status: 200,
        contentType: "text/html",
      });

    const htmlResult = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://example.com/page.html",
      fetchImpl: htmlFetch,
    });
    expect(htmlResult.status).toBe("FALLBACK_USER_REQUEST");
    expect(htmlResult.reason).toContain("content-type");

    const webpBuffer = await sharp({
      create: {
        width: 1200,
        height: 675,
        channels: 3,
        background: { r: 20, g: 80, b: 140 },
      },
    })
      .webp()
      .toBuffer();

    const webpFetch: typeof fetch = async () =>
      makeFakeResponse(webpBuffer, { status: 200, contentType: "image/webp" });

    const webpResult = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://cdn.example.com/photo.webp",
      creditText: "  ",
      fetchImpl: webpFetch,
    });

    expect(webpResult).toEqual({
      status: "READY",
      file: "assets/slide-04-web.jpg",
    });
    const savedMeta = await sharp(
      path.join(projectDir, "assets", "slide-04-web.jpg")
    ).metadata();
    expect(savedMeta.format).toBe("jpeg");

    const manifest = AssetManifestSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(projectDir, "final", "04-asset-manifest.json"), "utf-8")
      )
    );
    expect(manifest.items[0]?.credit).toBe("cdn.example.com");
  });

  it("rejects non-WEB_SEARCH routes like AI_GENERATE instead of overwriting them", async () => {
    const projectDir = createWorkspaceWithWebAsset();
    const manifestPath = path.join(projectDir, "final", "04-asset-manifest.json");
    const manifest = AssetManifestSchema.parse(
      JSON.parse(fs.readFileSync(manifestPath, "utf-8"))
    );
    manifest.items[0]!.route = "AI_GENERATE";
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");

    await expect(
      downloadAndVerifyImage({
        projectDir,
        assetId: "slide-04-web",
        imageUrl: "https://images.unsplash.com/photo.png",
        fetchImpl: async () => {
          throw new Error("Should not perform network fetch on invalid route");
        },
      })
    ).rejects.toThrow(/expected "WEB_SEARCH"/i);
  });

  it("supports serper and tavily search providers and rejects unknown CLI flags", async () => {
    const hdPng = await makePngBuffer(1200, 675);

    const serperDir = createWorkspaceWithWebAsset("solar array");
    const serperResult = await searchAndFetchWebImage({
      projectDir: serperDir,
      assetId: "slide-04-web",
      provider: "serper",
      apiKey: "serper-key",
      fetchImpl: async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url === "https://google.serper.dev/images") {
          return makeFakeResponse(
            JSON.stringify({
              images: [{ imageUrl: "https://cdn.example.com/solar.png", source: "Energy News" }],
            }),
            { status: 200, contentType: "application/json" }
          );
        }
        return makeFakeResponse(hdPng, { status: 200, contentType: "image/png" });
      },
    });
    expect(serperResult.status).toBe("READY");

    const tavilyDir = createWorkspaceWithWebAsset("wind turbines");
    const tavilyResult = await searchAndFetchWebImage({
      projectDir: tavilyDir,
      assetId: "slide-04-web",
      provider: "tavily",
      apiKey: "tavily-key",
      fetchImpl: async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url === "https://api.tavily.com/search") {
          return makeFakeResponse(
            JSON.stringify({
              images: [{ url: "https://cdn.example.com/wind.png", description: "Wind Farm" }],
            }),
            { status: 200, contentType: "application/json" }
          );
        }
        return makeFakeResponse(hdPng, { status: 200, contentType: "image/png" });
      },
    });
    expect(tavilyResult.status).toBe("READY");

    const { parseFetchCliArgs } = await import("../scripts/fetch-web-image.js");
    expect(() =>
      parseFetchCliArgs(["--project", "ws/demo", "--id", "s1", "--unknown", "x"])
    ).toThrow();
    expect(() =>
      parseFetchCliArgs([
        "--project",
        "ws/demo",
        "--id",
        "s1",
        "--url",
        "https://example.com/a.png",
        "--search-provider",
        "unsplash",
      ])
    ).toThrow(/mutually exclusive/i);
  });

  it("blocks private/loopback hosts (RFC 1918, IPv4-mapped IPv6, trailing dot) and prevents outbound hops to blocked redirect targets", async () => {
    const projectDir = createWorkspaceWithWebAsset();
    const { isPrivateOrLoopbackHost } = await import("../scripts/fetch-web-image.js");

    expect(isPrivateOrLoopbackHost("localhost.")).toBe(true);
    expect(isPrivateOrLoopbackHost("10.0.0.5")).toBe(true);
    expect(isPrivateOrLoopbackHost("172.16.0.1")).toBe(true);
    expect(isPrivateOrLoopbackHost("192.168.1.10")).toBe(true);
    expect(isPrivateOrLoopbackHost("::ffff:7f00:1")).toBe(true);
    expect(isPrivateOrLoopbackHost("::ffff:a9fe:a9fe")).toBe(true);
    expect(isPrivateOrLoopbackHost("fe80::1")).toBe(true);
    expect(isPrivateOrLoopbackHost("fc00::1")).toBe(true);
    expect(isPrivateOrLoopbackHost("images.unsplash.com")).toBe(false);
    expect(isBlockedDomain("https://shutterstock.com./photo.jpg")).toBe(true);

    const privateRes = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "http://[::ffff:127.0.0.1]/secret.png",
      fetchImpl: async () => {
        throw new Error("Should never fetch private/loopback host");
      },
    });
    expect(privateRes.status).toBe("FALLBACK_USER_REQUEST");
    expect(privateRes.reason).toMatch(/private or loopback/i);

    // 302 redirect hop to private host must be stopped BEFORE contacting the target
    const calledUrls: string[] = [];
    const redirectRes = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://proxy.example.com/start",
      fetchImpl: async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        calledUrls.push(url);
        return new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data/" },
        });
      },
    });
    expect(redirectRes.status).toBe("FALLBACK_USER_REQUEST");
    expect(redirectRes.reason).toMatch(/private or loopback/i);
    expect(calledUrls).toEqual(["https://proxy.example.com/start"]);
  });

  it("enforces image size limit on both Content-Length header and streamed body", async () => {
    const projectDir = createWorkspaceWithWebAsset();

    const headerCapRes = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://cdn.example.com/huge-header.png",
      fetchImpl: async () =>
        new Response("small", {
          status: 200,
          headers: {
            "content-type": "image/png",
            "content-length": String(30 * 1024 * 1024),
          },
        }),
    });
    expect(headerCapRes.status).toBe("FALLBACK_USER_REQUEST");
    expect(headerCapRes.reason).toMatch(/maximum allowed size/i);

    const streamCapRes = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://cdn.example.com/huge-stream.png",
      fetchImpl: async () => {
        const chunk = new Uint8Array(6 * 1024 * 1024);
        let sent = 0;
        const stream = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (sent >= 5) {
              controller.close();
              return;
            }
            sent++;
            controller.enqueue(chunk);
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      },
    });
    expect(streamCapRes.status).toBe("FALLBACK_USER_REQUEST");
    expect(streamCapRes.reason).toMatch(/maximum allowed size/i);
  });

  it("rejects direct USER_REQUEST assets without fallbackReason and clears stale web metadata on downgrade", async () => {
    const projectDir = createWorkspaceWithWebAsset();
    const manifestPath = path.join(projectDir, "final", "04-asset-manifest.json");

    // Pre-populate stale web targetFile/sourceUrl/credit on a WEB_SEARCH item, then downgrade
    const manifest = AssetManifestSchema.parse(
      JSON.parse(fs.readFileSync(manifestPath, "utf-8"))
    );
    manifest.items[0]!.targetFile = "assets/slide-04-web.jpg";
    manifest.items[0]!.sourceUrl = "https://old.example.com/stale.jpg";
    manifest.items[0]!.credit = "Old Credit";
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");

    const downgraded = await downloadAndVerifyImage({
      projectDir,
      assetId: "slide-04-web",
      imageUrl: "https://www.shutterstock.com/watermarked.jpg",
    });
    expect(downgraded.status).toBe("FALLBACK_USER_REQUEST");

    const afterDowngrade = AssetManifestSchema.parse(
      JSON.parse(fs.readFileSync(manifestPath, "utf-8"))
    );
    expect(afterDowngrade.items[0]?.targetFile).toBeUndefined();
    expect(afterDowngrade.items[0]?.sourceUrl).toBeUndefined();
    expect(afterDowngrade.items[0]?.credit).toBeUndefined();

    // Now test a direct USER_REQUEST asset (no fallbackReason): must be rejected
    delete afterDowngrade.items[0]!.fallbackReason;
    fs.writeFileSync(manifestPath, JSON.stringify(afterDowngrade, null, 2), "utf-8");

    await expect(
      downloadAndVerifyImage({
        projectDir,
        assetId: "slide-04-web",
        imageUrl: "https://images.unsplash.com/photo.png",
        fetchImpl: async () => {
          throw new Error("Should not fetch for direct USER_REQUEST");
        },
      })
    ).rejects.toThrow(/expected "WEB_SEARCH"/i);
  });
});

describe("searchAndFetchWebImage", () => {
  it("tests candidate URLs sequentially and recovers cleanly when candidate 2 passes after candidate 1 fails", async () => {
    const projectDir = createWorkspaceWithWebAsset("solar farm aerial");
    const smallPng = await makePngBuffer(400, 300);
    const hdPng = await makePngBuffer(1200, 675);

    const fakeFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://api.unsplash.com/search/photos")) {
        return makeFakeResponse(
          JSON.stringify({
            results: [
              {
                urls: { regular: "https://images.unsplash.com/too-small.png" },
                user: { name: "First Author" },
              },
              {
                urls: { regular: "https://images.unsplash.com/good-hd.png" },
                user: { name: "Second Author" },
              },
            ],
          }),
          { status: 200, contentType: "application/json" }
        );
      }
      if (url === "https://images.unsplash.com/too-small.png") {
        return makeFakeResponse(smallPng, { status: 200, contentType: "image/png" });
      }
      if (url === "https://images.unsplash.com/good-hd.png") {
        return makeFakeResponse(hdPng, { status: 200, contentType: "image/png" });
      }
      return makeFakeResponse("Not Found", { status: 404, contentType: "text/plain" });
    };

    const result = await searchAndFetchWebImage({
      projectDir,
      assetId: "slide-04-web",
      provider: "unsplash",
      apiKey: "test-unsplash-key",
      fetchImpl: fakeFetch,
    });

    expect(result.status).toBe("READY");
    expect(result.file).toBe("assets/slide-04-web.png");
    expect(result.attemptedUrls).toEqual([
      "https://images.unsplash.com/too-small.png",
      "https://images.unsplash.com/good-hd.png",
    ]);

    const manifest = AssetManifestSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(projectDir, "final", "04-asset-manifest.json"), "utf-8")
      )
    );
    expect(manifest.items[0]?.route).toBe("WEB_SEARCH");
    expect(manifest.items[0]?.status).toBe("READY");
    expect(manifest.items[0]?.fallbackReason).toBeUndefined();
  });

  it("keeps FALLBACK_USER_REQUEST when all candidate URLs fail quality gates", async () => {
    const projectDir = createWorkspaceWithWebAsset("solar farm aerial");
    const fakeFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://api.pexels.com/v1/search")) {
        return makeFakeResponse(
          JSON.stringify({
            photos: [
              {
                src: { large2x: "https://www.shutterstock.com/blocked-1.jpg" },
                photographer: "Blocked One",
              },
              {
                src: { large2x: "https://images.pexels.com/missing-2.jpg" },
                photographer: "Missing Two",
              },
            ],
          }),
          { status: 200, contentType: "application/json" }
        );
      }
      return makeFakeResponse("Not Found", { status: 404, contentType: "text/plain" });
    };

    const result = await searchAndFetchWebImage({
      projectDir,
      assetId: "slide-04-web",
      provider: "pexels",
      apiKey: "test-pexels-key",
      fetchImpl: fakeFetch,
    });

    expect(result.status).toBe("FALLBACK_USER_REQUEST");
    expect(result.attemptedUrls).toHaveLength(2);

    const manifest = AssetManifestSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(projectDir, "final", "04-asset-manifest.json"), "utf-8")
      )
    );
    expect(manifest.items[0]?.route).toBe("USER_REQUEST");
    expect(manifest.items[0]?.status).toBe("NEEDS_USER_ACTION");
    expect(manifest.items[0]?.fallbackReason).toBeTruthy();
  });
});
