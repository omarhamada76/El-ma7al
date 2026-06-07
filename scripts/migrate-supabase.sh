#!/bin/bash

# Exit on error
set -e

# Configuration
SOURCE_DB_URL="postgresql://postgres.dsnfcjtjbozgeplsklkn:GG7G10%23%23ggg@aws-0-eu-west-1.pooler.supabase.com:6543/postgres"
TARGET_DB_URL="postgresql://postgres.amndgixbjuncnahuqwcw:GG7G10%23%23ggg@aws-0-eu-west-1.pooler.supabase.com:5432/postgres"
TARGET_REF="amndgixbjuncnahuqwcw"

echo "=== STEP 1: Migrating Database Schema and Data ==="
echo "Dumping 'public' schema from old project and importing to new project..."
# We use --clean --if-exists to replace existing tables if they exist (making it idempotent)
# We use --no-owner --no-privileges to prevent role-mismatch errors
pg_dump --clean --if-exists --quote-all-identifiers --schema=public --no-owner --no-privileges -d "$SOURCE_DB_URL" | psql -d "$TARGET_DB_URL"
echo "Database migration complete!"
echo ""

echo "=== STEP 2: Setting Environment Secrets on new Supabase project ==="
supabase secrets set \
  DB_URL="postgresql://postgres.amndgixbjuncnahuqwcw:GG7G10%23%23ggg@aws-0-eu-west-1.pooler.supabase.com:5432/postgres" \
  JWT_SECRET="6194f4ae2a5aa54c7f429d1cb487bcfc35961d807aefb4d68c7fb06b3480254f1037cf430db9b7aecbfa6ecced2494b8444d7cb32b897817be57cf393b0901ed" \
  SUPABASE_URL="https://amndgixbjuncnahuqwcw.supabase.co" \
  SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFtbmRnaXhianVuY25haHVxd2N3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA0MTczMTksImV4cCI6MjA5NTk5MzMxOX0.S7k2QT9XV_qryVtlNSIcriQAGxh4sgLYxY2evck_Hxk" \
  --project-ref "$TARGET_REF"
echo "Secrets configured successfully!"
echo ""

echo "=== STEP 3: Deploying Edge Function to new Supabase project ==="
supabase functions deploy api --no-verify-jwt --project-ref "$TARGET_REF"
echo "Edge function deployed successfully!"
echo ""

echo "Migration finished successfully!"
echo "Now you can start the local development server and verify everything is working."
