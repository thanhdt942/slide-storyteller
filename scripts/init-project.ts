import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ProjectStateSchema, TopicLensSchema } from "../schemas/types.js";
import type { ProjectState, TopicLens } from "../schemas/types.js";
import {
  isDirectCliInvocation,
  resolveSafeChildPath,
  writeFileAtomic,
} from "./lib/manifest.js";

const SLUG_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const SKILL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export interface InitProjectOptions {
  slug: string;
  topic: string;
  language?: string;
  lenses?: TopicLens[];
  force?: boolean;
  workspaceRoot?: string;
  templatesDir?: string;
}

export interface InitProjectResult {
  projectDir: string;
  statePath: string;
  state: ProjectState;
  createdFiles: string[];
}

function interpolateTemplate(
  templateContent: string,
  replacements: Record<string, string>
): string {
  return templateContent.replace(/\{\{([A-Z_]+)\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(replacements, key)
      ? (replacements[key] ?? match)
      : match
  );
}

export function initProject(options: InitProjectOptions): InitProjectResult {
  const slug = options.slug.trim();
  const topic = options.topic.trim();
  const language = (options.language ?? "en").trim() || "en";
  const force = options.force ?? false;

  if (!SLUG_PATTERN.test(slug)) {
    throw new Error(
      `Invalid slug "${options.slug}". Use alphanumeric characters, hyphens, or underscores only.`
    );
  }
  if (!topic) {
    throw new Error("Topic must be a non-empty string.");
  }

  const lenses: TopicLens[] =
    options.lenses && options.lenses.length > 0
      ? options.lenses.map((l) => TopicLensSchema.parse(l))
      : ["BUSINESS_STRATEGY"];

  const nowIso = new Date().toISOString();
  const todayDate = nowIso.slice(0, 10);

  // Validate schema and load all templates BEFORE any destructive directory removal
  const state = ProjectStateSchema.parse({
    projectSlug: slug,
    topic,
    language,
    state: "DISCOVER",
    iterationCount: 0,
    lenses,
    strategy: {},
    selectedAngles: [],
    updatedAt: nowIso,
  });

  const workspaceRoot = path.resolve(
    options.workspaceRoot ?? path.join(process.cwd(), "workspace")
  );
  const templatesDir = path.resolve(
    options.templatesDir ?? path.join(SKILL_ROOT, "templates")
  );
  const projectDir = resolveSafeChildPath(workspaceRoot, slug);

  const workingDraftTemplate = fs.readFileSync(
    path.join(templatesDir, "working-draft.template.md"),
    "utf-8"
  );
  const visualTrackerTemplate = fs.readFileSync(
    path.join(templatesDir, "visual-tracker.template.md"),
    "utf-8"
  );

  if (fs.existsSync(projectDir)) {
    if (!force) {
      throw new Error(
        `Project workspace already exists at ${projectDir}. Re-run with --force to overwrite.`
      );
    }
    fs.rmSync(projectDir, { recursive: true, force: true });
  }

  const draftsDir = path.join(projectDir, "drafts");
  const assetsDir = path.join(projectDir, "assets");
  const finalDir = path.join(projectDir, "final");

  fs.mkdirSync(draftsDir, { recursive: true });
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.mkdirSync(finalDir, { recursive: true });

  const statePath = path.join(projectDir, "state.json");
  writeFileAtomic(statePath, `${JSON.stringify(state, null, 2)}\n`);

  const replacements: Record<string, string> = {
    PROJECT_SLUG: slug,
    TOPIC: topic,
    LANGUAGE: language,
    DATE: todayDate,
  };

  const workingDraftPath = path.join(draftsDir, "working-draft.md");
  writeFileAtomic(workingDraftPath, interpolateTemplate(workingDraftTemplate, replacements));

  const visualTrackerPath = path.join(draftsDir, "visual-tracker.md");
  writeFileAtomic(visualTrackerPath, interpolateTemplate(visualTrackerTemplate, replacements));

  const creditsPath = path.join(assetsDir, "credits.md");
  writeFileAtomic(
    creditsPath,
    `# Visual Asset Attribution & Credits\n\nProject: \`${slug}\`\n\n`
  );

  return {
    projectDir,
    statePath,
    state,
    createdFiles: [statePath, workingDraftPath, visualTrackerPath, creditsPath],
  };
}

export function parseInitCliArgs(argv: string[]): InitProjectOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      slug: { type: "string" },
      topic: { type: "string" },
      lang: { type: "string" },
      lens: { type: "string", multiple: true },
      workspace: { type: "string" },
      force: { type: "boolean", default: false },
    },
  });

  if (positionals.length > 0 || !values.slug || !values.topic) {
    throw new Error(
      'Usage: npx tsx scripts/init-project.ts --slug <slug> --topic "<topic>" [--lang en] [--lens BUSINESS_STRATEGY] [--force]'
    );
  }

  const rawLenses = (values.lens ?? [])
    .flatMap((entry) => entry.split(","))
    .map((s) => s.trim())
    .filter(Boolean);

  const lenses =
    rawLenses.length > 0
      ? rawLenses.map((s) => TopicLensSchema.parse(s))
      : undefined;

  return {
    slug: values.slug,
    topic: values.topic,
    language: values.lang ?? "en",
    lenses,
    force: Boolean(values.force),
    workspaceRoot: values.workspace,
  };
}

function runCli(): void {
  const options = parseInitCliArgs(process.argv.slice(2));
  const result = initProject(options);

  console.log(
    JSON.stringify(
      {
        status: "INITIALIZED",
        projectDir: result.projectDir,
        state: result.state,
        createdFiles: result.createdFiles,
      },
      null,
      2
    )
  );
}

if (isDirectCliInvocation(import.meta.url)) {
  try {
    runCli();
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    process.exit(1);
  }
}
