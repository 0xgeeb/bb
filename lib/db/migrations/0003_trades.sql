CREATE TABLE "trades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"side" text NOT NULL,
	"underlying" text NOT NULL,
	"token_id" integer NOT NULL,
	"from_chain" text NOT NULL,
	"to_chain" text NOT NULL,
	"from_address" text NOT NULL,
	"to_address" text NOT NULL,
	"from_token" text NOT NULL,
	"to_token" text NOT NULL,
	"from_amount" text NOT NULL,
	"to_amount_est" text NOT NULL,
	"shares" double precision NOT NULL,
	"usd" double precision NOT NULL,
	"fees_usd" double precision,
	"tool" text,
	"tx_hash" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"status_detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_token_id_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."tokens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trades_profile_idx" ON "trades" USING btree ("profile_id","created_at");