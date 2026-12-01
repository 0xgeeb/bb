CREATE TABLE "token_pools" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"token_id" integer NOT NULL,
	"pair_address" text NOT NULL,
	"dex" text NOT NULL,
	"quote_symbol" text NOT NULL,
	"liquidity_usd" double precision,
	"volume_24h_usd" double precision,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "token_pools" ADD CONSTRAINT "token_pools_token_id_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."tokens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "token_pools_token_pair_uq" ON "token_pools" USING btree ("token_id","pair_address");