-- CreateTable
CREATE TABLE `organization_integrations` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `provider` ENUM('CLOUDINARY', 'META', 'LINKEDIN') NOT NULL,
    `credentialsEncrypted` TEXT NOT NULL,
    `metadata` JSON NULL,
    `status` ENUM('PENDING', 'ACTIVE', 'INVALID') NOT NULL DEFAULT 'PENDING',
    `lastVerifiedAt` DATETIME(3) NULL,
    `lastError` TEXT NULL,
    `updatedById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `organization_integrations_organizationId_provider_key`(`organizationId`, `provider`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `organization_integrations` ADD CONSTRAINT `organization_integrations_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
