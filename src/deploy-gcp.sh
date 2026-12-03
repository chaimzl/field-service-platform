#!/usr/bin/env bash
# Deploys the whole system to Google Cloud: the two images are built in Cloud Build, and the
# Backend (with both client apps inside it) and the Agent run as two Cloud Run services, on a
# Cloud SQL for SQL Server instance that is reached over its private IP.
#
# Run it in Cloud Shell, from the src/ folder of a clone of the repository:
#   gcloud config set project <project id>
#   bash deploy-gcp.sh
#
# Before the first run, create by hand (the console):
#   - a Cloud SQL for SQL Server instance named field-service-sql (or set SQL_INSTANCE), with a
#     private IP (Private Service Access, network "default") and no public IP;
#   - in it, the databases FieldService_Backend and FieldService_Agent.
#
# The first run asks for two passwords: the instance's (user sqlserver) and the one the demo users
# will sign in with. They go to Secret Manager and are not asked again. The keys of the Agent and of
# the sources are generated. A later run builds new images and deploys them; what exists is kept.
#
# עברית: פורס את כל המערכת ל-Google Cloud: שני ה-images נבנים ב-Cloud Build, וה-Backend (ובתוכו
# שתי אפליקציות הלקוח) וה-Agent רצים כשני שירותי Cloud Run, מול Cloud SQL for SQL Server שמגיעים
# אליו בכתובת הפרטית שלו.
# מריצים ב-Cloud Shell, מתיקיית src/ של עותק (clone) של ה-repository.
# לפני ההרצה הראשונה יוצרים ידנית (בקונסולה): מכונת Cloud SQL for SQL Server בשם field-service-sql
# (או מגדירים SQL_INSTANCE), עם כתובת פרטית (Private Service Access, רשת default) ובלי כתובת
# ציבורית; ובתוכה את המסדים FieldService_Backend ו-FieldService_Agent.
# ההרצה הראשונה שואלת שתי סיסמאות: של המכונה (משתמש sqlserver), ואת זו שמשתמשי ההדגמה ייכנסו
# איתה. הן נשמרות ב-Secret Manager ולא נשאלות שוב. המפתחות של ה-Agent ושל המקורות נוצרים
# אוטומטית. הרצה נוספת בונה images חדשים ופורסת אותם; מה שכבר קיים נשמר.

set -euo pipefail

SQL_INSTANCE="${SQL_INSTANCE:-field-service-sql}"
PROJECT="${PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
if [ -z "$PROJECT" ]; then
  echo "No project. Run: gcloud config set project <project id>" >&2
  exit 1
fi

# ── services of Google Cloud · שירותי Google Cloud ────────────────────────────────────
echo "Turning on the services that are needed..."
gcloud services enable --project "$PROJECT" \
  run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com \
  secretmanager.googleapis.com sqladmin.googleapis.com compute.googleapis.com storage.googleapis.com

# Everything runs in the region of the database, next to it.
# עברית: הכול רץ באזור (region) של המסד, לידו.
REGION="${REGION:-$(gcloud sql instances describe "$SQL_INSTANCE" --project "$PROJECT" --format='value(region)')}"
SQL_IP="$(gcloud sql instances describe "$SQL_INSTANCE" --project "$PROJECT" --format=json | python3 -c '
import json, sys
print(next((a["ipAddress"] for a in json.load(sys.stdin).get("ipAddresses", []) if a["type"] == "PRIVATE"), ""))')"
if [ -z "$SQL_IP" ]; then
  echo "The instance $SQL_INSTANCE has no private IP. Turn on Private IP (Private Service Access) first." >&2
  exit 1
fi

PROJECT_NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
# The services run as the default service account of the project; it also runs the build.
# עברית: השירותים רצים בשם חשבון השירות (service account) של ברירת המחדל של הפרויקט; הוא גם מריץ את ה-build.
RUNTIME_ACCOUNT="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
REPOSITORY=field-service
IMAGES="${REGION}-docker.pkg.dev/${PROJECT}/${REPOSITORY}"
BUCKET="${PROJECT}-field-service-keys"
TAG="$(date -u +%Y%m%d-%H%M%S)"

echo "Project $PROJECT, region $REGION, database $SQL_INSTANCE at $SQL_IP"

# ── secrets · סודות ───────────────────────────────────────────────────────────────────

secret_exists() {
  gcloud secrets describe "$1" --project "$PROJECT" >/dev/null 2>&1
}

