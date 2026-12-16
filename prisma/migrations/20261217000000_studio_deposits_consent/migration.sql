-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "depositCheckoutSessionId" TEXT,
ADD COLUMN     "depositPaidAt" TIMESTAMP(3),
ADD COLUMN     "depositPaymentIntentId" TEXT;

-- AlterTable
ALTER TABLE "Artist" ADD COLUMN     "cardDepositsEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stripeConnectAccountId" TEXT,
ADD COLUMN     "stripeConnectChargesEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "studioId" TEXT;

-- AlterTable
ALTER TABLE "BookingRules" ADD COLUMN     "requireApprovalForAll" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Studio" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Studio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioInvite" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "email" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudioInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArtistClient" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'IMPORT',
    "name" TEXT,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArtistClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceTestRun" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "sampleCount" INTEGER NOT NULL,
    "avgOffBefore" DOUBLE PRECISION NOT NULL,
    "avgOffAfter" DOUBLE PRECISION NOT NULL,
    "inRangeBefore" INTEGER NOT NULL,
    "inRangeAfter" INTEGER NOT NULL,
    "results" JSONB NOT NULL,
    "applied" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceTestRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsentForm" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT NOT NULL DEFAULT 'Consent form',
    "body" TEXT NOT NULL DEFAULT '',
    "askDateOfBirth" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsentForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignedConsent" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "formTitle" TEXT NOT NULL,
    "signerName" TEXT NOT NULL,
    "encryptedPayload" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignedConsent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Studio_slug_key" ON "Studio"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Studio_ownerId_key" ON "Studio"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "StudioInvite_token_key" ON "StudioInvite"("token");

-- CreateIndex
CREATE INDEX "StudioInvite_studioId_idx" ON "StudioInvite"("studioId");

-- CreateIndex
CREATE UNIQUE INDEX "ArtistClient_artistId_clientId_key" ON "ArtistClient"("artistId", "clientId");

-- CreateIndex
CREATE INDEX "PriceTestRun_artistId_idx" ON "PriceTestRun"("artistId");

-- CreateIndex
CREATE UNIQUE INDEX "ConsentForm_artistId_key" ON "ConsentForm"("artistId");

-- CreateIndex
CREATE INDEX "SignedConsent_artistId_clientId_idx" ON "SignedConsent"("artistId", "clientId");

-- CreateIndex
CREATE INDEX "SignedConsent_appointmentId_idx" ON "SignedConsent"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_depositCheckoutSessionId_key" ON "Appointment"("depositCheckoutSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "Artist_stripeConnectAccountId_key" ON "Artist"("stripeConnectAccountId");

-- CreateIndex
CREATE INDEX "Artist_studioId_idx" ON "Artist"("studioId");

-- AddForeignKey
ALTER TABLE "Artist" ADD CONSTRAINT "Artist_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Studio" ADD CONSTRAINT "Studio_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioInvite" ADD CONSTRAINT "StudioInvite_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArtistClient" ADD CONSTRAINT "ArtistClient_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArtistClient" ADD CONSTRAINT "ArtistClient_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceTestRun" ADD CONSTRAINT "PriceTestRun_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentForm" ADD CONSTRAINT "ConsentForm_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignedConsent" ADD CONSTRAINT "SignedConsent_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignedConsent" ADD CONSTRAINT "SignedConsent_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignedConsent" ADD CONSTRAINT "SignedConsent_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

