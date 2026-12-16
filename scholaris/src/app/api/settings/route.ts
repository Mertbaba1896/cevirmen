import { handler, json, parseJson } from "@/lib/http";
import { deleteAllDocuments, getDefaultProfile, setDefaultProfile } from "@/lib/repo";
import { ProfileSchema } from "@/lib/validation";

export const GET = handler("settings.get", async () => json({ defaultProfile: getDefaultProfile() }));

export const PUT = handler("settings.put", async (req: Request) => {
  const profile = await parseJson(req, ProfileSchema);
  setDefaultProfile(profile);
  return json({ defaultProfile: profile });
});

/** Permanently deletes every document, version and edit run. */
export const DELETE = handler("settings.deleteAll", async (req: Request) => {
  if (new URL(req.url).searchParams.get("confirm") !== "delete-all") {
    return json({ error: "Missing confirmation.", code: "confirmation_required" }, 400);
  }
  return json({ deleted: deleteAllDocuments() });
});
