-- CreateTable
CREATE TABLE `tickets` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `booking_id` INTEGER UNSIGNED NOT NULL,
    `ticket_code` VARCHAR(50) NOT NULL,
    `qr_token_hash` CHAR(64) NOT NULL,
    `status` ENUM('active', 'used', 'cancelled') NOT NULL DEFAULT 'active',
    `scanned_at` DATETIME(0) NULL,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `booking_id`(`booking_id`),
    UNIQUE INDEX `ticket_code`(`ticket_code`),
    UNIQUE INDEX `qr_token_hash`(`qr_token_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ticket_scans` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `ticket_id` INTEGER UNSIGNED NOT NULL,
    `admin_id` INTEGER UNSIGNED NULL,
    `scanned_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `result` ENUM('valid', 'invalid', 'already_used', 'cancelled') NOT NULL,

    INDEX `ticket_scans_ticket_id_idx`(`ticket_id`),
    INDEX `ticket_scans_admin_id_idx`(`admin_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `tickets` ADD CONSTRAINT `tickets_booking_id_fkey` FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ticket_scans` ADD CONSTRAINT `ticket_scans_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ticket_scans` ADD CONSTRAINT `ticket_scans_admin_id_fkey` FOREIGN KEY (`admin_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