# Creates a secret from the value on standard input, readable by the services.
# עברית: יוצר סוד מהערך שבקלט הסטנדרטי, שהשירותים יכולים לקרוא.
create_secret() {
  gcloud secrets create "$1" --project "$PROJECT" --replication-policy=automatic --data-file=- >/dev/null
  gcloud secrets add-iam-policy-binding "$1" --project "$PROJECT" \
    --member="serviceAccount:$RUNTIME_ACCOUNT" --role=roles/secretmanager.secretAccessor >/dev/null
  echo "  secret $1 created"
}

generated_secret() {
  secret_exists "$1" || openssl rand -hex 24 | tr -d '\n' | create_secret "$1"
}

# A value inside a connection string is quoted, so a password may hold ; or = .
# עברית: ערך בתוך connection string מוקף במירכאות, כדי שסיסמה תוכל להכיל ; או = .
connection_string() {
  local password="${2//\"/\"\"}"
  printf 'Server=%s,1433;Database=%s;User Id=sqlserver;Password="%s";Encrypt=True;TrustServerCertificate=True' \
    "$SQL_IP" "$1" "$password"
}

echo "Secrets..."
if ! secret_exists backend-connection || ! secret_exists agent-connection; then
  read -rsp "Password of the user sqlserver on $SQL_INSTANCE: " SQL_PASSWORD
  echo
  secret_exists backend-connection || connection_string FieldService_Backend "$SQL_PASSWORD" | create_secret backend-connection
  secret_exists agent-connection || connection_string FieldService_Agent "$SQL_PASSWORD" | create_secret agent-connection
  unset SQL_PASSWORD
fi
if ! secret_exists seed-password; then
  read -rsp "Password for the demo users (the reviewers will sign in with it): " SEED_PASSWORD
  echo
  printf '%s' "$SEED_PASSWORD" | create_secret seed-password
  unset SEED_PASSWORD
fi
generated_secret agent-key

# The sources of the Agent: the same ids and names as in development, each with a key of its own.
# The last one is for the reviewers, who report through the simulator page; its key can be
# replaced or removed without touching the others.
# עברית: המקורות של ה-Agent: אותם מזהים ושמות כמו בפיתוח, לכל אחד מפתח משלו.
# האחרון מיועד לבודקים, שמדווחים דרך עמוד הסימולטור; אפשר להחליף או להסיר את המפתח שלו בלי
# לגעת באחרים.
SOURCES=(
  "pressure-sensors-acme|חיישני לחץ ACME"
  "call-center-106|מוקד 106"
  "scada-pumps|SCADA תחנות שאיבה"
  "meter-reading|קריאת מונים מרחוק"
  "field-reports|דיווח ידני"
  "simulator|סימולטור"
)
for source in "${SOURCES[@]}"; do
  generated_secret "source-key-${source%%|*}"
done

# ── where the images and the keys are kept · היכן נשמרים ה-images והמפתחות ─────────────
echo "Artifact Registry and the keys bucket..."
gcloud artifacts repositories describe "$REPOSITORY" --project "$PROJECT" --location "$REGION" >/dev/null 2>&1 ||
  gcloud artifacts repositories create "$REPOSITORY" --project "$PROJECT" --location "$REGION" --repository-format=docker

# The keys of the session cookie and the push keys must outlive a restart, and Cloud Run keeps no
# files: they are kept in a bucket, mounted on /data.
# עברית: המפתחות של ה-cookie של הסשן ומפתחות ה-Push חייבים לשרוד הפעלה מחדש, ו-Cloud Run לא שומר
# קבצים: הם נשמרים ב-bucket שמחובר ל-‎/data.
gcloud storage buckets describe "gs://$BUCKET" --project "$PROJECT" >/dev/null 2>&1 ||
  gcloud storage buckets create "gs://$BUCKET" --project "$PROJECT" --location "$REGION" --uniform-bucket-level-access
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" \
  --member="serviceAccount:$RUNTIME_ACCOUNT" --role=roles/storage.objectAdmin >/dev/null

# New projects run Cloud Build as this account; without this role a build may fail on permissions.
# עברית: בפרויקטים חדשים Cloud Build רץ בשם החשבון הזה; בלי התפקיד הזה build עלול להיכשל על הרשאות.
gcloud projects add-iam-policy-binding "$PROJECT" --condition=None \
  --member="serviceAccount:$RUNTIME_ACCOUNT" --role=roles/cloudbuild.builds.builder >/dev/null

# ── build · בנייה ─────────────────────────────────────────────────────────────────────
echo "Building the images in Cloud Build (about 15 minutes)..."
gcloud builds submit . --project "$PROJECT" --config cloudbuild.yaml \
  --substitutions "_IMAGES=$IMAGES,_TAG=$TAG"

