import { z } from "zod";
import { ACADEMIC_LEVELS, CITATION_FORMATS, INTENSITIES, LANGUAGES, MODES, STYLES } from "./options";

const ids = <T extends readonly { id: string }[]>(list: T) => list.map((x) => x.id) as [T[number]["id"], ...T[number]["id"][]];

export const ProfileSchema = z.object({
  language: z.enum(ids(LANGUAGES)),
  discipline: z.string().trim().min(1).max(80),
  level: z.enum(ids(ACADEMIC_LEVELS)),
  intensity: z.enum(ids(INTENSITIES)),
  style: z.enum(ids(STYLES)),
  citationFormat: z.enum(ids(CITATION_FORMATS)),
  glossary: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
});

export const ModeSchema = z.enum(ids(MODES));

export const TitleSchema = z.string().trim().min(1, "Title is required").max(200);

/** Text limit is enforced separately (configurable); this is the hard ceiling. */
export const TextSchema = z.string().max(500_000);

export const CreateDocumentSchema = z.object({
  title: TitleSchema.default("Untitled document"),
  text: TextSchema.optional(),
  profile: ProfileSchema.optional(),
});

export const UpdateDocumentSchema = z
  .object({ title: TitleSchema.optional(), draftText: TextSchema.optional(), profile: ProfileSchema.optional() })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const CreateVersionSchema = z.object({
  text: TextSchema,
  kind: z.enum(["manual", "merged", "import"]),
  label: z.string().trim().max(200).optional(),
  runId: z.string().uuid().optional(),
});

export const EditRequestSchema = z.object({
  documentId: z.string().uuid(),
  text: z.string(),
  mode: ModeSchema,
  profile: ProfileSchema,
});

export const AnalyzeRequestSchema = z.object({
  text: TextSchema,
  language: z.enum(ids(LANGUAGES)),
  glossary: z.array(z.string()).max(200).default([]),
});

export const ExportRequestSchema = z.object({
  title: z.string().trim().max(200).default("Document"),
  text: TextSchema,
  format: z.enum(["docx", "pdf", "txt"]),
  language: z.enum(ids(LANGUAGES)).default("en"),
});
