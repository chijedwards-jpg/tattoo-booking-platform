-- AlterTable
ALTER TABLE "Artist" ADD COLUMN "phone" TEXT;

-- AlterTable
ALTER TABLE "Client" ADD COLUMN "smsConsent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "smsConsentAt" TIMESTAMP(3);
