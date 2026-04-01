-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "mpesaB2CShortcode" TEXT,
ADD COLUMN     "mpesaConsumerKey" TEXT,
ADD COLUMN     "mpesaConsumerSecret" TEXT,
ADD COLUMN     "mpesaInitiatorName" TEXT,
ADD COLUMN     "mpesaInitiatorPassword" TEXT,
ADD COLUMN     "mpesaPasskey" TEXT,
ADD COLUMN     "paystackSecretKey" TEXT;
