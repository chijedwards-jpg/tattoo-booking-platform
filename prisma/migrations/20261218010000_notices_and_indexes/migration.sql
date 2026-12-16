-- CreateTable
CREATE TABLE "ArtistNotice" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dismissedAt" TIMESTAMP(3),

    CONSTRAINT "ArtistNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ArtistNotice_artistId_dismissedAt_idx" ON "ArtistNotice"("artistId", "dismissedAt");

-- CreateIndex
CREATE INDEX "Submission_artistId_createdAt_idx" ON "Submission"("artistId", "createdAt");

-- CreateIndex
CREATE INDEX "Appointment_artistId_status_startTime_idx" ON "Appointment"("artistId", "status", "startTime");

-- AddForeignKey
ALTER TABLE "ArtistNotice" ADD CONSTRAINT "ArtistNotice_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

