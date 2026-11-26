CREATE TABLE "wallet_balances" (
	"wallet_id" integer NOT NULL,
	"token_id" integer NOT NULL,
	"raw" text NOT NULL,
	"shares" double precision NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_balances_wallet_id_token_id_pk" PRIMARY KEY("wallet_id","token_id")
);
--> statement-breakpoint
CREATE TABLE "wallet_scans" (
	"wallet_id" integer NOT NULL,
	"chain" text NOT NULL,
	"scanned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"error" text,
	CONSTRAINT "wallet_scans_wallet_id_chain_pk" PRIMARY KEY("wallet_id","chain")
);
--> statement-breakpoint
ALTER TABLE "wallet_balances" ADD CONSTRAINT "wallet_balances_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_balances" ADD CONSTRAINT "wallet_balances_token_id_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."tokens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_scans" ADD CONSTRAINT "wallet_scans_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE cascade ON UPDATE no action;