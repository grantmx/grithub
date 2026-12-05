import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { readDbConfig } from "./env";

/**
 * Grant or remove the super admin role (design.md §14, 2026-12-05: course
 * publishing only). The database refuses this change from the app's runtime
 * role (migration 0029), so it can only be made here, connected as the
 * database OWNER:
 *
 *   MIGRATION_DATABASE_URL=<owner URL> yarn workspace db db:super-admin grant <email>
 *   MIGRATION_DATABASE_URL=<owner URL> yarn workspace db db:super-admin revoke <email>
 *   MIGRATION_DATABASE_URL=<owner URL> yarn workspace db db:super-admin list
 *
 * The email is passed on the command line only and is never printed or stored
 * in the audit payload (ids only).
 */

export type SuperAdminCommand =
  | { action: "grant" | "revoke"; email: string }
  | { action: "list" };

export type SuperAdminResult =
  | { action: "grant"; userId: string; changed: boolean }
  | { action: "revoke"; userId: string; changed: boolean }
  | { action: "list"; userIds: string[] };

export class SuperAdminError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SuperAdminError";
  }
}

export function parseArgs(argv: readonly string[]): SuperAdminCommand {
  const [action, email] = argv;
  if (action === "list") return { action };
  if ((action === "grant" || action === "revoke") && email?.includes("@")) {
    return { action, email: email.trim() };
  }
  throw new SuperAdminError("Usage: db:super-admin grant <email> | revoke <email> | list");
}

export async function runSuperAdmin(
  sql: postgres.Sql,
  cmd: SuperAdminCommand,
): Promise<SuperAdminResult> {
  if (cmd.action === "list") {
    const rows = await sql<{ userId: string }[]>`
      SELECT user_id AS "userId" FROM role_grants
       WHERE role::text = 'super_admin' AND (expires_at IS NULL OR expires_at > now())
       ORDER BY created_at`;
    return { action: "list", userIds: rows.map((r) => r.userId) };
  }
  return sql.begin(async (tx) => {
    const [user] = await tx<{ id: string; status: string }[]>`
      SELECT id, status FROM users WHERE lower(email) = lower(${cmd.email})`;
    if (!user) throw new SuperAdminError("No account with that email.");
    if (cmd.action === "grant" && user.status !== "active") {
      throw new SuperAdminError("That account isn't active yet: finish sign-up first.");
    }
    const changed =
      cmd.action === "grant"
        ? (
            await tx`
              INSERT INTO role_grants (user_id, role)
              VALUES (${user.id}, 'super_admin')
              ON CONFLICT DO NOTHING
              RETURNING id`
          ).length > 0
        : (
            await tx`
              DELETE FROM role_grants
               WHERE user_id = ${user.id} AND role::text = 'super_admin'
              RETURNING id`
          ).length > 0;
    if (changed) {
      await tx`
        INSERT INTO audit_log (actor_id, action, entity_type, entity_id, after)
        VALUES (NULL, ${cmd.action === "grant" ? "owner.super_admin.granted" : "owner.super_admin.revoked"},
                'user', ${user.id}, ${tx.json({ role: "super_admin" })})`;
    }
    return { action: cmd.action, userId: user.id, changed };
  });
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  (async () => {
    const cmd = parseArgs(process.argv.slice(2));
    const config = readDbConfig(process.env, "MIGRATION_DATABASE_URL");
    const sql = postgres(config.url, { ssl: config.ssl, max: 1, onnotice: () => {} });
    try {
      const r = await runSuperAdmin(sql, cmd);
      if (r.action === "list") {
        console.log(`${r.userIds.length} super admin(s): ${r.userIds.join(", ") || "none"}`);
      } else if (r.action === "grant") {
        console.log(r.changed ? `Super admin granted to user ${r.userId}.` : `User ${r.userId} is already a super admin.`);
      } else {
        console.log(r.changed ? `Super admin removed from user ${r.userId}.` : `User ${r.userId} wasn't a super admin.`);
      }
      console.log("They get it at their next page load (signing out and in isn't needed).");
    } finally {
      await sql.end({ timeout: 5 });
    }
  })().catch((error: unknown) => {
    // Never print the connection string.
    const message = error instanceof Error ? error.message.replace(/postgres(ql)?:\/\/\S+/g, "<url>") : "unknown error";
    console.error("db:super-admin failed:", message);
    process.exit(1);
  });
}
