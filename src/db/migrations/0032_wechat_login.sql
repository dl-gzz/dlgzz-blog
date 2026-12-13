CREATE TABLE "wechat_login_identity" (
  "subject" text PRIMARY KEY,
  "user_id" text NOT NULL UNIQUE REFERENCES "user" ("id") ON DELETE CASCADE,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "wechat_login_code" (
  "subject" text PRIMARY KEY,
  "purpose" text NOT NULL CHECK ("purpose" IN ('login', 'bind')),
  "digest" text NOT NULL UNIQUE,
  "issued_at" timestamptz NOT NULL DEFAULT now(),
  "expires_at" timestamptz NOT NULL,
  "used_at" timestamptz
);
--> statement-breakpoint
CREATE INDEX "wechat_login_code_expiry" ON "wechat_login_code" ("expires_at");
--> statement-breakpoint
-- Only the server role should have access. In particular, public PostgREST
-- clients must not be able to create or change identity links.
ALTER TABLE "wechat_login_identity" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "wechat_login_code" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "wechat_login_identity", "wechat_login_code" FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  REVOKE ALL ON TABLE "wechat_login_identity", "wechat_login_code" FROM anon;
EXCEPTION WHEN undefined_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  REVOKE ALL ON TABLE "wechat_login_identity", "wechat_login_code" FROM authenticated;
EXCEPTION WHEN undefined_object THEN null;
END $$;
