-- CreateEnum
CREATE TYPE "file_purpose" AS ENUM ('payment_proof', 'expense_receipt', 'avatar', 'logo');

-- CreateTable
CREATE TABLE "files" (
    "id" BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "uploaded_by" BIGINT NOT NULL,
    "purpose" "file_purpose" NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL CHECK ("size_bytes" > 0 AND "size_bytes" <= 5242880),
    "storage_key" TEXT NOT NULL UNIQUE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- CreateIndex
CREATE INDEX "files_uploaded_by_idx" ON "files"("uploaded_by", "created_at" DESC);
