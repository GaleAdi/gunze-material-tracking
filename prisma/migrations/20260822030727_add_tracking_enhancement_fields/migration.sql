-- AlterTable
ALTER TABLE "TrackingHistory" ADD COLUMN     "is_undone" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_warning" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "undone_at" TIMESTAMP(3),
ADD COLUMN     "undone_by" TEXT,
ADD COLUMN     "warning_message" TEXT;
