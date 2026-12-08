-- CreateEnum
CREATE TYPE "PersonalLogKind" AS ENUM ('ACTIVITY', 'MISSED');

-- CreateTable
CREATE TABLE "PersonalActivityLog" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "kind" "PersonalLogKind" NOT NULL DEFAULT 'ACTIVITY',
    "description" TEXT,
    "durationMinutes" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonalActivityLog_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "PersonalActivityLog" ADD CONSTRAINT "PersonalActivityLog_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
