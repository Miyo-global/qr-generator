import { sql } from "drizzle-orm";
import {
  bigserial,
  customType,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const qrCodes = pgTable(
  "qr_codes",
  {
    id: serial("id").primaryKey(),
    // Unique forever: rows are only soft-deleted, so a code can never be reused.
    code: varchar("code", { length: 8 }).notNull().unique(),
    label: text("label"),
    destination: text("destination").notNull(),
    status: text("status", { enum: ["active", "stopped"] }).notNull().default("active"),
    fgColor: varchar("fg_color", { length: 7 }).notNull().default("#000000"),
    bgColor: varchar("bg_color", { length: 7 }).notNull().default("#ffffff"),
    size: integer("size").notNull().default(1024),
    margin: integer("margin").notNull().default(4),
    // Sanitized PNG (re-encoded by sharp, metadata stripped). Never the raw upload.
    logo: bytea("logo"),
    logoScale: real("logo_scale"),
    scanCount: integer("scan_count").notNull().default(0),
    lastScannedAt: timestamp("last_scanned_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [index("qr_codes_created_idx").on(t.createdAt)],
);

export const scans = pgTable(
  "scans",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    qrId: integer("qr_id")
      .notNull()
      .references(() => qrCodes.id),
    scannedAt: timestamp("scanned_at", { withTimezone: true }).notNull().default(sql`now()`),
    device: text("device").notNull(), // mobile | tablet | desktop | bot
    country: varchar("country", { length: 2 }), // from x-vercel-ip-country; no IPs stored
  },
  (t) => [index("scans_qr_time_idx").on(t.qrId, t.scannedAt)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(), // "<bucket>:<sha256(ip)>"
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});

export type QrCode = typeof qrCodes.$inferSelect;
