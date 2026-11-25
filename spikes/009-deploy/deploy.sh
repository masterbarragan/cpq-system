#!/bin/sh
# Spike 009 deploy helper (Git Bash). Reads .env; never echoes values. Usage: sh deploy.sh <step> [region]
set -e
set -a; . ./.env; set +a
PROJECT="$GCP_PROJECT_ID"; REGION="${2:-us-east5}"
REPO=cpq-spike; IMG="$REGION-docker.pkg.dev/$PROJECT/$REPO/spike:v2"
SA_RT="cpq-spike-runtime@$PROJECT.iam.gserviceaccount.com"; SA_MG="cpq-spike-migrator@$PROJECT.iam.gserviceaccount.com"
case "$1" in
 setup)
  gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com iamcredentials.googleapis.com --project "$PROJECT"
  gcloud artifacts repositories create $REPO --repository-format=docker --location="$REGION" --project "$PROJECT"
  gcloud iam service-accounts create cpq-spike-runtime --display-name="spike 009 runtime" --project "$PROJECT"
  gcloud iam service-accounts create cpq-spike-migrator --display-name="spike 009 migrator" --project "$PROJECT"
  printf %s "$DATABASE_URL" | gcloud secrets create cpq-spike-database-url --data-file=- --replication-policy=automatic --project "$PROJECT"
  printf %s "$MIGRATION_DATABASE_URL" | gcloud secrets create cpq-spike-migration-database-url --data-file=- --replication-policy=automatic --project "$PROJECT"
  gcloud secrets add-iam-policy-binding cpq-spike-database-url --member="serviceAccount:$SA_RT" --role=roles/secretmanager.secretAccessor --project "$PROJECT"
  gcloud secrets add-iam-policy-binding cpq-spike-migration-database-url --member="serviceAccount:$SA_MG" --role=roles/secretmanager.secretAccessor --project "$PROJECT"
  ;;
 build)
  S="$SCRATCH/stage"; rm -rf "$S"; mkdir -p "$S/backend"
  cp -r ../../backend/app ../../backend/alembic ../../backend/alembic.ini "$S/backend/"
  cp -r spike_app run_migration.py Dockerfile "$S/"
  find "$S" -name __pycache__ -type d -prune -exec rm -rf {} +
  gcloud builds submit "$S" --tag "$IMG" --region "$REGION" --project "$PROJECT"
  ;;
 service)
  NAME="${3:-cpq-spike-009}"
  gcloud run deploy "$NAME" --image "$IMG" --region "$REGION" --project "$PROJECT" --service-account "$SA_RT" \
    --set-secrets DATABASE_URL=cpq-spike-database-url:latest --max-instances 1 --allow-unauthenticated --cpu 1 --memory 512Mi
  ;;
 job)
  gcloud run jobs deploy cpq-spike-009-migrate --image "$IMG" --region "$REGION" --project "$PROJECT" --service-account "$SA_MG" \
    --set-secrets MIGRATION_DATABASE_URL=cpq-spike-migration-database-url:latest --command python --args run_migration.py,upgrade,head --max-retries 0
  ;;
esac
