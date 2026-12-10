CREATE TABLE IF NOT EXISTS "participant_profiles" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "cpf" TEXT,
  "registration" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "category" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "participant_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "participant_profiles_cpf_key" ON "participant_profiles"("cpf");
CREATE UNIQUE INDEX IF NOT EXISTS "participant_profiles_registration_key" ON "participant_profiles"("registration");
CREATE INDEX IF NOT EXISTS "participant_profiles_cpf_idx" ON "participant_profiles"("cpf");
CREATE INDEX IF NOT EXISTS "participant_profiles_registration_idx" ON "participant_profiles"("registration");
CREATE INDEX IF NOT EXISTS "participant_profiles_name_idx" ON "participant_profiles"("name");

INSERT INTO "participant_profiles" (
  "id",
  "name",
  "cpf",
  "registration",
  "email",
  "phone",
  "category",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  btrim("name"),
  NULLIF(regexp_replace(COALESCE("cpf", ''), '\D', '', 'g'), ''),
  NULLIF(btrim(COALESCE("registration", '')), ''),
  NULLIF(lower(btrim(COALESCE("email", ''))), ''),
  NULLIF(btrim(COALESCE("phone", '')), ''),
  NULLIF(btrim(COALESCE("category", '')), ''),
  COALESCE("createdAt", CURRENT_TIMESTAMP),
  CURRENT_TIMESTAMP
FROM "participants"
WHERE "anonymizedAt" IS NULL
  AND ("category" IS NULL OR "category" <> 'Sorteio por Intervalo')
  AND (
    NULLIF(regexp_replace(COALESCE("cpf", ''), '\D', '', 'g'), '') IS NOT NULL
    OR NULLIF(btrim(COALESCE("registration", '')), '') IS NOT NULL
  )
ORDER BY "registeredAt" DESC
ON CONFLICT DO NOTHING;
