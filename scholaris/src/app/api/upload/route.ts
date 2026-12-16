import { config } from "@/lib/config";
import { handler, HttpError, json } from "@/lib/http";
import { extractUpload } from "@/lib/upload";

export const POST = handler("upload", async (req: Request) => {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > config.maxUploadBytes + 64 * 1024) throw new HttpError(413, "The file is too large.", "too_large");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "Expected a multipart form upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "No file was uploaded.");
  const extracted = await extractUpload(file, config.maxUploadBytes);
  return json(extracted);
});