# ── run · הרצה ────────────────────────────────────────────────────────────────────────
# Both services: exactly one instance (who is connected is kept in memory, and one Agent forwards
# the outbox), the CPU always on (the push worker and the outbox forwarder run in the background),
# requests up to an hour (the hub's WebSocket), and the private network to reach the database.
# The container user of the .NET images is 1654; the bucket is mounted as that user so it can write.
# עברית: לשני השירותים: מופע אחד בדיוק (מי מחובר נשמר בזיכרון, ו-Agent אחד מעביר את ה-outbox),
# ה-CPU פועל תמיד (ה-worker של ה-Push וה-forwarder של ה-outbox רצים ברקע), בקשות עד שעה
# (ה-WebSocket של ה-hub), והרשת הפרטית כדי להגיע למסד.
# המשתמש של הקונטיינר ב-images של ‎.NET הוא 1654; ה-bucket מחובר בשמו כדי שיוכל לכתוב.
COMMON=(
  --project "$PROJECT" --region "$REGION"
  --allow-unauthenticated
  --min-instances 1 --max-instances 1 --no-cpu-throttling
  --cpu 1 --memory 1Gi --timeout 3600
  --execution-environment gen2
  --network default --subnet default --vpc-egress private-ranges-only
)

# The bucket is added on the first deploy only; a later deploy keeps it.
# עברית: ה-bucket מתווסף רק בפריסה הראשונה; פריסה מאוחרת יותר שומרת אותו.
KEYS_VOLUME=()
if ! gcloud run services describe field-service-backend --project "$PROJECT" --region "$REGION" --format=json 2>/dev/null |
  python3 -c 'import json, sys; sys.exit(0 if any(v["name"] == "keys" for v in json.load(sys.stdin)["spec"]["template"]["spec"].get("volumes", [])) else 1)' 2>/dev/null; then
  KEYS_VOLUME=(
    --add-volume "name=keys,type=cloud-storage,bucket=$BUCKET,mount-options=uid=1654;gid=1654"
    --add-volume-mount "volume=keys,mount-path=/data"
  )
fi

echo "Deploying the Backend..."
gcloud run deploy field-service-backend "${COMMON[@]}" "${KEYS_VOLUME[@]}" \
  --image "$IMAGES/backend:$TAG" \
  --session-affinity \
  --set-env-vars "ASPNETCORE_FORWARDEDHEADERS_ENABLED=true,Database__MigrateOnStartup=true,Seed__Enabled=true,DataProtection__Folder=/data/keys,Push__KeyFile=/data/vapid-keys.json" \
  --set-secrets "ConnectionStrings__Backend=backend-connection:latest,Seed__Password=seed-password:latest,Ingest__AgentKey=agent-key:latest"

BACKEND_URL="$(gcloud run services describe field-service-backend --project "$PROJECT" --region "$REGION" --format='value(status.url)')"

# The names are Hebrew and hold spaces, so the settings go in a file rather than on the command line.
# עברית: השמות בעברית ומכילים רווחים, ולכן ההגדרות עוברות בקובץ ולא בשורת הפקודה.
AGENT_ENV="$(mktemp)"
trap 'rm -f "$AGENT_ENV"' EXIT
{
  echo 'Database__MigrateOnStartup: "true"'
  echo 'Simulator__Enabled: "true"'
  echo "Backend__Url: \"$BACKEND_URL\""
  echo 'Agent__Name: "מוקד-צפון"'
} >"$AGENT_ENV"
AGENT_SECRETS="ConnectionStrings__Agent=agent-connection:latest,Backend__Key=agent-key:latest"
index=0
for source in "${SOURCES[@]}"; do
  echo "Agent__Sources__${index}__Id: \"${source%%|*}\"" >>"$AGENT_ENV"
  echo "Agent__Sources__${index}__Name: \"${source#*|}\"" >>"$AGENT_ENV"
  AGENT_SECRETS+=",Agent__Sources__${index}__ApiKey=source-key-${source%%|*}:latest"
  index=$((index + 1))
done

echo "Deploying the Agent..."
gcloud run deploy field-service-agent "${COMMON[@]}" \
  --image "$IMAGES/agent:$TAG" \
  --env-vars-file "$AGENT_ENV" \
  --set-secrets "$AGENT_SECRETS"

AGENT_URL="$(gcloud run services describe field-service-agent --project "$PROJECT" --region "$REGION" --format='value(status.url)')"

cat <<EOF

Done.
  Dispatcher console:  $BACKEND_URL/dispatcher/
  Technician app:      $BACKEND_URL/technician/
  Agent (reports):     $AGENT_URL/ingress/v1/events
  Source simulator:    $AGENT_URL/simulator/

The key for the simulator (give it to the reviewers with the address above):
  gcloud secrets versions access latest --secret=source-key-simulator
EOF
