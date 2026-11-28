CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor_user_id" integer,
	"actor_email" text NOT NULL,
	"actor_role" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text DEFAULT '' NOT NULL,
	"old_value_json" jsonb,
	"new_value_json" jsonb,
	"ip_address" text DEFAULT 'unknown' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "common_manifold_locations" (
	"id" serial PRIMARY KEY NOT NULL,
	"location" text NOT NULL,
	"quantity" integer NOT NULL,
	"outlets_per_manifold" integer DEFAULT 1 NOT NULL,
	"crane_link" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_name" text NOT NULL,
	"contact_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"country" text DEFAULT 'Saudi Arabia' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pdf_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"doc_type" text NOT NULL,
	"verification_hash" text NOT NULL,
	"generated_by_user_id" integer NOT NULL,
	"generated_by_name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "pdf_documents_verification_hash_unique" UNIQUE("verification_hash")
);
--> statement-breakpoint
CREATE TABLE "price_categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"quote_scope" text DEFAULT 'BA_EQUIPMENT' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "price_categories_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "price_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"item_id" integer NOT NULL,
	"old_landed_cost" double precision NOT NULL,
	"new_landed_cost" double precision NOT NULL,
	"old_markup_pct" double precision NOT NULL,
	"new_markup_pct" double precision NOT NULL,
	"effective_date" text NOT NULL,
	"reason" text DEFAULT 'Price Master Update' NOT NULL,
	"changed_by_user_id" integer,
	"changed_by_email" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"category_id" integer NOT NULL,
	"part_no" text NOT NULL,
	"description" text NOT NULL,
	"unit" text DEFAULT 'Nos' NOT NULL,
	"unit_landed_cost" double precision NOT NULL,
	"default_markup_pct" double precision DEFAULT 0.3 NOT NULL,
	"option_group" text,
	"option_value" text,
	"effective_date" text DEFAULT '2017-01-01' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "price_items_part_no_unique" UNIQUE("part_no")
);
--> statement-breakpoint
CREATE TABLE "quantity_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"item_part_no" text NOT NULL,
	"formula_key" text NOT NULL,
	"multiplier" double precision DEFAULT 1 NOT NULL,
	"fixed_quantity" double precision DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "quantity_rules_item_part_no_unique" UNIQUE("item_part_no")
);
--> statement-breakpoint
CREATE TABLE "quotation_boq_lines" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"category_code" text NOT NULL,
	"category_name" text NOT NULL,
	"category_sort_order" integer DEFAULT 0 NOT NULL,
	"part_no" text NOT NULL,
	"description" text NOT NULL,
	"unit" text DEFAULT 'Nos' NOT NULL,
	"auto_quantity" double precision DEFAULT 0 NOT NULL,
	"override_quantity" double precision,
	"override_reason" text,
	"final_quantity" double precision DEFAULT 0 NOT NULL,
	"unit_landed_cost" double precision DEFAULT 0 NOT NULL,
	"total_landed_cost" double precision DEFAULT 0 NOT NULL,
	"markup_pct" double precision DEFAULT 0.3 NOT NULL,
	"gross_profit" double precision DEFAULT 0 NOT NULL,
	"unit_sell_price" double precision DEFAULT 0 NOT NULL,
	"total_sell_price" double precision DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quotations" (
	"id" serial PRIMARY KEY NOT NULL,
	"quote_number" text NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"parent_quotation_id" integer,
	"quote_type" text DEFAULT 'FULL_SYSTEM' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"is_locked" boolean DEFAULT false NOT NULL,
	"customer_id" integer,
	"client_name" text NOT NULL,
	"rig_vessel_name" text NOT NULL,
	"project_reference" text NOT NULL,
	"location" text DEFAULT 'Offshore – Arabian Gulf' NOT NULL,
	"quote_date" text NOT NULL,
	"prepared_by" text NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"exchange_rate" double precision DEFAULT 1 NOT NULL,
	"validity_days" integer DEFAULT 30 NOT NULL,
	"show_unit_price_on_pdf" boolean DEFAULT true NOT NULL,
	"inputs_json" jsonb NOT NULL,
	"technical_result_json" jsonb NOT NULL,
	"pricing_summary_json" jsonb NOT NULL,
	"approval_notes" text DEFAULT '',
	"created_by_user_id" integer NOT NULL,
	"approved_by_user_id" integer,
	"approved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "regulator_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"rule_type" text DEFAULT 'FIXED' NOT NULL,
	"no_of_reg" double precision DEFAULT 0 NOT NULL,
	"quantity" double precision DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text DEFAULT 'default' NOT NULL,
	"company_name" text DEFAULT 'SOLAS MARINE SERVICES GROUP' NOT NULL,
	"company_subtitle" text DEFAULT 'BREATHING AIR CASCADE SYSTEM – SAUDI ARAMCO SPECIFICATION' NOT NULL,
	"company_address" text DEFAULT 'P.O. Box 25445, Dubai, UAE / Dammam, Kingdom of Saudi Arabia' NOT NULL,
	"company_phone" text DEFAULT '+971 4 324 1700' NOT NULL,
	"company_email" text DEFAULT 'sales@solasmarine.example' NOT NULL,
	"quote_number_prefix" text DEFAULT 'SMSG-BA' NOT NULL,
	"air_consumption_lpm" double precision DEFAULT 100 NOT NULL,
	"duration_min" double precision DEFAULT 60 NOT NULL,
	"min_pob_basis" integer DEFAULT 100 NOT NULL,
	"cyl_capacity_300bar_l" double precision DEFAULT 15000 NOT NULL,
	"cyl_capacity_250bar_l" double precision DEFAULT 12500 NOT NULL,
	"round_up_cylinders" boolean DEFAULT true NOT NULL,
	"std_scba_30_with_comms" integer DEFAULT 18 NOT NULL,
	"std_scba_30_without_comms" integer DEFAULT 18 NOT NULL,
	"std_escape_15_with_comms" integer DEFAULT 5 NOT NULL,
	"std_escape_15_without_comms" integer DEFAULT 31 NOT NULL,
	"outlets_per_muster_manifold" integer DEFAULT 10 NOT NULL,
	"lifeboat_outlet_factor" double precision DEFAULT 1 NOT NULL,
	"schedule_g_pct" double precision DEFAULT 0.25 NOT NULL,
	"full_system_line_markup_pct" double precision DEFAULT 0.3 NOT NULL,
	"full_system_freight_pct" double precision DEFAULT 0 NOT NULL,
	"full_system_customs_pct" double precision DEFAULT 0 NOT NULL,
	"full_system_saso_pct" double precision DEFAULT 0 NOT NULL,
	"full_system_overall_markup_pct" double precision DEFAULT 0 NOT NULL,
	"standalone_freight_pct" double precision DEFAULT 0.01 NOT NULL,
	"standalone_customs_pct" double precision DEFAULT 0.07 NOT NULL,
	"standalone_saso_pct" double precision DEFAULT 0.01 NOT NULL,
	"standalone_overall_markup_pct" double precision DEFAULT 0.15 NOT NULL,
	"show_unit_price_default" boolean DEFAULT true NOT NULL,
	"currency_rates_json" jsonb DEFAULT '{"USD":1,"SAR":3.75,"AED":3.6725,"INR":83.5}'::jsonb NOT NULL,
	"terms_templates_json" jsonb DEFAULT '{"validity":"This quotation is valid for 30 days from the date of issue.","delivery":"10–12 weeks ex-works / CIF Dammam upon receipt of confirmed Purchase Order and advance payment.","payment":"40% advance with Purchase Order, 50% prior to dispatch, 10% upon commissioning.","exclusions":"Civil works, offshore hot-work permits, scaffoldings, craneage, and local customs duties unless explicitly stated.","warranty":"12 months from commissioning or 18 months from delivery, whichever occurs first."}'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "system_settings_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"last_activity_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"revoked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"email" text NOT NULL,
	"full_name" text NOT NULL,
	"role" text DEFAULT 'SALES_ENGINEER' NOT NULL,
	"password_hash" text,
	"totp_secret" text,
	"totp_enabled" boolean DEFAULT false NOT NULL,
	"failed_login_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_uid_unique" UNIQUE("uid"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdf_documents" ADD CONSTRAINT "pdf_documents_quotation_id_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."quotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdf_documents" ADD CONSTRAINT "pdf_documents_generated_by_user_id_users_id_fk" FOREIGN KEY ("generated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_item_id_price_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."price_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_items" ADD CONSTRAINT "price_items_category_id_price_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."price_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_boq_lines" ADD CONSTRAINT "quotation_boq_lines_quotation_id_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."quotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;