-- A person signed up for an event. The organizer count reads this table.

CREATE TABLE "Registration" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Registration_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Registration_eventId_userId_key" ON "Registration"("eventId", "userId");

CREATE INDEX "Registration_userId_idx" ON "Registration"("userId");

ALTER TABLE "Registration" ADD CONSTRAINT "Registration_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Registration" ADD CONSTRAINT "Registration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- People already on a team were the only registration record we had.
INSERT INTO "Registration" ("id", "eventId", "userId", "createdAt")
SELECT 'reg_' || tm."id", t."eventId", tm."userId", CURRENT_TIMESTAMP
FROM "TeamMember" tm
JOIN "Team" t ON t."id" = tm."teamId"
ON CONFLICT ("eventId", "userId") DO NOTHING;
