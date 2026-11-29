// Creates van-sales tables in the tenant DB. Safe to re-run.
async function ensureVanSalesTables(sequelize) {
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS \`vans\` (
      \`id\`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`name\`       VARCHAR(191)    NOT NULL,
      \`vehicle_no\` VARCHAR(100)    NOT NULL DEFAULT '',
      \`active\`     TINYINT(1)      NOT NULL DEFAULT 1,
      \`created_at\` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS \`van_trips\` (
      \`id\`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`driver_name\` VARCHAR(191)    NOT NULL DEFAULT '',
      \`vehicle_no\`  VARCHAR(100)    NOT NULL DEFAULT '',
      \`start_date\`  DATE            NOT NULL,
      \`end_date\`    DATE            NULL,
      \`status\`      ENUM('active','closed') NOT NULL DEFAULT 'active',
      \`notes\`       TEXT            NULL,
      \`created_at\`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS \`van_loads\` (
      \`id\`       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`trip_id\`  BIGINT UNSIGNED NOT NULL,
      \`date\`     DATE            NOT NULL,
      \`type\`     ENUM('initial','refill') NOT NULL DEFAULT 'initial',
      \`notes\`    TEXT            NULL,
      \`created_at\` DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY \`idx_van_loads_trip\` (\`trip_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS \`van_load_items\` (
      \`id\`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`load_id\`      BIGINT UNSIGNED NOT NULL,
      \`variant_name\` VARCHAR(191)    NOT NULL,
      \`quantity\`     INT UNSIGNED    NOT NULL DEFAULT 0,
      \`unit_price\`   DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
      \`unit_cost\`    DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
      KEY \`idx_van_load_items_load\` (\`load_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS \`van_daily_records\` (
      \`id\`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`trip_id\`       BIGINT UNSIGNED NOT NULL,
      \`date\`          DATE            NOT NULL,
      \`advance_given\` DECIMAL(10,2)   NOT NULL DEFAULT 5000.00,
      \`cash_handover\` DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
      \`notes\`         TEXT            NULL,
      \`created_at\`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY \`uq_van_daily_trip_date\` (\`trip_id\`, \`date\`),
      KEY \`idx_van_daily_trip\` (\`trip_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS \`van_unload_items\` (
      \`id\`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`trip_id\`      BIGINT UNSIGNED NOT NULL,
      \`date\`         DATE            NOT NULL,
      \`variant_name\` VARCHAR(191)    NOT NULL,
      \`qty_returned\` INT UNSIGNED    NOT NULL DEFAULT 0,
      \`qty_damaged\`  INT UNSIGNED    NOT NULL DEFAULT 0,
      KEY \`idx_van_unload_trip\` (\`trip_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
  // Add qty_damaged to existing tables that were created before this column (compatible with MySQL 5.7+)
  const [[{ cnt }]] = await sequelize.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME   = 'van_unload_items'
       AND COLUMN_NAME  = 'qty_damaged'`
  );
  if (!Number(cnt)) {
    await sequelize.query(
      `ALTER TABLE \`van_unload_items\` ADD COLUMN \`qty_damaged\` INT UNSIGNED NOT NULL DEFAULT 0`
    );
  }

  // Van-to-van transfer tables
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS \`van_transfers\` (
      \`id\`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`from_trip_id\` BIGINT UNSIGNED NOT NULL,
      \`to_trip_id\`   BIGINT UNSIGNED NOT NULL,
      \`dest_load_id\` BIGINT UNSIGNED NULL,
      \`date\`         DATE            NOT NULL,
      \`notes\`        TEXT            NULL,
      \`created_at\`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY \`idx_van_transfers_from\` (\`from_trip_id\`),
      KEY \`idx_van_transfers_to\` (\`to_trip_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS \`van_transfer_items\` (
      \`id\`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`transfer_id\`  BIGINT UNSIGNED NOT NULL,
      \`variant_name\` VARCHAR(191)    NOT NULL,
      \`quantity\`     INT UNSIGNED    NOT NULL DEFAULT 0,
      \`unit_price\`   DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
      KEY \`idx_van_transfer_items_transfer\` (\`transfer_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // Extend van_loads.type ENUM to include 'transfer' and 'carry_forward' (idempotent)
  const [[enumRow]] = await sequelize.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME   = 'van_loads'
       AND COLUMN_NAME  = 'type'`
  );
  if (enumRow && !enumRow.COLUMN_TYPE.includes('carry_forward')) {
    await sequelize.query(
      `ALTER TABLE \`van_loads\` MODIFY COLUMN \`type\` ENUM('initial','refill','transfer','carry_forward') NOT NULL DEFAULT 'initial'`
    );
  }

  // Add qty_carry_forward to van_unload_items (idempotent)
  const [[{ cfcnt }]] = await sequelize.query(
    `SELECT COUNT(*) AS cfcnt FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME   = 'van_unload_items'
       AND COLUMN_NAME  = 'qty_carry_forward'`
  );
  if (!Number(cfcnt)) {
    await sequelize.query(
      `ALTER TABLE \`van_unload_items\` ADD COLUMN \`qty_carry_forward\` INT UNSIGNED NOT NULL DEFAULT 0`
    );
  }

  // Van freezer carry-forward table
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS \`van_carry_forward\` (
      \`id\`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`from_trip_id\` BIGINT UNSIGNED NOT NULL,
      \`vehicle_no\`   VARCHAR(100)    NOT NULL DEFAULT '',
      \`variant_name\` VARCHAR(191)    NOT NULL,
      \`quantity\`     INT UNSIGNED    NOT NULL DEFAULT 0,
      \`unit_price\`   DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
      \`consumed\`     TINYINT(1)      NOT NULL DEFAULT 0,
      \`created_at\`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY \`idx_vcf_vehicle\` (\`vehicle_no\`),
      KEY \`idx_vcf_trip\` (\`from_trip_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
}

module.exports = { ensureVanSalesTables };
