// Server-Sent Events line parser (OpenRouter streaming). Pure: feed text chunks, get complete events + leftover.

export interface SseResult {
  data: string[]; // payloads of complete "data:" lines, "[DONE]" included
  rest: string; // incomplete trailing line to prepend to the next chunk
}

export function parseSse(buffer: string): SseResult {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const data: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\r$/, "");
    if (!line || line.startsWith(":")) continue; // blank separators, keep-alive comments
    if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  return { data, rest };
}

/** One OpenRouter stream chunk → text delta, final cost, finish reason, or an in-stream error. */
export function readChunk(payload: string): { delta?: string; cost?: number; finish?: string; error?: string; done?: boolean } {
  if (payload === "[DONE]") return { done: true };
  try {
    const j = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>; usage?: { cost?: number }; error?: { message?: string } };
    if (j.error) return { error: j.error.message ?? "stream error" };
    const c = j.choices?.[0];
    return { delta: c?.delta?.content || undefined, finish: c?.finish_reason ?? undefined, cost: typeof j.usage?.cost === "number" ? j.usage.cost : undefined };
  } catch {
    return {};
  }
}

/** NDJSON for our own client stream: one JSON object per line. */
export function parseNdjson<T>(buffer: string): { items: T[]; rest: string } {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const items: T[] = [];
  for (const l of lines) {
    if (!l.trim()) continue;
    try {
      items.push(JSON.parse(l) as T);
    } catch {
      /* skip a malformed line */
    }
  }
  return { items, rest };
}
