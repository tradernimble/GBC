#!/bin/sh
set -e

echo "Waiting for the database…"
until npx prisma db execute --stdin <<'SQL' >/dev/null 2>&1
SELECT 1;
SQL
do
  sleep 2
done

# Committed migrations are applied as-is; without them the schema is pushed
# directly, which is what a fresh development stack needs.
if [ -d prisma/migrations ] && [ -n "$(ls -A prisma/migrations 2>/dev/null)" ]; then
  echo "Applying migrations…"
  npx prisma migrate deploy
else
  echo "No migrations found — syncing schema directly…"
  npx prisma db push --skip-generate
fi

# prisma/ is bind-mounted in development, so the client generated when the image
# was built goes stale the moment the schema is edited. Regenerate every start.
echo "Generating Prisma client…"
npx prisma generate

if [ "$SEED_ON_START" = "true" ]; then
  echo "Seeding reference data…"
  node prisma/seed.js
fi

echo "Starting API…"
exec "$@"
