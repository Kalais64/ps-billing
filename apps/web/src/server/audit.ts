import type { Db } from "./db";

export type ActorType = "system" | "staff" | "customer" | "tv" | "webhook";

export async function audit(
  q: Db,
  actor: { type: ActorType; id?: string | null },
  action: string,
  entity?: { type: string; id: string } | null,
  data: Record<string, unknown> = {},
  at?: Date,
): Promise<void> {
  await q.query(
    `insert into audit_log (actor_type, actor_id, action, entity, entity_id, data, created_at) values ($1,$2,$3,$4,$5,$6, coalesce($7::timestamptz, now()))`,
    [actor.type, actor.id ?? null, action, entity?.type ?? null, entity?.id ?? null, JSON.stringify(data), at ?? null],
  );
}
