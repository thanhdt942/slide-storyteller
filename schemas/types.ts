import { z } from "zod";

export const WorkflowStateSchema = z.enum(["DISCOVER", "ITERATE", "FINALIZE"]);

export const TopicLensSchema = z.enum([
  "BUSINESS_STRATEGY",
  "RESEARCH_TECH",
  "PITCH_PROPOSAL",
  "WORKSHOP_EDUCATION",
  "STORY_RETROSPECTIVE",
]);

export const VisualRouteSchema = z.enum([
  "AI_GENERATE",
  "WEB_SEARCH",
  "USER_REQUEST",
  "DATA_DIAGRAM",
  "NONE",
]);

export const AssetStatusSchema = z.enum([
  "PROPOSED",
  "APPROVED",
  "READY",
  "NEEDS_USER_ACTION",
  "FAILED",
]);

export const FactTagSchema = z.enum([
  "VERIFIED",
  "HYPOTHESIS",
  "OPINION",
  "NEEDS_USER_DATA",
]);

export const AspectRatioSchema = z.enum(["16:9", "4:3", "1:1", "9:16"]);

export const ProjectStateSchema = z.object({
  projectSlug: z.string().min(1),
  topic: z.string().min(1),
  language: z.string().default("en"),
  state: WorkflowStateSchema.default("DISCOVER"),
  iterationCount: z.number().int().nonnegative().default(0),
  lenses: z.array(TopicLensSchema).min(1).max(2),
  strategy: z.object({
    audience: z.string().optional(),
    objective: z.string().optional(),
    keyMessage: z.string().optional(),
    context: z.string().optional(),
  }),
  chosenMeceAxis: z.string().optional(),
  narrativeArc: z.string().optional(),
  selectedAngles: z.array(z.string()).default([]),
  updatedAt: z.string().datetime(),
});

export const AssetItemSchema = z.object({
  id: z.string().min(1),
  slideNumber: z.number().int().positive(),
  route: VisualRouteSchema,
  status: AssetStatusSchema,
  purpose: z.string(),
  description: z.string(),
  aspectRatio: AspectRatioSchema.default("16:9"),
  targetFile: z.string().optional(),
  aiPrompt: z.string().optional(),
  searchQuery: z.string().optional(),
  sourceUrl: z.string().url().optional(),
  credit: z.string().optional(),
  mermaidCode: z.string().optional(),
  fallbackReason: z.string().optional(),
});

export const AssetManifestSchema = z.object({
  projectSlug: z.string().min(1),
  styleLockFile: z.string().default("assets/art-direction.md"),
  generatedAt: z.string().datetime(),
  summary: z.object({
    total: z.number().int().nonnegative(),
    ready: z.number().int().nonnegative(),
    needsUserAction: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
  }),
  items: z.array(AssetItemSchema),
});

export const SlideContentSchema = z.object({
  slideNumber: z.number().int().positive(),
  part: z.string(),
  headline: z.string().min(5),
  keyTakeaway: z.string(),
  onSlideCopy: z.array(z.string()).max(5),
  speakerNotes: z.string(),
  factTags: z.array(
    z.object({
      claim: z.string(),
      tag: FactTagSchema,
      source: z.string().optional(),
    })
  ),
  visualRefId: z.string().nullable(),
});

export const DeckStructuredSchema = z.object({
  projectSlug: z.string().min(1),
  title: z.string(),
  subtitle: z.string().optional(),
  language: z.string(),
  strategy: ProjectStateSchema.shape.strategy,
  narrativeArc: z.string(),
  slides: z.array(SlideContentSchema).min(1),
});

export type WorkflowState = z.infer<typeof WorkflowStateSchema>;
export type TopicLens = z.infer<typeof TopicLensSchema>;
export type VisualRoute = z.infer<typeof VisualRouteSchema>;
export type AssetStatus = z.infer<typeof AssetStatusSchema>;
export type FactTag = z.infer<typeof FactTagSchema>;
export type AspectRatio = z.infer<typeof AspectRatioSchema>;
export type ProjectState = z.infer<typeof ProjectStateSchema>;
export type AssetItem = z.infer<typeof AssetItemSchema>;
export type AssetManifest = z.infer<typeof AssetManifestSchema>;
export type SlideContent = z.infer<typeof SlideContentSchema>;
export type DeckStructured = z.infer<typeof DeckStructuredSchema>;
