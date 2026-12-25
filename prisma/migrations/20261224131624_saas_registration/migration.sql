/*
  Warnings:

  - The values [GOOGLE_DRIVE,EXTERNAL] on the enum `Media_provider` will be removed. If these variants are still used in the database, this will fail.
  - The values [ADMIN,CONTENT_MANAGER] on the enum `Membership_role` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `status` on the `user` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE `media` MODIFY `provider` ENUM('CLOUDINARY') NOT NULL;

-- AlterTable
ALTER TABLE `membership` MODIFY `role` ENUM('OWNER') NOT NULL;

-- AlterTable
ALTER TABLE `organization` ADD COLUMN `approvedAt` DATETIME(3) NULL,
    ADD COLUMN `approvedById` VARCHAR(191) NULL,
    ADD COLUMN `rejectedReason` VARCHAR(191) NULL,
    ADD COLUMN `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED') NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE `refreshtoken` MODIFY `organizationId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `user` DROP COLUMN `status`,
    ADD COLUMN `isSuperAdmin` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `ApprovalLog` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `adminId` VARCHAR(191) NOT NULL,
    `action` ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED') NOT NULL,
    `reason` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ApprovalLog_organizationId_idx`(`organizationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ApprovalLog` ADD CONSTRAINT `ApprovalLog_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
