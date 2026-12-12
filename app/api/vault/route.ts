import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { VaultUpsertSchema } from "@/lib/vault";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const items = await db.list("vault_items");
  return ok({ items: items.sort((a, b) => b.updated_at.localeCompare(a.updated_at)) });
});

export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const { id, ...data } = await parseBody(req, VaultUpsertSchema);
  const updated_at = new Date().toISOString();
  if (id) {
    if (!(await db.get("vault_items", id))) throw new HttpError(404, "NOT_FOUND", "Vault item not found.");
    const row = await db.update("vault_items", id, { ...data, updated_at });
    await audit("vault.update", { id, type: row.type, title: row.title });
    return ok(row);
  }
  const row = await db.insert("vault_items", { ...data, updated_at });
  await audit("vault.create", { id: row.id, type: row.type, title: row.title });
  return ok(row, 201);
});
