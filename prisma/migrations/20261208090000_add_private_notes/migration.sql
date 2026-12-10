-- Private notes: additive only, every existing entry stays public.
ALTER TABLE "NotebookEntry" ADD COLUMN "lockHash" TEXT,
ADD COLUMN "lockFails" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lockedUntil" TIMESTAMP(3);
