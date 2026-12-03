CREATE TABLE "qr_codes" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" varchar(8) NOT NULL,
	"label" text,
	"destination" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"fg_color" varchar(7) DEFAULT '#000000' NOT NULL,
	"bg_color" varchar(7) DEFAULT '#ffffff' NOT NULL,
	"size" integer DEFAULT 1024 NOT NULL,
	"margin" integer DEFAULT 4 NOT NULL,
	"logo" "bytea",
	"logo_scale" real,
	"scan_count" integer DEFAULT 0 NOT NULL,
	"last_scanned_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "qr_codes_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scans" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"qr_id" integer NOT NULL,
	"scanned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"device" text NOT NULL,
	"country" varchar(2)
);
--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_qr_id_qr_codes_id_fk" FOREIGN KEY ("qr_id") REFERENCES "public"."qr_codes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "qr_codes_created_idx" ON "qr_codes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "scans_qr_time_idx" ON "scans" USING btree ("qr_id","scanned_at");