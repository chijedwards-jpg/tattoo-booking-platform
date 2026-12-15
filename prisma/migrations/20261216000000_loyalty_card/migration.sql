-- AlterEnum
ALTER TYPE "MessageKind" ADD VALUE 'HEALED_CHECK_IN';

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "healedCheckInAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "LoyaltyProgram" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "stampsForReward" INTEGER NOT NULL DEFAULT 5,
    "reward" TEXT NOT NULL DEFAULT 'A free flash piece',
    "friendStamps" BOOLEAN NOT NULL DEFAULT true,
    "healedCheckInWeeks" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltyProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoyaltyCard" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "inviteCode" TEXT NOT NULL,
    "invitedById" TEXT,
    "rewardsUsed" INTEGER NOT NULL DEFAULT 0,
    "lastRewardUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoyaltyCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyProgram_artistId_key" ON "LoyaltyProgram"("artistId");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyCard_token_key" ON "LoyaltyCard"("token");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyCard_inviteCode_key" ON "LoyaltyCard"("inviteCode");

-- CreateIndex
CREATE INDEX "LoyaltyCard_invitedById_idx" ON "LoyaltyCard"("invitedById");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyCard_artistId_clientId_key" ON "LoyaltyCard"("artistId", "clientId");

-- AddForeignKey
ALTER TABLE "LoyaltyProgram" ADD CONSTRAINT "LoyaltyProgram_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyCard" ADD CONSTRAINT "LoyaltyCard_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyCard" ADD CONSTRAINT "LoyaltyCard_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyCard" ADD CONSTRAINT "LoyaltyCard_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "LoyaltyCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

