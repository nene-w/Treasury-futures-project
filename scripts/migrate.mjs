import mysql2 from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

const conn = await mysql2.createConnection(process.env.DATABASE_URL);

const tables = [
  `CREATE TABLE IF NOT EXISTS \`tq_configs\` (
    \`id\` int AUTO_INCREMENT NOT NULL,
    \`userId\` int NOT NULL,
    \`tqUsername\` varchar(128),
    \`tqPassword\` varchar(256),
    \`subscribedContracts\` json,
    \`klinePeriod\` int DEFAULT 60,
    \`isEnabled\` boolean DEFAULT false,
    \`createdAt\` timestamp NOT NULL DEFAULT (now()),
    \`updatedAt\` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT \`tq_configs_id\` PRIMARY KEY(\`id\`)
  )`,
  `CREATE TABLE IF NOT EXISTS \`indicators\` (
    \`id\` int AUTO_INCREMENT NOT NULL,
    \`userId\` int NOT NULL,
    \`name\` varchar(128) NOT NULL,
    \`description\` text,
    \`tdxCode\` text NOT NULL,
    \`pythonCode\` text,
    \`convertStatus\` enum('pending','success','error') DEFAULT 'pending',
    \`convertError\` text,
    \`appliedContracts\` json,
    \`isActive\` boolean DEFAULT true,
    \`createdAt\` timestamp NOT NULL DEFAULT (now()),
    \`updatedAt\` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT \`indicators_id\` PRIMARY KEY(\`id\`)
  )`,
  `CREATE TABLE IF NOT EXISTS \`signal_records\` (
    \`id\` int AUTO_INCREMENT NOT NULL,
    \`userId\` int NOT NULL,
    \`indicatorId\` int,
    \`indicatorName\` varchar(128),
    \`contract\` varchar(64) NOT NULL,
    \`signalType\` enum('buy','sell','alert') NOT NULL,
    \`price\` float,
    \`signalValue\` float,
    \`description\` text,
    \`emailSent\` boolean DEFAULT false,
    \`emailSentAt\` timestamp,
    \`triggeredAt\` timestamp NOT NULL DEFAULT (now()),
    \`createdAt\` timestamp NOT NULL DEFAULT (now()),
    CONSTRAINT \`signal_records_id\` PRIMARY KEY(\`id\`)
  )`,
  `CREATE TABLE IF NOT EXISTS \`email_configs\` (
    \`id\` int AUTO_INCREMENT NOT NULL,
    \`userId\` int NOT NULL,
    \`smtpHost\` varchar(256),
    \`smtpPort\` int DEFAULT 465,
    \`smtpSecure\` boolean DEFAULT true,
    \`smtpUser\` varchar(320),
    \`smtpPassword\` varchar(256),
    \`fromEmail\` varchar(320),
    \`toEmails\` json,
    \`isEnabled\` boolean DEFAULT false,
    \`cooldownMinutes\` int DEFAULT 30,
    \`createdAt\` timestamp NOT NULL DEFAULT (now()),
    \`updatedAt\` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT \`email_configs_id\` PRIMARY KEY(\`id\`)
  )`,
  `CREATE TABLE IF NOT EXISTS \`kline_cache\` (
    \`id\` bigint AUTO_INCREMENT NOT NULL,
    \`contract\` varchar(64) NOT NULL,
    \`period\` int NOT NULL,
    \`datetime\` bigint NOT NULL,
    \`open\` float,
    \`high\` float,
    \`low\` float,
    \`close\` float,
    \`volume\` float,
    \`openInterest\` float,
    \`createdAt\` timestamp NOT NULL DEFAULT (now()),
    CONSTRAINT \`kline_cache_id\` PRIMARY KEY(\`id\`)
  )`,
];

for (const sql of tables) {
  const tableName = sql.match(/CREATE TABLE IF NOT EXISTS `(\w+)`/)?.[1];
  try {
    await conn.execute(sql);
    console.log(`✓ Table ${tableName} created/verified`);
  } catch (e) {
    console.error(`✗ Table ${tableName} failed:`, e.message);
  }
}

await conn.end();
console.log('Migration complete.');
