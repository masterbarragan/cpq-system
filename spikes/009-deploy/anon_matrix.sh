#!/bin/sh
# Anon probe of the Supabase Data API. Output has no secrets (URL printed as <ref>.supabase.co).
set -a; . ./.env; set +a
for t in products categories alembic_version; do
  printf "GET  /rest/v1/%s -> " "$t"
  curl -s -m 20 -w "  [HTTP %{http_code}]\n" "$SUPABASE_URL/rest/v1/$t?select=*&limit=3" -H "apikey: $SUPABASE_ANON_KEY"
done
printf "POST /rest/v1/products -> "
curl -s -m 20 -w "  [HTTP %{http_code}]\n" -X POST "$SUPABASE_URL/rest/v1/products" -H "apikey: $SUPABASE_ANON_KEY" -H "Content-Type: application/json" -H "Prefer: return=representation" \
  -d '{"sku":"HACK-ANON","name":"hack","category_id":1,"created_at":"2026-01-01T00:00:00","updated_at":"2026-01-01T00:00:00"}'
printf "POST /rest/v1/categories -> "
curl -s -m 20 -w "  [HTTP %{http_code}]\n" -X POST "$SUPABASE_URL/rest/v1/categories" -H "apikey: $SUPABASE_ANON_KEY" -H "Content-Type: application/json" -H "Prefer: return=representation" \
  -d '{"name":"HACK-ANON","created_at":"2026-01-01T00:00:00"}'
