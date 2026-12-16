import { handler, json } from "@/lib/http";
import { listRuns } from "@/lib/repo";

export const GET = handler("runs.list", async () => json({ runs: listRuns() }));
