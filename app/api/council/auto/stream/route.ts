import { getCtx, handle, HttpError, parseBody } from "@/lib/api";
import { runAutoCouncil, type AutoEvent } from "@/lib/autoCouncil";
import { AutoSchema } from "@/lib/council";
import { llmAvailable } from "@/lib/llm";
import { assertOpen, loadSession } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Streaming auto council: NDJSON events (seat_start, delta, seat_done, synth_start, done) so answers appear
// as they are written. Auth and validation happen before the stream opens, so errors stay normal JSON.
export const POST = handle(async (req: Request) => {
  const ctx = await getCtx(req);
  if (!(await llmAvailable()).any) throw new HttpError(400, "AUTO_DISABLED", "Auto mode is off: no model reachable (no OPENROUTER_API_KEY, no free provider key, no Workers AI). Paste answers manually.");
  const body = await parseBody(req, AutoSchema);
  const session = await loadSession(ctx.db, body.session_id);
  assertOpen(session);

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AutoEvent) => {
        try {
          controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
        } catch {
          /* client went away; the council still finishes and saves */
        }
      };
      try {
        await runAutoCouncil(ctx, session, body.seats, emit);
      } catch (e) {
        emit({ type: "error", error: e instanceof Error ? e.message : "Auto council failed" });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
});
