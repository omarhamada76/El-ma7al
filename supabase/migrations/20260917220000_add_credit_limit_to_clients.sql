-- Add credit_limit column to clients table
ALTER TABLE "public"."clients" ADD COLUMN IF NOT EXISTS "credit_limit" numeric(12,4) DEFAULT 0;
