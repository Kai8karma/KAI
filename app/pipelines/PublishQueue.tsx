"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { nextQueueStatus } from "@/lib/pipeline";
import { useUi } from "@/lib/store";
import type { QueueItem } from "@/lib/types";
import { Badge, Button, Collapsible, CopyButton } from "@/components/ui";

const CLS: Record<QueueItem["status"], string> = {
  Draft: "bg-line text-muted",
  Approved: "bg-brand/15 text-brand",
  Scheduled: "bg-partial/15 text-partial",
  Published: "bg-agree/15 text-agree",
};
const LABEL: Record<string, string> = { Approved: "Approve", Scheduled: "Mark scheduled", Published: "I posted it" };

/** Draft → Approved → Scheduled → Published. Each step is your tap; the app never posts. */
export function PublishQueue({ filter }: { filter?: (q: QueueItem) => boolean }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const q = useQuery({ queryKey: ["queue"], queryFn: () => api<{ items: QueueItem[] }>("/api/queue") });
  const items = (q.data?.items ?? []).filter(filter ?? (() => true));
  return (
    <section className="mt-6 space-y-2" aria-labelledby="pq">
      <h2 id="pq" className="text-sm font-semibold uppercase tracking-wide text-muted">
        Publish Queue
      </h2>
      {items.length === 0 && <p className="text-sm text-muted">Nothing queued. “Publish to Queue” from a Council final or a pipeline adds drafts here.</p>}
      {items.map((i) => {
        const next = nextQueueStatus(i.status);
        return (
          <article key={i.id} className="space-y-2 rounded-card border border-line bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 font-semibold">{i.title}</p>
              <Badge className={`shrink-0 ${CLS[i.status]}`}>{i.status}</Badge>
            </div>
            <p className="text-xs text-muted">
              {i.kind.replace(/_/g, " ")} · from {i.source}
              {i.affiliate_link ? " · affiliate link attached" : ""}
            </p>
            {i.content && <Collapsible text={i.content} lines={3} />}
            <div className="grid grid-cols-2 gap-2">
              <CopyButton text={`${i.content}${i.affiliate_link ? `\n\n${i.affiliate_link}` : ""}`} label="Copy post" />
              {next ? (
                <Button
                  tone={next === "Published" ? "green" : "primary"}
                  onClick={async () => {
                    try {
                      await api("/api/queue/advance", { body: { id: i.id } });
                      await qc.invalidateQueries({ queryKey: ["queue"] });
                    } catch (e) {
                      toast(e instanceof Error ? e.message : "Failed", "err");
                    }
                  }}
                >
                  {LABEL[next]}
                </Button>
              ) : (
                <span className="flex items-center justify-center text-xs text-agree">Done</span>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
