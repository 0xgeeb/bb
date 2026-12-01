CREATE TABLE "activity_cursors" (
	"wallet_id" integer NOT NULL,
	"chain" text NOT NULL,
	"last_block" bigint NOT NULL,
	"first_block" bigint NOT NULL,
	"backfill_done" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_cursors_wallet_id_chain_pk" PRIMARY KEY("wallet_id","chain")
);
--> statement-breakpoint
CREATE TABLE "wallet_activity" (
	"id" serial PRIMARY KEY NOT NULL,
	"wallet_id" integer NOT NULL,
	"chain" text NOT NULL,
	"tx_hash" text NOT NULL,
	"token_id" integer NOT NULL,
	"underlying" text NOT NULL,
	"kind" text NOT NULL,
	"raw" text NOT NULL,
	"shares" double precision NOT NULL,
	"usd" double precision,
	"usd_source" text,
	"venue" text,
	"tx_to" text,
	"block_number" bigint NOT NULL,
	"ts" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity_cursors" ADD CONSTRAINT "activity_cursors_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_activity" ADD CONSTRAINT "wallet_activity_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_activity" ADD CONSTRAINT "wallet_activity_token_id_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."tokens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_activity_uniq" ON "wallet_activity" USING btree ("wallet_id","chain","tx_hash","token_id");--> statement-breakpoint
CREATE INDEX "wallet_activity_wallet_ts_idx" ON "wallet_activity" USING btree ("wallet_id","ts");