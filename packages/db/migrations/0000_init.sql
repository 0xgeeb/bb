CREATE TABLE "reference_price_history" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"symbol" text NOT NULL,
	"price" double precision NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reference_prices" (
	"symbol" text PRIMARY KEY NOT NULL,
	"price" double precision NOT NULL,
	"regular_price" double precision,
	"previous_close" double precision,
	"market_state" text,
	"source" text NOT NULL,
	"market_time" timestamp with time zone,
	"quoted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "registry_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"stats" jsonb,
	"errors" jsonb
);
--> statement-breakpoint
CREATE TABLE "token_price_history" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"token_id" integer NOT NULL,
	"price_per_share" double precision NOT NULL,
	"liquidity_usd" double precision,
	"ts" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "token_quotes" (
	"token_id" integer PRIMARY KEY NOT NULL,
	"price_per_token" double precision,
	"price_per_share" double precision,
	"multiplier" double precision,
	"liquidity_usd" double precision,
	"volume_24h_usd" double precision,
	"source" text NOT NULL,
	"quoted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"underlying" text NOT NULL,
	"issuer" text NOT NULL,
	"chain" text NOT NULL,
	"address" text NOT NULL,
	"symbol" text NOT NULL,
	"name" text NOT NULL,
	"decimals" integer NOT NULL,
	"share_model" text NOT NULL,
	"trust" text NOT NULL,
	"source" text NOT NULL,
	"fingerprint" text,
	"active" boolean DEFAULT true NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "underlyings" (
	"symbol" text PRIMARY KEY NOT NULL,
	"name" text,
	"isin" text,
	"exchange" text,
	"logo" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reference_prices" ADD CONSTRAINT "reference_prices_symbol_underlyings_symbol_fk" FOREIGN KEY ("symbol") REFERENCES "public"."underlyings"("symbol") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "token_price_history" ADD CONSTRAINT "token_price_history_token_id_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."tokens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "token_quotes" ADD CONSTRAINT "token_quotes_token_id_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."tokens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_underlying_underlyings_symbol_fk" FOREIGN KEY ("underlying") REFERENCES "public"."underlyings"("symbol") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rph_symbol_ts_idx" ON "reference_price_history" USING btree ("symbol","ts");--> statement-breakpoint
CREATE INDEX "tph_token_ts_idx" ON "token_price_history" USING btree ("token_id","ts");--> statement-breakpoint
CREATE UNIQUE INDEX "tokens_chain_address_uq" ON "tokens" USING btree ("chain","address");--> statement-breakpoint
CREATE INDEX "tokens_underlying_idx" ON "tokens" USING btree ("underlying");