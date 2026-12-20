import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import Database from 'better-sqlite3';
import mysql from 'mysql2/promise';

export type DbMode = 'mysql' | 'sqlite';
export type SqlParam = string | number | boolean | Buffer | Uint8Array | null;

export interface QueryResult {
  insertId?: number;
  affectedRows?: number;
}

export interface DbTx {
  mode: DbMode;
  query<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  execute(sql: string, params?: SqlParam[]): Promise<QueryResult>;
}

export interface DbClient extends DbTx {
  transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T>;
}

let activeDb: DbClient | null = null;
let initialized = false;

export const SEEDED_MEDIA = {
  heroBride: '/src/assets/images/hero_royal_bride_1797575270828.jpg',
  heroMandap: '/src/assets/images/hero_couple_mandap_1797575275356.jpg',
  heroHolud: '/src/assets/images/hero_gaye_holud_1797575275348.jpg',
  sreemangalTea: '/src/assets/images/story_sreemangal_tea_1797575275648.jpg',
  portraitCouple: '/src/assets/images/story_portrait_couple_1797575276804.jpg',
  outdoorForest: '/src/assets/images/story_outdoor_forest_1797575275641.jpg',
} as const;

interface MysqlConnectionConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl?: mysql.SslOptions;
  source: 'DATABASE_URL' | 'DB_HOST';
}

function resolveMysqlConfig(): MysqlConnectionConfig | null {
  const rawUrl = (process.env.DATABASE_URL || '').trim();
  if (rawUrl && /^(mysql2?|mariadb):\/\//i.test(rawUrl)) {
    const normalizedUrl = rawUrl.replace(/^(mysql2?|mariadb):\/\//i, 'http://');
    const parsed = new URL(normalizedUrl);
    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    if (!parsed.hostname || !database) {
      throw new Error('DATABASE_URL is missing a valid hostname or database name.');
    }

    const sslParam = (
      parsed.searchParams.get('ssl') ||
      parsed.searchParams.get('ssl-mode') ||
      parsed.searchParams.get('sslmode') ||
      ''
    )
      .trim()
      .toLowerCase();

    let ssl: mysql.SslOptions | undefined;
    if (sslParam && sslParam !== 'false' && sslParam !== '0' && sslParam !== 'disabled') {
      const rejectUnauthorizedParam = (parsed.searchParams.get('rejectUnauthorized') || '')
        .trim()
        .toLowerCase();
      ssl = {
        rejectUnauthorized: rejectUnauthorizedParam !== 'false' && rejectUnauthorizedParam !== '0',
      };
    }

    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 3306,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database,
      ssl,
      source: 'DATABASE_URL',
    };
  }

  if (process.env.DB_HOST && process.env.DB_NAME) {
    return {
      host: process.env.DB_HOST.trim(),
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || '',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME.trim(),
      source: 'DB_HOST',
    };
  }

  return null;
}

async function createMysqlClient(config: MysqlConnectionConfig): Promise<DbClient> {
  const pool = mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    ...(config.ssl ? { ssl: config.ssl } : {}),
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4',
    dateStrings: true,
  });

  const conn = await pool.getConnection();
  conn.release();

  const hasBinaryParam = (params: SqlParam[]) =>
    params.some((p) => Buffer.isBuffer(p) || p instanceof Uint8Array);

  return {
    mode: 'mysql',
    async query<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const [rows] =
        params.length === 0
          ? await pool.query(sql)
          : hasBinaryParam(params)
          ? await pool.query(sql, params)
          : await pool.execute(sql, params);
      return rows as T[];
    },
    async queryOne<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
      const [rows] =
        params.length === 0
          ? await pool.query(sql)
          : hasBinaryParam(params)
          ? await pool.query(sql, params)
          : await pool.execute(sql, params);
      const list = rows as T[];
      return list.length > 0 ? list[0] : null;
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<QueryResult> {
      const [result] =
        params.length === 0
          ? await pool.query(sql)
          : hasBinaryParam(params)
          ? await pool.query(sql, params)
          : await pool.execute(sql, params);
      const info = result as mysql.ResultSetHeader;
      return {
        insertId: info.insertId,
        affectedRows: info.affectedRows,
      };
    },
    async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
      const txConn = await pool.getConnection();
      try {
        await txConn.beginTransaction();
        const txClient: DbTx = {
          mode: 'mysql',
          async query<R>(sql: string, params: SqlParam[] = []): Promise<R[]> {
            const [rows] =
              params.length === 0
                ? await txConn.query(sql)
                : hasBinaryParam(params)
                ? await txConn.query(sql, params)
                : await txConn.execute(sql, params);
            return rows as R[];
          },
          async queryOne<R>(sql: string, params: SqlParam[] = []): Promise<R | null> {
            const [rows] =
              params.length === 0
                ? await txConn.query(sql)
                : hasBinaryParam(params)
                ? await txConn.query(sql, params)
                : await txConn.execute(sql, params);
            const list = rows as R[];
            return list.length > 0 ? list[0] : null;
          },
          async execute(sql: string, params: SqlParam[] = []): Promise<QueryResult> {
            const [result] =
              params.length === 0
                ? await txConn.query(sql)
                : hasBinaryParam(params)
                ? await txConn.query(sql, params)
                : await txConn.execute(sql, params);
            const info = result as mysql.ResultSetHeader;
            return {
              insertId: info.insertId,
              affectedRows: info.affectedRows,
            };
          },
        };
        const out = await fn(txClient);
        await txConn.commit();
        return out;
      } catch (err) {
        try {
          await txConn.rollback();
        } catch {
          // ignore rollback error on broken connection
        }
        throw err;
      } finally {
        txConn.release();
      }
    },
  };
}

function createSqliteClient(): DbClient {
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, 'pkphotography.db');
  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  return {
    mode: 'sqlite',
    async query<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const stmt = sqlite.prepare(sql);
      return stmt.all(...params) as T[];
    },
    async queryOne<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
      const stmt = sqlite.prepare(sql);
      const row = stmt.get(...params) as T | undefined;
      return row ?? null;
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<QueryResult> {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...params);
      return {
        insertId: Number(info.lastInsertRowid),
        affectedRows: info.changes,
      };
    },
    async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
      const txClient: DbTx = {
        mode: 'sqlite',
        async query<R>(sql: string, params: SqlParam[] = []): Promise<R[]> {
          const stmt = sqlite.prepare(sql);
          return stmt.all(...params) as R[];
        },
        async queryOne<R>(sql: string, params: SqlParam[] = []): Promise<R | null> {
          const stmt = sqlite.prepare(sql);
          const row = stmt.get(...params) as R | undefined;
          return row ?? null;
        },
        async execute(sql: string, params: SqlParam[] = []): Promise<QueryResult> {
          const stmt = sqlite.prepare(sql);
          const info = stmt.run(...params);
          return {
            insertId: Number(info.lastInsertRowid),
            affectedRows: info.changes,
          };
        },
      };
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const out = await fn(txClient);
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        try {
          sqlite.exec('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        throw err;
      }
    },
  };
}

async function ensureColumn(
  db: DbClient,
  table: string,
  column: string,
  sqliteDef: string,
  mysqlDef: string
): Promise<void> {
  if (db.mode === 'sqlite') {
    const cols = await db.query<{ name: string }>(`PRAGMA table_info(${table})`);
    if (!cols.some((c) => c.name === column)) {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${sqliteDef}`);
    }
  } else {
    const existing = await db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, column]
    );
    if (!existing || Number(existing.cnt) === 0) {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${mysqlDef}`);
    }
  }
}

async function runMigrations(db: DbClient): Promise<void> {
  const autoInc =
    db.mode === 'mysql' ? 'INT AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  const textType = 'TEXT';
  const floatType = db.mode === 'mysql' ? 'DOUBLE' : 'REAL';
  const timestampDefault =
    db.mode === 'mysql' ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))";

  // Phase 1 Core Tables
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id ${autoInc},
      name VARCHAR(120) NOT NULL,
      email VARCHAR(190) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(50) NOT NULL DEFAULT 'super_admin',
      created_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS packages (
      id ${autoInc},
      slug VARCHAR(120) NOT NULL UNIQUE,
      category VARCHAR(40) NOT NULL,
      sub_category VARCHAR(40) NOT NULL,
      title VARCHAR(200) NOT NULL,
      subtitle VARCHAR(200) NOT NULL,
      price_display VARCHAR(80) NOT NULL,
      price_numeric INT NOT NULL,
      team_summary VARCHAR(200) NOT NULL,
      duration VARCHAR(120) NOT NULL,
      highlights_json ${textType} NOT NULL,
      deliverables_json ${textType} NOT NULL,
      is_featured INT NOT NULL DEFAULT 0,
      sort_order INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS stories (
      id ${autoInc},
      slug VARCHAR(140) NOT NULL UNIQUE,
      title VARCHAR(200) NOT NULL,
      couple_names VARCHAR(160) NOT NULL,
      location VARCHAR(160) NOT NULL,
      event_type VARCHAR(80) NOT NULL,
      event_date VARCHAR(60) NOT NULL,
      cover_image VARCHAR(300) NOT NULL,
      excerpt ${textType} NOT NULL,
      story_body ${textType} NOT NULL,
      gallery_json ${textType} NOT NULL,
      is_featured INT NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS bookings (
      id ${autoInc},
      inquiry_mode VARCHAR(30) NOT NULL,
      shoot_types_json ${textType} NOT NULL,
      event_date VARCHAR(60) NOT NULL,
      package_interest VARCHAR(180) NOT NULL,
      budget_range VARCHAR(100) NOT NULL,
      client_name VARCHAR(160) NOT NULL,
      phone VARCHAR(40) NOT NULL,
      email VARCHAR(190) NOT NULL,
      venue VARCHAR(240) NOT NULL,
      notes ${textType} NOT NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'new',
      created_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS careers (
      id ${autoInc},
      roles_json ${textType} NOT NULL,
      applicant_name VARCHAR(160) NOT NULL,
      phone VARCHAR(40) NOT NULL,
      email VARCHAR(190) NOT NULL,
      city VARCHAR(120) NOT NULL,
      experience_years VARCHAR(60) NOT NULL,
      portfolio_url VARCHAR(300) NOT NULL,
      gear_summary VARCHAR(240) NOT NULL,
      cover_note ${textType} NOT NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'pending',
      created_at ${timestampDefault}
    )
  `);

  // Phase 2 Portfolio & Gallery CMS Tables
  await db.execute(`
    CREATE TABLE IF NOT EXISTS categories (
      id ${autoInc},
      name VARCHAR(140) NOT NULL,
      name_bn VARCHAR(180) NOT NULL DEFAULT '',
      slug VARCHAR(140) NOT NULL UNIQUE,
      parent_id INT NULL,
      type VARCHAR(20) NOT NULL DEFAULT 'photo',
      description ${textType} NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      is_active INT NOT NULL DEFAULT 1,
      created_at ${timestampDefault},
      FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS albums (
      id ${autoInc},
      title VARCHAR(200) NOT NULL,
      title_bn VARCHAR(220) NOT NULL DEFAULT '',
      slug VARCHAR(160) NOT NULL UNIQUE,
      category_id INT NULL,
      parent_album_id INT NULL,
      cover_image_id INT NULL,
      event_date VARCHAR(80) NOT NULL DEFAULT '',
      location VARCHAR(180) NOT NULL DEFAULT '',
      description ${textType} NOT NULL,
      is_featured INT NOT NULL DEFAULT 0,
      is_published INT NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      view_count INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault},
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
      FOREIGN KEY (parent_album_id) REFERENCES albums(id) ON DELETE CASCADE
    )
  `);

  await ensureColumn(db, 'albums', 'parent_album_id', 'INTEGER NULL', 'INT NULL');

  await db.execute(`
    CREATE TABLE IF NOT EXISTS media_items (
      id ${autoInc},
      album_id INT NULL,
      type VARCHAR(20) NOT NULL DEFAULT 'image',
      original_filename VARCHAR(255) NOT NULL DEFAULT '',
      thumb_url VARCHAR(400) NOT NULL,
      medium_url VARCHAR(400) NOT NULL,
      large_url VARCHAR(400) NOT NULL,
      video_embed_url VARCHAR(400) NULL,
      alt_text VARCHAR(260) NOT NULL DEFAULT '',
      title VARCHAR(200) NOT NULL DEFAULT '',
      description ${textType} NOT NULL,
      exif_json ${textType} NULL,
      is_watermarked INT NOT NULL DEFAULT 0,
      sort_order INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault},
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS hero_slides (
      id ${autoInc},
      media_item_id INT NULL,
      image_url VARCHAR(400) NOT NULL,
      subtitle VARCHAR(240) NOT NULL DEFAULT '',
      title VARCHAR(240) NOT NULL DEFAULT '',
      cta_text VARCHAR(160) NOT NULL DEFAULT '',
      cta_link VARCHAR(300) NOT NULL DEFAULT '',
      sort_order INT NOT NULL DEFAULT 0,
      is_active INT NOT NULL DEFAULT 1,
      created_at ${timestampDefault},
      FOREIGN KEY (media_item_id) REFERENCES media_items(id) ON DELETE SET NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS watermark_settings (
      id ${autoInc},
      enabled INT NOT NULL DEFAULT 0,
      mode VARCHAR(20) NOT NULL DEFAULT 'text',
      text VARCHAR(120) NOT NULL DEFAULT 'PK Photography',
      logo_url VARCHAR(400) NOT NULL DEFAULT '',
      position VARCHAR(30) NOT NULL DEFAULT 'bottom-right',
      opacity ${floatType} NOT NULL DEFAULT 0.45
    )
  `);

  // Phase 3 Client Proofing & Private Galleries Tables
  const dateTimeType = db.mode === 'mysql' ? 'DATETIME' : 'TEXT';

  await db.execute(`
    CREATE TABLE IF NOT EXISTS private_galleries (
      id ${autoInc},
      album_id INT NOT NULL,
      client_name VARCHAR(160) NOT NULL,
      client_email VARCHAR(190) NOT NULL DEFAULT '',
      client_phone VARCHAR(40) NOT NULL DEFAULT '',
      access_slug VARCHAR(160) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      download_permission VARCHAR(40) NOT NULL DEFAULT 'none',
      payment_cleared INT NOT NULL DEFAULT 0,
      selection_limit INT NULL,
      selection_status VARCHAR(30) NOT NULL DEFAULT 'open',
      expires_at ${dateTimeType} NULL,
      is_archived INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault},
      updated_at ${timestampDefault},
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS proofing_selections (
      id ${autoInc},
      gallery_id INT NOT NULL,
      media_item_id INT NOT NULL,
      is_favorite INT NOT NULL DEFAULT 0,
      is_selected INT NOT NULL DEFAULT 0,
      updated_at ${timestampDefault},
      UNIQUE (gallery_id, media_item_id),
      FOREIGN KEY (gallery_id) REFERENCES private_galleries(id) ON DELETE CASCADE,
      FOREIGN KEY (media_item_id) REFERENCES media_items(id) ON DELETE CASCADE
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS proofing_comments (
      id ${autoInc},
      gallery_id INT NOT NULL,
      media_item_id INT NOT NULL,
      author_type VARCHAR(20) NOT NULL DEFAULT 'client',
      author_name VARCHAR(140) NOT NULL,
      comment_text ${textType} NOT NULL,
      is_resolved INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault},
      FOREIGN KEY (gallery_id) REFERENCES private_galleries(id) ON DELETE CASCADE,
      FOREIGN KEY (media_item_id) REFERENCES media_items(id) ON DELETE CASCADE
    )
  `);

  // Phase 4: Packages extensions, Add-Ons, Blocked Dates, Extended Bookings, Invoices & Careers notes
  await ensureColumn(db, 'packages', 'title_bn', "TEXT NOT NULL DEFAULT ''", "VARCHAR(220) NOT NULL DEFAULT ''");
  await ensureColumn(db, 'packages', 'tier', "TEXT NOT NULL DEFAULT 'Custom'", "VARCHAR(40) NOT NULL DEFAULT 'Custom'");
  await ensureColumn(db, 'packages', 'currency', "TEXT NOT NULL DEFAULT 'BDT'", "VARCHAR(16) NOT NULL DEFAULT 'BDT'");
  await ensureColumn(db, 'packages', 'coverage_hours', "TEXT NOT NULL DEFAULT ''", "VARCHAR(140) NOT NULL DEFAULT ''");
  await ensureColumn(db, 'packages', 'is_active', 'INTEGER NOT NULL DEFAULT 1', 'INT NOT NULL DEFAULT 1');
  await ensureColumn(db, 'packages', 'cover_image_url', "TEXT NOT NULL DEFAULT ''", "VARCHAR(400) NOT NULL DEFAULT ''");

  await db.execute(`
    CREATE TABLE IF NOT EXISTS package_addons (
      id ${autoInc},
      name VARCHAR(180) NOT NULL,
      name_bn VARCHAR(200) NOT NULL DEFAULT '',
      description ${textType} NOT NULL,
      price_bdt INT NOT NULL DEFAULT 0,
      is_active INT NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS blocked_dates (
      id ${autoInc},
      event_date VARCHAR(20) NOT NULL UNIQUE,
      booking_id INT NULL,
      reason VARCHAR(40) NOT NULL DEFAULT 'manual_block',
      note ${textType} NOT NULL,
      created_at ${timestampDefault}
    )
  `);

  await ensureColumn(db, 'bookings', 'booking_code', 'TEXT NULL', 'VARCHAR(40) NULL');
  await ensureColumn(db, 'bookings', 'package_id', 'INTEGER NULL', 'INT NULL');
  await ensureColumn(db, 'bookings', 'addons_json', 'TEXT NULL', 'TEXT NULL');
  await ensureColumn(db, 'bookings', 'budget_bdt', 'INTEGER NULL', 'INT NULL');
  await ensureColumn(db, 'bookings', 'total_amount_bdt', 'INTEGER NOT NULL DEFAULT 0', 'INT NOT NULL DEFAULT 0');
  await ensureColumn(db, 'bookings', 'advance_amount_bdt', 'INTEGER NOT NULL DEFAULT 0', 'INT NOT NULL DEFAULT 0');
  await ensureColumn(db, 'bookings', 'payment_status', "TEXT NOT NULL DEFAULT 'unpaid'", "VARCHAR(20) NOT NULL DEFAULT 'unpaid'");
  await ensureColumn(db, 'bookings', 'admin_notes', "TEXT NOT NULL DEFAULT ''", "TEXT NULL");
  await ensureColumn(db, 'bookings', 'contract_terms_version', "TEXT NOT NULL DEFAULT 'v1.0'", "VARCHAR(30) NOT NULL DEFAULT 'v1.0'");
  await ensureColumn(db, 'bookings', 'invoice_number', 'TEXT NULL', 'VARCHAR(50) NULL');
  await ensureColumn(db, 'bookings', 'invoice_emailed_at', 'TEXT NULL', 'VARCHAR(40) NULL');
  await ensureColumn(db, 'bookings', 'updated_at', 'TEXT NULL', 'VARCHAR(40) NULL');

  await db.execute(`
    CREATE TABLE IF NOT EXISTS invoices (
      id ${autoInc},
      booking_id INT NOT NULL,
      invoice_number VARCHAR(50) NOT NULL UNIQUE,
      issued_at VARCHAR(40) NOT NULL,
      subtotal_bdt INT NOT NULL DEFAULT 0,
      discount_bdt INT NOT NULL DEFAULT 0,
      total_bdt INT NOT NULL DEFAULT 0,
      advance_bdt INT NOT NULL DEFAULT 0,
      due_bdt INT NOT NULL DEFAULT 0,
      contract_text ${textType} NOT NULL,
      email_status VARCHAR(30) NOT NULL DEFAULT 'logged_preview',
      created_at ${timestampDefault},
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    )
  `);

  await ensureColumn(db, 'careers', 'admin_notes', "TEXT NOT NULL DEFAULT ''", 'TEXT NULL');

  // Phase 5: E-Commerce Store, Coupons, Orders & Payment Gateway Settings
  const decimalType = db.mode === 'mysql' ? 'DECIMAL(10,2)' : 'REAL';

  await db.execute(`
    CREATE TABLE IF NOT EXISTS store_products (
      id ${autoInc},
      media_item_id INT NULL,
      title VARCHAR(200) NOT NULL,
      title_bn VARCHAR(220) NOT NULL DEFAULT '',
      slug VARCHAR(160) NOT NULL UNIQUE,
      description ${textType} NOT NULL,
      product_type VARCHAR(40) NOT NULL DEFAULT 'framed_print',
      price_bdt INT NOT NULL DEFAULT 0,
      price_usd ${decimalType} NULL,
      variants_json ${textType} NOT NULL,
      stock_qty INT NULL,
      image_url VARCHAR(400) NOT NULL DEFAULT '',
      is_active INT NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault},
      FOREIGN KEY (media_item_id) REFERENCES media_items(id) ON DELETE SET NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS coupons (
      id ${autoInc},
      code VARCHAR(60) NOT NULL UNIQUE,
      description VARCHAR(260) NOT NULL DEFAULT '',
      discount_type VARCHAR(20) NOT NULL DEFAULT 'percent',
      discount_value ${floatType} NOT NULL DEFAULT 0,
      min_order_bdt INT NOT NULL DEFAULT 0,
      max_uses INT NULL,
      used_count INT NOT NULL DEFAULT 0,
      starts_at ${dateTimeType} NULL,
      expires_at ${dateTimeType} NULL,
      is_active INT NOT NULL DEFAULT 1,
      created_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS orders (
      id ${autoInc},
      order_code VARCHAR(50) NOT NULL UNIQUE,
      customer_name VARCHAR(160) NOT NULL,
      customer_email VARCHAR(190) NOT NULL DEFAULT '',
      customer_phone VARCHAR(40) NOT NULL,
      shipping_address ${textType} NOT NULL,
      subtotal_bdt INT NOT NULL DEFAULT 0,
      discount_bdt INT NOT NULL DEFAULT 0,
      shipping_bdt INT NOT NULL DEFAULT 0,
      total_bdt INT NOT NULL DEFAULT 0,
      coupon_code VARCHAR(60) NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'BDT',
      payment_method VARCHAR(40) NOT NULL DEFAULT 'demo_sandbox',
      payment_status VARCHAR(30) NOT NULL DEFAULT 'pending',
      order_status VARCHAR(30) NOT NULL DEFAULT 'New',
      gateway_tx_id VARCHAR(160) NULL,
      created_at ${timestampDefault},
      updated_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS order_items (
      id ${autoInc},
      order_id INT NOT NULL,
      product_id INT NULL,
      title VARCHAR(200) NOT NULL,
      product_type VARCHAR(40) NOT NULL DEFAULT 'framed_print',
      variant_label VARCHAR(120) NOT NULL DEFAULT '',
      unit_price_bdt INT NOT NULL DEFAULT 0,
      quantity INT NOT NULL DEFAULT 1,
      line_total_bdt INT NOT NULL DEFAULT 0,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES store_products(id) ON DELETE SET NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS payment_gateway_settings (
      id ${autoInc},
      gateway_key VARCHAR(40) NOT NULL UNIQUE,
      display_name VARCHAR(100) NOT NULL,
      is_enabled INT NOT NULL DEFAULT 1,
      is_sandbox INT NOT NULL DEFAULT 1,
      updated_at ${timestampDefault}
    )
  `);

  // Phase 6: Extend users table for RBAC (is_active, last_login_at)
  await ensureColumn(db, 'users', 'is_active', 'INTEGER NOT NULL DEFAULT 1', 'INT NOT NULL DEFAULT 1');
  await ensureColumn(db, 'users', 'last_login_at', 'TEXT NULL', 'DATETIME NULL');

  // Phase 6: Blog / Journal, SEO Meta, Redirects, Site Settings & Notifications Log
  await db.execute(`
    CREATE TABLE IF NOT EXISTS blog_posts (
      id ${autoInc},
      title VARCHAR(220) NOT NULL,
      title_bn VARCHAR(240) NOT NULL DEFAULT '',
      slug VARCHAR(180) NOT NULL UNIQUE,
      excerpt ${textType} NOT NULL,
      content_html ${textType} NOT NULL,
      cover_image_url VARCHAR(400) NOT NULL DEFAULT '',
      author_name VARCHAR(120) NOT NULL DEFAULT 'PK Photography Editorial',
      tags_json ${textType} NOT NULL,
      meta_title VARCHAR(200) NOT NULL DEFAULT '',
      meta_description VARCHAR(320) NOT NULL DEFAULT '',
      og_image_url VARCHAR(400) NOT NULL DEFAULT '',
      is_published INT NOT NULL DEFAULT 1,
      published_at ${dateTimeType} NULL,
      view_count INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault},
      updated_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS seo_meta (
      id ${autoInc},
      page_path VARCHAR(160) NOT NULL UNIQUE,
      meta_title VARCHAR(200) NOT NULL DEFAULT '',
      meta_description VARCHAR(320) NOT NULL DEFAULT '',
      og_title VARCHAR(200) NOT NULL DEFAULT '',
      og_description VARCHAR(320) NOT NULL DEFAULT '',
      og_image_url VARCHAR(400) NOT NULL DEFAULT '',
      twitter_card_type VARCHAR(40) NOT NULL DEFAULT 'summary_large_image',
      updated_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS redirects (
      id ${autoInc},
      from_path VARCHAR(190) NOT NULL UNIQUE,
      to_path VARCHAR(400) NOT NULL,
      status_code INT NOT NULL DEFAULT 301,
      hit_count INT NOT NULL DEFAULT 0,
      is_active INT NOT NULL DEFAULT 1,
      created_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS site_settings (
      id ${autoInc},
      setting_key VARCHAR(100) NOT NULL UNIQUE,
      setting_value ${textType} NOT NULL,
      updated_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS notifications_log (
      id ${autoInc},
      event_type VARCHAR(40) NOT NULL,
      title VARCHAR(200) NOT NULL,
      message ${textType} NOT NULL,
      channel VARCHAR(30) NOT NULL DEFAULT 'email',
      status VARCHAR(30) NOT NULL DEFAULT 'logged_preview',
      is_read INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault}
    )
  `);

  // Team & Founding Members CMS Table
  await db.execute(`
    CREATE TABLE IF NOT EXISTS team_members (
      id ${autoInc},
      name VARCHAR(160) NOT NULL,
      role VARCHAR(160) NOT NULL,
      group_type VARCHAR(20) NOT NULL DEFAULT 'member',
      photo_url VARCHAR(400) NULL,
      facebook_url VARCHAR(400) NULL,
      instagram_url VARCHAR(400) NULL,
      bio ${textType} NULL,
      sort_order INT NOT NULL DEFAULT 0,
      is_active INT NOT NULL DEFAULT 1,
      created_at ${timestampDefault},
      updated_at ${timestampDefault}
    )
  `);

  // Dynamic Package Subcategory Tabs Table (Wedding / Outdoor)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS package_tabs (
      id ${autoInc},
      category VARCHAR(30) NOT NULL,
      name VARCHAR(120) NOT NULL,
      slug VARCHAR(140) NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      is_active INT NOT NULL DEFAULT 1,
      created_at ${timestampDefault},
      updated_at ${timestampDefault},
      UNIQUE (category, slug)
    )
  `);

  // Ensure MySQL packages.sub_category can store longer bilingual tab names safely
  if (db.mode === 'mysql') {
    try {
      await db.execute('ALTER TABLE packages MODIFY COLUMN sub_category VARCHAR(120) NOT NULL');
    } catch {
      /* ignore if already widened */
    }
  }

  // Persistent Media Blobs Table (survives Hostinger ephemeral disk redeploys)
  const blobType = db.mode === 'mysql' ? 'LONGBLOB' : 'BLOB';
  await db.execute(`
    CREATE TABLE IF NOT EXISTS media_blobs (
      file_key VARCHAR(255) NOT NULL PRIMARY KEY,
      mime_type VARCHAR(80) NOT NULL,
      data ${blobType} NOT NULL,
      size_bytes INT NOT NULL DEFAULT 0,
      created_at ${timestampDefault}
    )
  `);

  // Phase 1 Security & Media Additive Migrations (zero destructive changes)
  await ensureColumn(db, 'media_items', 'mime_type', 'TEXT NULL', 'VARCHAR(80) NULL');
  await ensureColumn(db, 'media_items', 'file_size_bytes', 'INTEGER NULL', 'INT NULL');

  // Server-side revocable admin sessions for persistent httpOnly cookie login + working logout
  await db.execute(`
    CREATE TABLE IF NOT EXISTS admin_sessions (
      id ${autoInc},
      token_jti VARCHAR(64) NOT NULL UNIQUE,
      user_id INT NOT NULL,
      expires_at ${dateTimeType} NOT NULL,
      revoked_at ${dateTimeType} NULL,
      created_at ${timestampDefault},
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Order privacy access token (unguessable per-order secret; backfilled for all existing orders)
  await ensureColumn(db, 'orders', 'access_token', 'TEXT NULL', 'VARCHAR(128) NULL');
  const ordersWithoutToken = await db.query<{ id: number }>(
    "SELECT id FROM orders WHERE access_token IS NULL OR access_token = ''"
  );
  for (const row of ordersWithoutToken) {
    const token = crypto.randomBytes(32).toString('hex');
    await db.execute('UPDATE orders SET access_token = ? WHERE id = ?', [token, Number(row.id)]);
  }

  // Phase 3A Additive Migrations: Full CMS Content Blocks & Live-Synced FAQs
  await db.execute(`
    CREATE TABLE IF NOT EXISTS content_blocks (
      id ${autoInc},
      block_key VARCHAR(120) NOT NULL UNIQUE,
      page VARCHAR(60) NOT NULL,
      section VARCHAR(80) NOT NULL DEFAULT 'general',
      label VARCHAR(180) NOT NULL,
      value_en ${textType} NOT NULL,
      value_bn ${textType} NOT NULL,
      block_type VARCHAR(20) NOT NULL DEFAULT 'text',
      sort_order INT NOT NULL DEFAULT 0,
      updated_at ${timestampDefault}
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS faq_items (
      id ${autoInc},
      question_en VARCHAR(300) NOT NULL,
      question_bn VARCHAR(340) NOT NULL DEFAULT '',
      answer_en ${textType} NOT NULL,
      answer_bn ${textType} NOT NULL DEFAULT '',
      sort_order INT NOT NULL DEFAULT 0,
      is_active INT NOT NULL DEFAULT 1,
      created_at ${timestampDefault},
      updated_at ${timestampDefault}
    )
  `);
}

async function seedInitialData(db: DbClient): Promise<void> {
  // 1. Seed Super Admin if users table is empty
  const existingAdmin = await db.queryOne<{ id: number }>(
    'SELECT id FROM users WHERE role = ? LIMIT 1',
    ['super_admin']
  );

  if (!existingAdmin) {
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@pkphotography.com').trim().toLowerCase();
    const initialPassword = process.env.ADMIN_PASSWORD || 'Admin@1234';
    const hash = await bcrypt.hash(initialPassword, 10);
    await db.execute(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      ['Bijoy Pk Joy', adminEmail, hash, 'super_admin']
    );
  }

  // 2. Seed / Sync Exact 15 Official Packages (idempotent one-time sync so Admin edits are preserved afterwards)
  const officialPackagesSynced = await db.queryOne<{ id: number }>(
    'SELECT id FROM site_settings WHERE setting_key = ? LIMIT 1',
    ['official_packages_v2_synced']
  );

  if (!officialPackagesSynced) {
    const officialPackages = [
      {
        slug: 'premium-luxury-diamond',
        category: 'wedding',
        sub_category: 'Premium',
        title: 'লাক্সারি প্রিমিয়াম পেকেজ (Diamond)',
        title_bn: 'লাক্সারি প্রিমিয়াম পেকেজ (Diamond)',
        subtitle: '৪জন সিনেমাটোগ্রাফার ৪জন ফটোগ্রাফার — রব ও কন্যা দুই দিক',
        tier: 'Diamond',
        price_display: 'প্রাইজ- 2,00,000 BDT',
        price_numeric: 200000,
        team_summary: '৪জন সিনেমাটোগ্রাফার ৪জন ফটোগ্রাফার (রব ও কন্যা দুই দিক)',
        duration: 'সম্পূর্ণ বিবাহ উৎসব (প্রি ওয়েডিং থেকে পোস্ট ওয়েডিং)',
        highlights: [
          '৪জন সিনেমাটোগ্রাফার ৪জন ফটোগ্রাফার।',
          'রব ও কন্যা দুই দিক।',
          'প্রি ওয়েডিং : ফটো+সিনেমাটোগ্রাফি+ড্রোন',
          'মঙলাচরণ : ফটো+সিনেমাটোগ্রাফি',
          'প্রি শুট/কালারস আউটডোর : ফটো+সিনেমাটোগ্রাফি',
          'গায়ে হলুদ+রিচুয়ালস : ফটো+সিনেমাটোগ্রাফি (২)দিক',
          'বিয়ে : ফটো+সিনেমাটোগ্রাফি (২)দিক',
          'বাসি বিয়ে : বধুবরন ফটো+সিনেমাটোগ্রাফি',
          'বউভাত : ফটো+সিনেমাটোগ্রাফি',
          'পোস্ট ওয়েডিং : ফটো+সিনেমাটোগ্রাফি।',
          'ছবি প্রিন্ট ২০০+allbam ( কাস্টমাইজড album)',
          '12*16 size 5 copy',
          'টেইলর ৭টা',
          'ফুল ফিল্ম ৭ টা',
          'এডিটেড ফাইল পেন্ডাইভ প্রোভাইড',
          'স্পেশাল এডিট ফটো।',
        ],
        deliverables: [
          'Edited files provided on a pen drive',
          'Edited photographs delivered as digital copies via a Google Drive link',
          'Wedding films delivered as Full HD digital copies',
        ],
        is_featured: 1,
        sort_order: 1,
      },
      {
        slug: 'premium-luxury-gold',
        category: 'wedding',
        sub_category: 'Premium',
        title: 'লাক্সারি প্রিমিয়াম পেকেজ (Gold)',
        title_bn: 'লাক্সারি প্রিমিয়াম পেকেজ (Gold)',
        subtitle: '২জন সিনেমাটোগ্রাফার ৪জন ফটোগ্রাফার — রব ও কন্যা দুই দিক',
        tier: 'Gold',
        price_display: 'প্রাইজ 1,50,000 BDT',
        price_numeric: 150000,
        team_summary: '২জন সিনেমাটোগ্রাফার ৪জন ফটোগ্রাফার (রব ও কন্যা দুই দিক)',
        duration: 'প্রি ওয়েডিং থেকে বউভাত পর্যন্ত পূর্ণাঙ্গ কভারেজ',
        highlights: [
          '২জন সিনেমাটোগ্রাফার ৪জন ফটোগ্রাফার।',
          'রব ও কন্যা দুই দিক।',
          'প্রি ওয়েডিং : ফটো+সিনেমাটোগ্রাফি+ড্রোন',
          'মঙলাচরণ : ফটো+সিনেমাটোগ্রাফি',
          'প্রি শুট/কালারস আউটডোর : ফটো+সিনেমাটোগ্রাফি',
          'গায়ে হলুদ+রিচুয়ালস : ফটো+সিনেমাটোগ্রাফি (২)দিক',
          'বিয়ে : ফটো+সিনেমাটোগ্রাফি (২)দিক',
          'বাসি বিয়ে : বধুবরন ফটো+সিনেমাটোগ্রাফি',
          'বউভাত : ফটো+সিনেমাটোগ্রাফি',
          'ছবি প্রিন্ট ২০০+allbam',
          '12*16 size 5 copy',
          'টেইলর ৭টা',
          'ফুল ফিল্ম ৭ টা',
          'এডিটেড ফাইল পেন্ডাইভ প্রোভাইড',
          'স্পেশাল এডিট ফটো।',
        ],
        deliverables: [
          'Edited files provided on a pen drive',
          'Edited photographs delivered as digital copies via a Google Drive link',
          'Wedding films delivered as Full HD digital copies',
        ],
        is_featured: 0,
        sort_order: 2,
      },
      {
        slug: 'premium-luxury-silver',
        category: 'wedding',
        sub_category: 'Premium',
        title: 'লাক্সারি প্রিমিয়াম পেকেজ (Silver)',
        title_bn: 'লাক্সারি প্রিমিয়াম পেকেজ (Silver)',
        subtitle: '২জন সিনেমাটোগ্রাফার ২জন ফটোগ্রাফার — রব ও কন্যা দুই দিক',
        tier: 'Silver',
        price_display: 'প্রাইজ 1,20,000 BDT',
        price_numeric: 120000,
        team_summary: '২জন সিনেমাটোগ্রাফার ২জন ফটোগ্রাফার (রব ও কন্যা দুই দিক)',
        duration: 'প্রি ওয়েডিং থেকে বউভাত পর্যন্ত পূর্ণাঙ্গ কভারেজ',
        highlights: [
          '২জন সিনেমাটোগ্রাফার ২জন ফটোগ্রাফার।',
          'রব ও কন্যা দুই দিক।',
          'প্রি ওয়েডিং : ফটো+সিনেমাটোগ্রাফি+ড্রোন',
          'মঙলাচরণ : ফটো+সিনেমাটোগ্রাফি',
          'প্রি শুট/কালারস আউটডোর : ফটো+সিনেমাটোগ্রাফি',
          'গায়ে হলুদ+রিচুয়ালস : ফটো+সিনেমাটোগ্রাফি (২)দিক',
          'বিয়ে : ফটো+সিনেমাটোগ্রাফি (২)দিক',
          'বাসি বিয়ে : বধুবরন ফটো+সিনেমাটোগ্রাফি',
          'বউভাত : ফটো+সিনেমাটোগ্রাফি',
          'ছবি প্রিন্ট ২০০+allbam',
          'টেইলর ৭টা',
          'ফুল ফিল্ম ৭ টা',
          'এডিটেড ফাইল পেন্ডাইভ প্রোভাইড',
          'স্পেশাল এডিট ফটো।',
        ],
        deliverables: [
          'Edited files provided on a pen drive',
          'Edited photographs delivered as digital copies via a Google Drive link',
          'Wedding films delivered as Full HD digital copies',
        ],
        is_featured: 0,
        sort_order: 3,
      },
      {
        slug: 'sonaton-luxury-diamond',
        category: 'wedding',
        sub_category: 'Sonaton',
        title: 'লাক্সারি প্রিমিয়াম পেকেজ (Diamond)',
        title_bn: 'লাক্সারি প্রিমিয়াম পেকেজ (Diamond)',
        subtitle: '২জন সিনেমাটোগ্রাফার ২জন ফটোগ্রাফার — লিড বাই Core Photographer',
        tier: 'Diamond',
        price_display: 'প্রাইজ 99,000 BDT',
        price_numeric: 99000,
        team_summary: '২জন সিনেমাটোগ্রাফার ২জন ফটোগ্রাফার (Core Photographer Lead)',
        duration: 'প্রি ওয়েডিং, বৃদ্ধি, মঙলাচরণ, হলুদ, বিয়ে ও বাসি বিয়ে',
        highlights: [
          '২জন সিনেমাটোগ্রাফার ২জন ফটোগ্রাফার।',
          'লিড বাই (Core Photographer one)',
          'ছবি এডিট ২০০+( কাস্টমাইজ)',
          'টেইলর ৫টা',
          'ফুল ফিল্ম ৪টা',
          'পেন্ডাইভ একটা',
          'ছবি প্রিন্ট ৫ কপি বড়।',
          'প্রি ওয়েডিং : ফটো+সিনেমাটোগ্রাফি + Drone',
          'বৃদ্ধি : ফটো+সিনেমাটোগ্রাফি',
          'মঙলাচরণ : ফটো+সিনেমাটোগ্রাফি',
          'গায়ে হলুদ : ফটো+সিনেমাটোগ্রাফি / রিচুয়ালস',
          'বিয়ে : ফটো+সিনেমাটোগ্রাফি / রিচুয়ালস',
          'বাসি বিয়ে : ফটো+সিনেমাটোগ্রাফি',
          'এছাড়া ড্রোন এড হইলে আপনার ৫হাজার এড হবে।',
        ],
        deliverables: [
          'Edited files provided on one pen drive',
          'Edited photographs delivered as digital copies via a Google Drive link',
          'Wedding films delivered as Full HD digital copies',
        ],
        is_featured: 1,
        sort_order: 4,
      },
      {
        slug: 'sonaton-luxury-gold',
        category: 'wedding',
        sub_category: 'Sonaton',
        title: 'লাক্সারি প্রিমিয়াম পেকেজ (Gold)',
        title_bn: 'লাক্সারি প্রিমিয়াম পেকেজ (Gold)',
        subtitle: '১জন সিনেমাটোগ্রাফার ২জন ফটোগ্রাফার — লিড বাই Core Photographer',
        tier: 'Gold',
        price_display: 'প্রাইজ 75,000 BDT',
        price_numeric: 75000,
        team_summary: '১জন সিনেমাটোগ্রাফার ২জন ফটোগ্রাফার (Core Photographer Lead)',
        duration: 'প্রি ওয়েডিং, মঙলাচরণ, হলুদ, বিয়ে, বাসি বিয়ে ও বৌভাত',
        highlights: [
          '১জন সিনেমাটোগ্রাফার ২জন ফটোগ্রাফার।',
          'লিড বাই (Core Photographer one)',
          'ছবি এডিট ২০০+',
          'টেইলর ৫টা',
          'ফুল ফিল্ম ৪টা',
          'পেন্ডাইভ একটা',
          'ছবি প্রিন্ট ৫ কপি বড়।',
          'প্রি ওয়েডিং : ফটো+সিনেমাটোগ্রাফি',
          'মঙলাচরণ : ফটো+সিনেমাটোগ্রাফি',
          'গায়ে হলুদ : ফটো+সিনেমাটোগ্রাফি / রিচুয়ালস',
          'বিয়ে : ফটো+সিনেমাটোগ্রাফি / রিচুয়ালস',
          'বাসি বিয়ে : ফটো+সিনেমাটোগ্রাফি',
          'বৌভাত : ফটো+সিনেমাটোগ্রাফি',
          'এছাড়া ড্রোন এড হইলে আপনার ৫হাজার এড হবে।',
        ],
        deliverables: [
          'Edited files provided on one pen drive',
          'Edited photographs delivered as digital copies via a Google Drive link',
          'Wedding films delivered as Full HD digital copies',
        ],
        is_featured: 0,
        sort_order: 5,
      },
      {
        slug: 'sonaton-special-package',
        category: 'wedding',
        sub_category: 'Sonaton',
        title: 'স্পেশাল পেকেজ',
        title_bn: 'স্পেশাল পেকেজ',
        subtitle: 'একজন সিনেমাটোগ্রাফার একজন ফটোগ্রাফার — মঙলাচরণ থেকে রিসিপশন',
        tier: 'Special',
        price_display: 'প্রাইজ 60,000 BDT',
        price_numeric: 60000,
        team_summary: 'একজন সিনেমাটোগ্রাফার একজন ফটোগ্রাফার',
        duration: 'মঙলাচরণ, গায়ে হলুদ, বিয়ে, বাসি বিয়ে ও রিসিপশন',
        highlights: [
          'একজন সিনেমাটোগ্রাফার একজন ফটোগ্রাফার',
          'ছবি এডিট ২০০+',
          'টেইলর ৩টা',
          'ফুল ফিল্ম ৩ টা',
          'পেন্ডাইভ একটা',
          'ছবি প্রিন্ট ৫ কপি বড়।',
          'মঙলাচরণ : ফটো+সিনেমাটোগ্রাফি',
          'গায়ে হলুদ : ফটো+সিনেমাটোগ্রাফি / রিচুয়ালস',
          'বিয়ে : ফটো+সিনেমাটোগ্রাফি / রিচুয়ালস',
          'বাসি বিয়ে : ফটো+সিনেমাটোগ্রাফি',
          'রিসিপশন : ফটো+সিনেমাটোগ্রাফি',
        ],
        deliverables: [
          'Edited files provided on one pen drive',
          'Edited photographs delivered as digital copies via a Google Drive link',
          'Wedding films delivered as Full HD digital copies',
        ],
        is_featured: 0,
        sort_order: 6,
      },
      {
        slug: 'muslim-luxury-diamond',
        category: 'wedding',
        sub_category: 'Muslim',
        title: 'LUXURY PACKAGE (DIAMOND)',
        title_bn: 'লাক্সারি প্যাকেজ (ডায়মন্ড)',
        subtitle: 'Creative Event Coverage (Both Sides) — Lead by Bijoy Bikash Raju',
        tier: 'Diamond',
        price_display: 'Price 1,49,000 BDT',
        price_numeric: 149000,
        team_summary: 'Lead by Bijoy Bikash Raju (Both Sides)',
        duration: 'Full Wedding & Reception Coverage (Both Sides)',
        highlights: [
          'Premium Photography & Cinematography',
          'Drone Coverage',
          'Creative Event Coverage (Both Sides)',
          'Lead by Bijoy Bikash Raju',
          'Premium Photo Editing',
          'Cinematic Highlight Film',
          '128GB Pen Drive',
          '1 Premium Photo Book (300 Photos)',
        ],
        deliverables: [
          'Delivered on a 128GB pen drive',
          'Edited photographs also available as digital copies via a Google Drive link',
          'Wedding film delivered as a Full HD digital copy',
        ],
        is_featured: 1,
        sort_order: 7,
      },
      {
        slug: 'muslim-luxury-gold',
        category: 'wedding',
        sub_category: 'Muslim',
        title: 'LUXURY PACKAGE (GOLD)',
        title_bn: 'লাক্সারি প্যাকেজ (গোল্ড)',
        subtitle: 'Creative Event Coverage (Both Sides) — Lead by Bijoy & Raju',
        tier: 'Gold',
        price_display: 'Price 99,000 BDT',
        price_numeric: 99000,
        team_summary: 'Lead by Bijoy & Raju (Both Sides)',
        duration: 'Full Wedding Coverage (Both Sides)',
        highlights: [
          'Premium Photography & Cinematography',
          'Drone Coverage',
          'Creative Event Coverage (Both Sides)',
          'Lead by Bijoy & Raju',
          'Premium Photo Editing',
          'Cinematic Highlight Film',
          '128GB Pen Drive',
          '1 Premium Photo Book (200 Photos)',
        ],
        deliverables: [
          'Delivered on a 128GB pen drive',
          'Edited photographs also available as digital copies via a Google Drive link',
          'Wedding film delivered as a Full HD digital copy',
        ],
        is_featured: 0,
        sort_order: 8,
      },
      {
        slug: 'muslim-luxury-single-side',
        category: 'wedding',
        sub_category: 'Muslim',
        title: 'LUXURY PACKAGE – SINGLE SIDE',
        title_bn: 'লাক্সারি প্যাকেজ – সিঙ্গেল সাইড',
        subtitle: 'Premium Photography & Cinematography with Drone Coverage',
        tier: 'Silver',
        price_display: 'Price 50,000 BDT',
        price_numeric: 50000,
        team_summary: 'Premium Studio Team (Single Side)',
        duration: 'Single Side Creative Event Coverage',
        highlights: [
          'Premium Photography & Cinematography',
          'Drone Coverage',
          'Creative Event Coverage',
          'Premium Photo Editing',
          'Cinematic Highlight Film',
          '64GB Pen Drive',
          '1 Premium Photo Book (100 Photos)',
        ],
        deliverables: [
          'Delivered on a 64GB pen drive',
          'Edited photographs also available as digital copies via a Google Drive link',
          'Wedding film delivered as a Full HD digital copy',
        ],
        is_featured: 0,
        sort_order: 9,
      },
      {
        slug: 'muslim-special-couple',
        category: 'wedding',
        sub_category: 'Muslim',
        title: 'SPECIAL PACKAGE – COUPLE',
        title_bn: 'স্পেশাল প্যাকেজ – কাপল',
        subtitle: 'Photography & Cinematography — Event Coverage (Both Sides)',
        tier: 'Special',
        price_display: 'Price 75,000 BDT',
        price_numeric: 75000,
        team_summary: 'Photography & Cinematography Team (Both Sides)',
        duration: 'Event Coverage (Both Sides)',
        highlights: [
          'Photography & Cinematography',
          'Event Coverage (Both Sides)',
          'Professionally Edited Photographs',
          'Outdoor Cinematic Film',
          '128GB Pen Drive',
        ],
        deliverables: [
          'Delivered on a 128GB pen drive',
          'Edited photographs also available as digital copies via a Google Drive link',
          'Wedding film delivered as a Full HD digital copy',
        ],
        is_featured: 0,
        sort_order: 10,
      },
      {
        slug: 'muslim-special-package',
        category: 'wedding',
        sub_category: 'Muslim',
        title: 'SPECIAL PACKAGE',
        title_bn: 'স্পেশাল প্যাকেজ',
        subtitle: 'Photography & Cinematography with Outdoor Cinematic Film',
        tier: 'Special',
        price_display: 'Price 40,000 BDT',
        price_numeric: 40000,
        team_summary: 'Photography & Cinematography Team',
        duration: 'Full Event Coverage',
        highlights: [
          'Photography & Cinematography',
          'Event Coverage',
          'Professionally Edited Photographs',
          'Outdoor Cinematic Film',
          '64GB Pen Drive',
        ],
        deliverables: [
          'Delivered on a 64GB pen drive',
          'Edited photographs also available as digital copies via a Google Drive link',
          'Wedding film delivered as a Full HD digital copy',
        ],
        is_featured: 0,
        sort_order: 11,
      },
      {
        slug: 'muslim-luxury-photography-only',
        category: 'wedding',
        sub_category: 'Muslim',
        title: 'LUXURY PREMIUM PHOTOGRAPHY PACKAGE',
        title_bn: 'লাক্সারি প্রিমিয়াম ফটোগ্রাফি প্যাকেজ',
        subtitle: 'Photography Only (Lead by Bijoy)',
        tier: 'Photography',
        price_display: 'Price 65,000 BDT (Couple – Both Sides) / 35,000 BDT (Single Side)',
        price_numeric: 65000,
        team_summary: 'Photography Only (Lead by Bijoy)',
        duration: 'Full Wedding & Outdoor Photography',
        highlights: [
          'Full wedding & Outdoor Photography',
          'Photography Only ( Lead by Bijoy)',
          'Premium Edited Photographs (200)',
        ],
        deliverables: [
          'Edited photographs delivered as digital copies via a Google Drive link',
          'Or bring your own pendrive / hard drive and take a direct copy',
        ],
        is_featured: 0,
        sort_order: 12,
      },
      {
        slug: 'muslim-special-photography-only',
        category: 'wedding',
        sub_category: 'Muslim',
        title: 'SPECIAL PHOTOGRAPHY PACKAGE',
        title_bn: 'স্পেশাল ফটোগ্রাফি প্যাকেজ',
        subtitle: 'Holud & Wedding Coverage — Photography Only',
        tier: 'Photography',
        price_display: 'Price 19,000 BDT',
        price_numeric: 19000,
        team_summary: 'Photography Only',
        duration: 'Holud & Wedding Coverage',
        highlights: [
          'Holud & Wedding Coverage',
          'Photography Only',
          'Edited Photographs',
        ],
        deliverables: [
          'Edited photographs delivered as digital copies via a Google Drive link',
          'Or bring your own pendrive / hard drive and take a direct copy',
        ],
        is_featured: 0,
        sort_order: 13,
      },
      {
        slug: 'outdoor-pre-post-premium',
        category: 'outdoor',
        sub_category: 'প্রি ওয়েডিং / পোস্ট ওয়েডিং',
        title: 'Premium',
        title_bn: 'প্রিমিয়াম আউটডোর প্যাকেজ',
        subtitle: 'Premium Photography & Cinematography with Drone Coverage',
        tier: 'Premium',
        price_display: 'Price 20,000 BDT',
        price_numeric: 20000,
        team_summary: 'Senior Photographer & Cinematographer + Drone',
        duration: 'Pre-Wedding / Post-Wedding Outdoor Session',
        highlights: [
          'Premium Photography & Cinematography',
          'Drone Coverage',
          'Premium Photo Editing',
          'Cinematic Highlight Film',
        ],
        deliverables: [
          'Edited photographs also available as digital copies via a Google Drive link',
          'Film delivered as a Full HD digital copy',
        ],
        is_featured: 1,
        sort_order: 14,
      },
      {
        slug: 'outdoor-pre-post-special',
        category: 'outdoor',
        sub_category: 'প্রি ওয়েডিং / পোস্ট ওয়েডিং',
        title: 'SPECIAL PACKAGE',
        title_bn: 'স্পেশাল আউটডোর প্যাকেজ',
        subtitle: 'Premium Photography & Cinematography + Highlight Film',
        tier: 'Special',
        price_display: 'Price 15,000 BDT',
        price_numeric: 15000,
        team_summary: 'Senior Photographer & Cinematographer',
        duration: 'Pre-Wedding / Post-Wedding Outdoor Session',
        highlights: [
          'Premium Photography & Cinematography',
          'Premium Photo Editing',
          'Cinematic Highlight Film',
        ],
        deliverables: [
          'Edited photographs also available as digital copies via a Google Drive link',
          'Film delivered as a Full HD digital copy',
        ],
        is_featured: 0,
        sort_order: 15,
      },
    ];

    // Soft-deactivate legacy placeholder slugs so historical bookings retain FK integrity while public pages show the exact 15 official packages
    const legacySlugs = [
      'luxury-premium-diamond',
      'luxury-premium-gold',
      'luxury-premium-silver',
      'sonaton-royal-utsab',
      'sonaton-signature-biye',
      'sonaton-classic-day',
      'muslim-royal-nikah-walima',
      'muslim-signature-nikah',
      'muslim-intimate-akd',
    ];
    for (const legacySlug of legacySlugs) {
      await db.execute('UPDATE packages SET is_active = 0 WHERE slug = ?', [legacySlug]);
    }

    for (const pkg of officialPackages) {
      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM packages WHERE slug = ? LIMIT 1',
        [pkg.slug]
      );
      if (existing) {
        await db.execute(
          `UPDATE packages
           SET category = ?, sub_category = ?, title = ?, title_bn = ?, subtitle = ?, tier = ?,
               price_display = ?, price_numeric = ?, team_summary = ?, duration = ?, coverage_hours = ?,
               highlights_json = ?, deliverables_json = ?, is_featured = ?, is_active = 1, sort_order = ?
           WHERE id = ?`,
          [
            pkg.category,
            pkg.sub_category,
            pkg.title,
            pkg.title_bn,
            pkg.subtitle,
            pkg.tier,
            pkg.price_display,
            pkg.price_numeric,
            pkg.team_summary,
            pkg.duration,
            pkg.duration,
            JSON.stringify(pkg.highlights),
            JSON.stringify(pkg.deliverables),
            pkg.is_featured,
            pkg.sort_order,
            existing.id,
          ]
        );
      } else {
        await db.execute(
          `INSERT INTO packages
            (slug, category, sub_category, title, title_bn, subtitle, tier, price_display, price_numeric, currency, team_summary, duration, coverage_hours, highlights_json, deliverables_json, is_featured, is_active, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'BDT', ?, ?, ?, ?, ?, ?, 1, ?)`,
          [
            pkg.slug,
            pkg.category,
            pkg.sub_category,
            pkg.title,
            pkg.title_bn,
            pkg.subtitle,
            pkg.tier,
            pkg.price_display,
            pkg.price_numeric,
            pkg.team_summary,
            pkg.duration,
            pkg.duration,
            JSON.stringify(pkg.highlights),
            JSON.stringify(pkg.deliverables),
            pkg.is_featured,
            pkg.sort_order,
          ]
        );
      }
    }

    await db.execute(
      'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)',
      ['official_packages_v2_synced', '1']
    );
  }

  // Check one-time stories & sub-albums v2 seed flag (NEVER resurrect deleted stories/sub-albums!)
  const storiesSeedV2Done = await db.queryOne<{ id: number }>(
    'SELECT id FROM site_settings WHERE setting_key = ? LIMIT 1',
    ['stories_seed_v2_done']
  );

  // 3. Seed legacy stories table (Phase 1 compatibility — gated behind stories_seed_v2_done)
  const existingStory = await db.queryOne<{ id: number }>('SELECT id FROM stories LIMIT 1');
  if (!existingStory && !storiesSeedV2Done) {
    const seededStories = [
      {
        slug: 'purnima-full-story',
        title: 'Purnima Full Story',
        couple_names: 'Purnima',
        location: 'Sreemangal, Moulvibazar',
        event_type: 'Bridal & Wedding',
        event_date: 'November 2025',
        cover_image: SEEDED_MEDIA.heroBride,
        excerpt: 'Candlelit Banarasi silk, quiet anticipation before the shubhodrishti, and timeless heritage portraiture.',
        story_body:
          'Set amidst the warm lantern glow of a winter evening in Sreemangal, Purnima’s bridal story unfolded with unhurried grace. From the quiet rustle of crimson silk and heirloom gold jewelry to the emotional embrace of family elders, our team documented every glance with quiet documentary restraint.',
        gallery: [SEEDED_MEDIA.heroBride, SEEDED_MEDIA.portraitCouple, SEEDED_MEDIA.heroMandap],
        sort_order: 1,
      },
      {
        slug: 'gitesh-and-purnima-full-story',
        title: 'Gitesh & Purnima Full Story',
        couple_names: 'Gitesh & Purnima',
        location: 'Grand Sultan Resort, Sreemangal',
        event_type: 'Luxury Reception',
        event_date: 'December 2025',
        cover_image: SEEDED_MEDIA.heroMandap,
        excerpt: 'An enchanting evening reception beneath jasmine chandeliers and warm amber lights in the heart of Sylhet.',
        story_body:
          'Under a canopy of white jasmine and thousands of warm fairy lights, Gitesh and Purnima celebrated their union surrounded by loved ones from across Bangladesh. Captured across three days of rituals and festivities, this full story blends grand architectural frames with unscripted laughter.',
        gallery: [SEEDED_MEDIA.heroMandap, SEEDED_MEDIA.heroBride, SEEDED_MEDIA.sreemangalTea],
        sort_order: 2,
      },
      {
        slug: 'plabon-wedding-story',
        title: 'Plabon Wedding Story',
        couple_names: 'Plabon & Family',
        location: 'Moulvibazar Town',
        event_type: 'Gaye Holud & Biye',
        event_date: 'January 2026',
        cover_image: SEEDED_MEDIA.heroHolud,
        excerpt: 'Cascading marigolds, vibrant turmeric rituals, and joyful folk rhythms echoing into twilight.',
        story_body:
          'Plabon’s wedding celebrations burst to life with the unmistakable warmth of a classic Bengali Gaye Holud. Surrounded by marigold garlands, golden silk, and generations dancing together, our photographers and cinematographers stayed right in the heartbeat of the celebration.',
        gallery: [SEEDED_MEDIA.heroHolud, SEEDED_MEDIA.portraitCouple, SEEDED_MEDIA.outdoorForest],
        sort_order: 3,
      },
      {
        slug: 'shawon-and-jui-full-story',
        title: 'Shawon & Jui Full Story',
        couple_names: 'Shawon & Jui',
        location: 'Finlay Tea Estate, Sreemangal',
        event_type: 'Pre-Wedding Outdoor',
        event_date: 'February 2026',
        cover_image: SEEDED_MEDIA.sreemangalTea,
        excerpt: 'Dawn mist rolling over emerald tea hills as golden sunlight broke across Sreemangal.',
        story_body:
          'We set out at 5:30 AM to catch the first silver mist lifting over Sreemangal’s tea gardens. Shawon and Jui walked along quiet estate trails while soft morning sunbeams gilded the hills—creating an ethereal pre-wedding collection rooted deeply in the natural poetry of our hometown.',
        gallery: [SEEDED_MEDIA.sreemangalTea, SEEDED_MEDIA.outdoorForest, SEEDED_MEDIA.heroMandap],
        sort_order: 4,
      },
      {
        slug: 'amio-wedding-story',
        title: 'Amio Wedding Story',
        couple_names: 'Amio & Partner',
        location: 'Sylhet City',
        event_type: 'Intimate Ceremony',
        event_date: 'February 2026',
        cover_image: SEEDED_MEDIA.portraitCouple,
        excerpt: 'Intimate fine-art portraits focused on quiet closeness, intricate mehendi, and enduring vows.',
        story_body:
          'In the stillness between bustling wedding rituals, we stole fifteen quiet minutes with Amio for a candlelit fine-art portrait session. Stripping away distractions left only raw emotion, subtle gold shimmer, and the timeless connection that defines PK Photography.',
        gallery: [SEEDED_MEDIA.portraitCouple, SEEDED_MEDIA.heroBride, SEEDED_MEDIA.heroHolud],
        sort_order: 5,
      },
      {
        slug: 'pritom-and-mukta-full-story',
        title: 'Pritom & Mukta Full Story',
        couple_names: 'Pritom & Mukta',
        location: 'Lawachara Sanctuary, Sreemangal',
        event_type: 'Post-Wedding Outdoor',
        event_date: 'March 2026',
        cover_image: SEEDED_MEDIA.outdoorForest,
        excerpt: 'Shafts of afternoon sunlight piercing emerald rainforest canopy against crimson bridal silk.',
        story_body:
          'After the whirlwind of their three-day wedding, Pritom and Mukta returned in full bridal attire for an editorial post-wedding session beneath the towering canopy of Sylhet’s rainforest. Dramatic golden sunbeams and deep emerald shadows turned every frame into living cinema.',
        gallery: [SEEDED_MEDIA.outdoorForest, SEEDED_MEDIA.sreemangalTea, SEEDED_MEDIA.heroMandap],
        sort_order: 6,
      },
    ];

    for (const story of seededStories) {
      await db.execute(
        `INSERT INTO stories
          (slug, title, couple_names, location, event_type, event_date, cover_image, excerpt, story_body, gallery_json, is_featured, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          story.slug,
          story.title,
          story.couple_names,
          story.location,
          story.event_type,
          story.event_date,
          story.cover_image,
          story.excerpt,
          story.story_body,
          JSON.stringify(story.gallery),
          1,
          story.sort_order,
        ]
      );
    }
  }

  // 4. Seed Watermark Settings
  const existingWatermark = await db.queryOne<{ id: number }>(
    'SELECT id FROM watermark_settings LIMIT 1'
  );
  if (!existingWatermark) {
    await db.execute(
      `INSERT INTO watermark_settings (enabled, mode, text, logo_url, position, opacity)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [0, 'text', 'PK Photography', '', 'bottom-right', 0.45]
    );
  }

  // 5. Seed CMS Categories (with parent/sub-category hierarchy)
  const existingCategory = await db.queryOne<{ id: number }>('SELECT id FROM categories LIMIT 1');
  if (!existingCategory) {
    const insertCat = async (
      name: string,
      nameBn: string,
      slug: string,
      parentId: number | null,
      type: 'photo' | 'film',
      description: string,
      sortOrder: number
    ): Promise<number> => {
      const res = await db.execute(
        `INSERT INTO categories (name, name_bn, slug, parent_id, type, description, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
        [name, nameBn, slug, parentId, type, description, sortOrder]
      );
      return Number(res.insertId || 0);
    };

    const weddingId = await insertCat(
      'Wedding',
      'বিবাহ',
      'wedding',
      null,
      'photo',
      'Full Bangladeshi wedding ceremonies, bridal portraiture, and family rituals.',
      1
    );
    await insertCat(
      'Gaye Holud',
      'গায়ে হলুদ',
      'gaye-holud',
      weddingId,
      'photo',
      'Vibrant marigold and turmeric ceremonies filled with music and joy.',
      2
    );
    await insertCat(
      'Reception',
      'রিসেপশন ও বৌভাত',
      'reception',
      weddingId,
      'photo',
      'Evening receptions, floral stages, and heirloom couple portraiture.',
      3
    );
    await insertCat(
      'Pre & Post Wedding Outdoor',
      'প্রি ও পোস্ট ওয়েডিং আউটডোর',
      'pre-post-wedding-outdoor',
      null,
      'photo',
      'Golden-hour couple stories in Sreemangal tea gardens, Lawachara, and resorts.',
      4
    );
    await insertCat(
      'Indoor Events',
      'ইনডোর ইভেন্টস',
      'indoor-events',
      null,
      'photo',
      'Candlelit indoor ceremonies, Nikah, and heritage hall celebrations.',
      5
    );
    await insertCat(
      'Outdoor Events',
      'আউটডোর ইভেন্টস',
      'outdoor-events',
      null,
      'photo',
      'Open-air courtyards, garden weddings, and twilight festivities.',
      6
    );
    await insertCat(
      'Portrait',
      'পোর্ট্রেট',
      'portrait',
      null,
      'photo',
      'Fine-art bridal, couple, and editorial studio portraiture.',
      7
    );
    await insertCat(
      'Product',
      'প্রোডাক্ট ফটোগ্রাফি',
      'product',
      null,
      'photo',
      'Luxury jewelry, bridal attire, and commercial product photography.',
      8
    );
    await insertCat(
      'Corporate',
      'কর্পোরেট ইভেন্ট',
      'corporate',
      null,
      'photo',
      'Conferences, resort hospitality showcases, and brand documentation.',
      9
    );

    const filmsRootId = await insertCat(
      'Wedding Films',
      'ওয়েডিং সিনেমা',
      'wedding-films',
      null,
      'film',
      '4K cinematic wedding trailers, highlights, and documentary films.',
      10
    );
    await insertCat(
      'Indoor Event Films',
      'ইনডোর ফিল্ম',
      'indoor-event-films',
      filmsRootId,
      'film',
      'Evening receptions and bridal monochrome cinema stories.',
      11
    );
    await insertCat(
      'Pre & Post Wedding Films',
      'আউটডোর কাপল ফিল্ম',
      'pre-post-wedding-films',
      filmsRootId,
      'film',
      'Aerial drone and gimbal couple music films in Sreemangal.',
      12
    );
  }

  // 6. One-Time Seed of All 6 Official Featured Stories, Nested Sub-Albums (e.g. Alta), and Film Albums
  // Strictly gated by `stories_seed_v2_done` in `site_settings` so deleted stories, sub-albums, or photos NEVER reappear.
  if (!storiesSeedV2Done) {
    const catRows = await db.query<{ id: number; slug: string }>('SELECT id, slug FROM categories');
    const catBySlug = new Map(catRows.map((c) => [c.slug, Number(c.id)]));

    interface SeedMediaSpec {
      type: 'image' | 'video';
      url: string;
      videoEmbedUrl?: string;
      title: string;
      alt: string;
      exif: Record<string, string>;
    }
    interface SeedSubAlbumSpec {
      title: string;
      titleBn: string;
      slug: string;
      description: string;
      sortOrder: number;
      media: SeedMediaSpec[];
    }
    interface SeedStorySpec {
      title: string;
      titleBn: string;
      slug: string;
      legacySlug?: string;
      categorySlug: string;
      eventDate: string;
      location: string;
      description: string;
      isFeatured: number;
      sortOrder: number;
      media: SeedMediaSpec[];
      subAlbums?: SeedSubAlbumSpec[];
    }

    const officialStoriesV2: SeedStorySpec[] = [
      {
        title: 'Purnima Full Story',
        titleBn: 'পূর্ণিমা — ব্রাইডাল ও বিবাহ গল্প',
        slug: 'purnima-full-story',
        categorySlug: 'indoor-events',
        eventDate: 'November 2025',
        location: 'Sreemangal, Moulvibazar',
        description:
          'Set amidst the warm lantern glow of a winter evening in Sreemangal, Purnima’s bridal story unfolded with unhurried grace — spanning Wedding Story and Alta rituals.',
        isFeatured: 1,
        sortOrder: 1,
        media: [
          {
            type: 'image',
            url: SEEDED_MEDIA.heroBride,
            title: 'Candlelit Banarasi Portrait',
            alt: 'Purnima Full Story — wedding and alta photography by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.portraitCouple,
            title: 'Quiet Stillness Before Vows',
            alt: 'Intimate portrait of bride and groom touching foreheads',
            exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.6', shutter: '1/160s', iso: '800' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroMandap,
            title: 'Evening Reception Entrance',
            alt: 'Couple beneath jasmine chandelier arch',
            exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '1000' },
          },
        ],
        subAlbums: [
          {
            title: 'Wedding Story',
            titleBn: 'বিবাহ গল্প',
            slug: 'wedding-story',
            description: 'The couple in wedding dress with flower garlands — photographed by PK Photography.',
            sortOrder: 1,
            media: [
              {
                type: 'image',
                url: SEEDED_MEDIA.heroMandap,
                title: 'Wedding Story — Frame 1',
                alt: 'Purnima Full Story — Wedding Story photo 1, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '800' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroBride,
                title: 'Wedding Story — Frame 2',
                alt: 'Purnima Full Story — Wedding Story photo 2, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.portraitCouple,
                title: 'Wedding Story — Frame 3',
                alt: 'Purnima Full Story — Wedding Story photo 3, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.6', shutter: '1/160s', iso: '800' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroHolud,
                title: 'Wedding Story — Frame 4',
                alt: 'Purnima Full Story — Wedding Story photo 4, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/320s', iso: '500' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.outdoorForest,
                title: 'Wedding Story — Frame 5',
                alt: 'Purnima Full Story — Wedding Story photo 5, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/640s', iso: '200' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.sreemangalTea,
                title: 'Wedding Story — Frame 6',
                alt: 'Purnima Full Story — Wedding Story photo 6, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '50mm f/1.2 GM', aperture: 'f/2.2', shutter: '1/1000s', iso: '125' },
              },
            ],
          },
          {
            title: 'Alta',
            titleBn: 'আলতা',
            slug: 'alta',
            description: 'Purnima Alta ceremony photographed by PK Photography.',
            sortOrder: 2,
            media: [
              {
                type: 'image',
                url: SEEDED_MEDIA.heroHolud,
                title: 'Alta Ceremony — Frame 1',
                alt: 'Purnima Full Story — Alta photo 1, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '50mm f/1.2 GM', aperture: 'f/1.6', shutter: '1/250s', iso: '640' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroBride,
                title: 'Alta Ceremony — Frame 2',
                alt: 'Purnima Full Story — Alta photo 2, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '500' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.portraitCouple,
                title: 'Alta Ceremony — Frame 3',
                alt: 'Purnima Full Story — Alta photo 3, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroMandap,
                title: 'Alta Ceremony — Frame 4',
                alt: 'Purnima Full Story — Alta photo 4, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '800' },
              },
            ],
          },
        ],
      },
      {
        title: 'Gitesh & Purnima Full Story',
        titleBn: 'গীতেশ ও পূর্ণিমা — রিসেপশন গল্প',
        slug: 'gitesh-purnima-full-story',
        legacySlug: 'gitesh-and-purnima-full-story',
        categorySlug: 'reception',
        eventDate: 'December 2025',
        location: 'Grand Sultan Resort, Sreemangal',
        description:
          'Under a canopy of white jasmine and thousands of warm fairy lights, Gitesh and Purnima celebrated their union surrounded by loved ones from across Bangladesh.',
        isFeatured: 1,
        sortOrder: 2,
        media: [
          {
            type: 'image',
            url: SEEDED_MEDIA.heroMandap,
            title: 'Jasmine Chandelier Reception',
            alt: 'Gitesh and Purnima in wedding dress — photographed by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '800' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroBride,
            title: 'Heirloom Bridal Glow',
            alt: 'Bridal portrait in crimson and antique gold silk',
            exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.sreemangalTea,
            title: 'Morning Walk in Sreemangal',
            alt: 'Couple walking through misty emerald tea garden',
            exif: { camera: 'Sony A7 IV', lens: '50mm f/1.2 GM', aperture: 'f/2.0', shutter: '1/1000s', iso: '160' },
          },
        ],
        subAlbums: [
          {
            title: 'Gitesh purnima',
            titleBn: 'গীতেশ ও পূর্ণিমা',
            slug: 'gitesh-purnima',
            description: 'Gitesh and Purnima wedding ceremony portraits by PK Photography.',
            sortOrder: 1,
            media: [
              {
                type: 'image',
                url: SEEDED_MEDIA.heroMandap,
                title: 'Gitesh purnima — Frame 1',
                alt: 'Gitesh & Purnima Full Story — Gitesh purnima photo 1, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '800' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroBride,
                title: 'Gitesh purnima — Frame 2',
                alt: 'Gitesh & Purnima Full Story — Gitesh purnima photo 2, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.portraitCouple,
                title: 'Gitesh purnima — Frame 3',
                alt: 'Gitesh & Purnima Full Story — Gitesh purnima photo 3, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.6', shutter: '1/200s', iso: '640' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroHolud,
                title: 'Gitesh purnima — Frame 4',
                alt: 'Gitesh & Purnima Full Story — Gitesh purnima photo 4, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/320s', iso: '500' },
              },
            ],
          },
          {
            title: 'Outdoor',
            titleBn: 'আউটডোর',
            slug: 'outdoor',
            description: 'Gitesh and Purnima outdoor couple session by PK Photography.',
            sortOrder: 2,
            media: [
              {
                type: 'image',
                url: SEEDED_MEDIA.sreemangalTea,
                title: 'Outdoor — Frame 1',
                alt: 'Gitesh & Purnima Full Story — Outdoor photo 1, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/2.2', shutter: '1/1250s', iso: '100' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.outdoorForest,
                title: 'Outdoor — Frame 2',
                alt: 'Gitesh & Purnima Full Story — Outdoor photo 2, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/640s', iso: '200' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.portraitCouple,
                title: 'Outdoor — Frame 3',
                alt: 'Gitesh & Purnima Full Story — Outdoor photo 3, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.6', shutter: '1/500s', iso: '160' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroMandap,
                title: 'Outdoor — Frame 4',
                alt: 'Gitesh & Purnima Full Story — Outdoor photo 4, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '800' },
              },
            ],
          },
        ],
      },
      {
        title: 'Plabon Wedding Story',
        titleBn: 'প্লাবন — গায়ে হলুদ ও বিবাহ উৎসব',
        slug: 'plabon-wedding-story',
        categorySlug: 'gaye-holud',
        eventDate: 'January 2026',
        location: 'Moulvibazar Town',
        description:
          'Plabon’s wedding celebrations burst to life with the unmistakable warmth of a classic Bengali Gaye Holud, wedding rituals, and post-wedding outdoor portraits.',
        isFeatured: 1,
        sortOrder: 3,
        media: [
          {
            type: 'image',
            url: SEEDED_MEDIA.heroHolud,
            title: 'Marigold Twilight Gaye Holud',
            alt: 'Plabon Wedding Story photographed by PK Photography',
            exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/320s', iso: '500' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.portraitCouple,
            title: 'Mehendi & Evening Vows',
            alt: 'Close-up fine-art wedding couple portrait',
            exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.outdoorForest,
            title: 'Golden Sunbeams',
            alt: 'Post-wedding couple in rainforest sunbeams',
            exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/640s', iso: '250' },
          },
        ],
        subAlbums: [
          {
            title: 'Wedding all Pick',
            titleBn: 'বিবাহ অ্যালবাম',
            slug: 'wedding-all-pick',
            description: 'Plabon Wedding Story — Wedding all Pick by PK Photography.',
            sortOrder: 1,
            media: [
              {
                type: 'image',
                url: SEEDED_MEDIA.heroHolud,
                title: 'Wedding all Pick — Frame 1',
                alt: 'Plabon Wedding Story — Wedding all Pick photo 1, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/320s', iso: '500' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroMandap,
                title: 'Wedding all Pick — Frame 2',
                alt: 'Plabon Wedding Story — Wedding all Pick photo 2, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '800' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroBride,
                title: 'Wedding all Pick — Frame 3',
                alt: 'Plabon Wedding Story — Wedding all Pick photo 3, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.portraitCouple,
                title: 'Wedding all Pick — Frame 4',
                alt: 'Plabon Wedding Story — Wedding all Pick photo 4, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
              },
            ],
          },
          {
            title: 'Post wedding',
            titleBn: 'পোস্ট ওয়েডিং',
            slug: 'post-wedding',
            description: 'Plabon Wedding Story — Post wedding outdoor portraits by PK Photography.',
            sortOrder: 2,
            media: [
              {
                type: 'image',
                url: SEEDED_MEDIA.outdoorForest,
                title: 'Post wedding — Frame 1',
                alt: 'Plabon Wedding Story — Post wedding photo 1, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/640s', iso: '200' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.sreemangalTea,
                title: 'Post wedding — Frame 2',
                alt: 'Plabon Wedding Story — Post wedding photo 2, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '50mm f/1.2 GM', aperture: 'f/2.2', shutter: '1/1000s', iso: '125' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.portraitCouple,
                title: 'Post wedding — Frame 3',
                alt: 'Plabon Wedding Story — Post wedding photo 3, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.6', shutter: '1/400s', iso: '200' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroMandap,
                title: 'Post wedding — Frame 4',
                alt: 'Plabon Wedding Story — Post wedding photo 4, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '800' },
              },
            ],
          },
        ],
      },
      {
        title: 'Shawon & jui full story',
        titleBn: 'শাওন ও জুঁই — শ্রীমঙ্গল চা-বাগান প্রি-ওয়েডিং',
        slug: 'shawon-jui',
        legacySlug: 'shawon-and-jui-full-story',
        categorySlug: 'pre-post-wedding-outdoor',
        eventDate: 'February 2026',
        location: 'Finlay Tea Estate, Sreemangal',
        description:
          'We set out at 5:30 AM to catch the first silver mist lifting over Sreemangal’s tea gardens. Shawon and Jui walked along quiet estate trails while soft morning sunbeams gilded the hills.',
        isFeatured: 1,
        sortOrder: 4,
        media: [
          {
            type: 'image',
            url: SEEDED_MEDIA.sreemangalTea,
            title: 'Emerald Tea Hills at Dawn',
            alt: 'Shawon & jui full story — photo 1, by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/2.2', shutter: '1/1250s', iso: '100' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroBride,
            title: 'Bridal Portrait',
            alt: 'Shawon & jui full story — photo 2, by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '500' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroMandap,
            title: 'Celebration Night',
            alt: 'Shawon & jui full story — photo 3, by PK Photography',
            exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '1000' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroHolud,
            title: 'Gaye Holud Moments',
            alt: 'Shawon & jui full story — photo 4, by PK Photography',
            exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/320s', iso: '500' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.portraitCouple,
            title: 'Intimate Portrait',
            alt: 'Shawon & jui full story — photo 5, by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.6', shutter: '1/200s', iso: '640' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.outdoorForest,
            title: 'Canopy Light in Sylhet',
            alt: 'Shawon & jui full story — photo 6, by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/800s', iso: '200' },
          },
        ],
      },
      {
        title: 'Amio Wedding Story',
        titleBn: 'অমিয় — ইন্টিমেট ফাইন-আর্ট পোর্ট্রেট',
        slug: 'amio-wedding-story',
        categorySlug: 'portrait',
        eventDate: 'February 2026',
        location: 'Sylhet City',
        description:
          'In the stillness between bustling wedding rituals, we documented Amio’s wedding and reception with quiet emotional focus and fine-art portraiture.',
        isFeatured: 1,
        sortOrder: 5,
        media: [
          {
            type: 'image',
            url: SEEDED_MEDIA.portraitCouple,
            title: 'Velvet Twilight Vows',
            alt: 'Amio Wedding Story — wedding and reception photography by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroBride,
            title: 'Royal Crimson Portrait',
            alt: 'Bengali bride in traditional silk and gold jewelry',
            exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '500' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroHolud,
            title: 'Golden Marigold Evening',
            alt: 'Joyful Holud laughter beneath string lights',
            exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/320s', iso: '500' },
          },
        ],
        subAlbums: [
          {
            title: 'Wedding',
            titleBn: 'বিয়ে',
            slug: 'wedding',
            description: 'Amio Wedding Story — Wedding ceremony photographed by PK Photography.',
            sortOrder: 1,
            media: [
              {
                type: 'image',
                url: SEEDED_MEDIA.portraitCouple,
                title: 'Wedding — Frame 1',
                alt: 'Amio Wedding Story — Wedding photo 1, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroBride,
                title: 'Wedding — Frame 2',
                alt: 'Amio Wedding Story — Wedding photo 2, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '500' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroHolud,
                title: 'Wedding — Frame 3',
                alt: 'Amio Wedding Story — Wedding photo 3, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/320s', iso: '500' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.heroMandap,
                title: 'Wedding — Frame 4',
                alt: 'Amio Wedding Story — Wedding photo 4, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '800' },
              },
            ],
          },
          {
            title: 'Reciption',
            titleBn: 'রিসেপশন',
            slug: 'reciption',
            description: 'Amio Wedding Story — Reciption portraits by PK Photography.',
            sortOrder: 2,
            media: [
              {
                type: 'image',
                url: SEEDED_MEDIA.heroMandap,
                title: 'Reciption — Frame 1',
                alt: 'Amio Wedding Story — Reciption photo 1, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '800' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.outdoorForest,
                title: 'Reciption — Frame 2',
                alt: 'Amio Wedding Story — Reciption photo 2, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/640s', iso: '200' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.sreemangalTea,
                title: 'Reciption — Frame 3',
                alt: 'Amio Wedding Story — Reciption photo 3, by PK Photography',
                exif: { camera: 'Sony A7 IV', lens: '50mm f/1.2 GM', aperture: 'f/2.2', shutter: '1/1000s', iso: '125' },
              },
              {
                type: 'image',
                url: SEEDED_MEDIA.portraitCouple,
                title: 'Reciption — Frame 4',
                alt: 'Amio Wedding Story — Reciption photo 4, by PK Photography',
                exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.6', shutter: '1/200s', iso: '640' },
              },
            ],
          },
        ],
      },
      {
        title: 'Pritom & Mukta Full Story',
        titleBn: 'প্রীতম ও মুক্তা — লাউয়াছড়া পোস্ট-ওয়েডিং',
        slug: 'pritom-mukta',
        legacySlug: 'pritom-and-mukta-full-story',
        categorySlug: 'outdoor-events',
        eventDate: 'March 2026',
        location: 'Lawachara Sanctuary, Sreemangal',
        description:
          'After the whirlwind of their three-day wedding, Pritom and Mukta returned in full bridal attire for an editorial post-wedding session beneath the towering canopy of Sylhet’s rainforest.',
        isFeatured: 1,
        sortOrder: 6,
        media: [
          {
            type: 'image',
            url: SEEDED_MEDIA.outdoorForest,
            title: 'Sunbeams in Lawachara',
            alt: 'Pritom & Mukta Full Story — photo 1, by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/640s', iso: '200' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroMandap,
            title: 'Reception Chandelier',
            alt: 'Pritom & Mukta Full Story — photo 2, by PK Photography',
            exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/250s', iso: '1000' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroBride,
            title: 'Bridal Silk Portrait',
            alt: 'Pritom & Mukta Full Story — photo 3, by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/200s', iso: '640' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.portraitCouple,
            title: 'Quiet Embrace',
            alt: 'Pritom & Mukta Full Story — photo 4, by PK Photography',
            exif: { camera: 'Sony A7R V', lens: '85mm f/1.4 GM', aperture: 'f/1.6', shutter: '1/200s', iso: '640' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.sreemangalTea,
            title: 'Misty Morning Trail',
            alt: 'Pritom & Mukta Full Story — photo 5, by PK Photography',
            exif: { camera: 'Sony A7 IV', lens: '50mm f/1.2 GM', aperture: 'f/2.2', shutter: '1/1000s', iso: '125' },
          },
          {
            type: 'image',
            url: SEEDED_MEDIA.heroHolud,
            title: 'Evening Festivities',
            alt: 'Pritom & Mukta Full Story — photo 6, by PK Photography',
            exif: { camera: 'Sony A7 IV', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/320s', iso: '500' },
          },
        ],
      },
      {
        title: 'Gitesh & Purnima — 4K Wedding Cinema',
        titleBn: 'গীতেশ ও পূর্ণিমা — ৪কে ওয়েডিং সিনেমা',
        slug: 'gitesh-purnima-cinema-film',
        categorySlug: 'indoor-event-films',
        eventDate: 'December 2025',
        location: 'Grand Sultan Resort, Sreemangal',
        description:
          'Multi-camera 4K wedding highlight film weaving live ceremonial blessings, ambient orchestral scoring, and candlelight cinematography.',
        isFeatured: 0,
        sortOrder: 7,
        media: [
          {
            type: 'video',
            url: SEEDED_MEDIA.heroMandap,
            videoEmbedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
            title: 'Official Reception Trailer (4K)',
            alt: 'Gitesh and Purnima 4K wedding highlight film cover',
            exif: { camera: 'Sony FX3', lens: '35mm f/1.4 GM', aperture: 'f/1.8', shutter: '1/50s', iso: '800' },
          },
          {
            type: 'video',
            url: SEEDED_MEDIA.heroBride,
            videoEmbedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
            title: 'Bridal Monograph Teaser',
            alt: 'Bridal cinematography highlight frame',
            exif: { camera: 'Sony FX3', lens: '50mm f/1.2 GM', aperture: 'f/1.4', shutter: '1/50s', iso: '800' },
          },
        ],
      },
      {
        title: 'Sreemangal Tea Valley — Outdoor Cinema',
        titleBn: 'শ্রীমঙ্গল চা-বাগান — আউটডোর সিনেমা',
        slug: 'sreemangal-outdoor-cinema',
        categorySlug: 'pre-post-wedding-films',
        eventDate: 'February 2026',
        location: 'Sreemangal & Lawachara',
        description:
          'Aerial drone and gimbal couple music films shot during golden sunrise across Sreemangal’s emerald tea estates and tropical forest canopy.',
        isFeatured: 0,
        sortOrder: 8,
        media: [
          {
            type: 'video',
            url: SEEDED_MEDIA.sreemangalTea,
            videoEmbedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
            title: 'Mist Over Sreemangal (4K Promo)',
            alt: 'Pre-wedding outdoor cinema still in Sreemangal tea gardens',
            exif: { camera: 'Sony FX3 + Mavic 3 Pro', lens: '24-70mm GM II', aperture: 'f/2.8', shutter: '1/100s', iso: '200' },
          },
          {
            type: 'video',
            url: SEEDED_MEDIA.outdoorForest,
            videoEmbedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
            title: 'Lawachara Sunbeams (Post-Wedding Film)',
            alt: 'Post-wedding cinema still in tropical forest',
            exif: { camera: 'Sony FX3', lens: '35mm f/1.4 GM', aperture: 'f/2.0', shutter: '1/100s', iso: '400' },
          },
        ],
      },
    ];

    const seedMediaIfEmpty = async (
      albumId: number,
      description: string,
      items: SeedMediaSpec[]
    ): Promise<void> => {
      const existingMedia = await db.queryOne<{ id: number }>(
        'SELECT id FROM media_items WHERE album_id = ? LIMIT 1',
        [albumId]
      );
      if (existingMedia) {
        await db.execute(
          'UPDATE albums SET cover_image_id = COALESCE(cover_image_id, ?) WHERE id = ?',
          [Number(existingMedia.id), albumId]
        );
        return;
      }

      let firstMediaId: number | null = null;
      for (let i = 0; i < items.length; i++) {
        const m = items[i];
        const mediaRes = await db.execute(
          `INSERT INTO media_items
            (album_id, type, original_filename, thumb_url, medium_url, large_url, video_embed_url, alt_text, title, description, exif_json, is_watermarked, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [
            albumId,
            m.type,
            path.basename(m.url),
            m.url,
            m.url,
            m.url,
            m.videoEmbedUrl || null,
            m.alt,
            m.title,
            description,
            JSON.stringify(m.exif),
            i + 1,
          ]
        );
        if (i === 0) {
          firstMediaId = Number(mediaRes.insertId || 0);
        }
      }

      if (firstMediaId) {
        await db.execute('UPDATE albums SET cover_image_id = ? WHERE id = ?', [
          firstMediaId,
          albumId,
        ]);
      }
    };

    for (const story of officialStoriesV2) {
      const categoryId = catBySlug.get(story.categorySlug) ?? null;

      // Match existing album by canonical slug OR legacy slug (preserving private_galleries FKs)
      let parentRow = await db.queryOne<{ id: number }>(
        'SELECT id FROM albums WHERE slug = ? LIMIT 1',
        [story.slug]
      );
      if (!parentRow && story.legacySlug) {
        parentRow = await db.queryOne<{ id: number }>(
          'SELECT id FROM albums WHERE slug = ? LIMIT 1',
          [story.legacySlug]
        );
        if (parentRow) {
          await db.execute(
            'UPDATE albums SET slug = ?, title = ?, sort_order = ?, parent_album_id = NULL WHERE id = ?',
            [story.slug, story.title, story.sortOrder, Number(parentRow.id)]
          );
        }
      }

      let parentId: number;
      if (parentRow) {
        parentId = Number(parentRow.id);
      } else {
        const res = await db.execute(
          `INSERT INTO albums
            (title, title_bn, slug, category_id, parent_album_id, cover_image_id, event_date, location, description, is_featured, is_published, sort_order, view_count)
           VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, 1, ?, 0)`,
          [
            story.title,
            story.titleBn,
            story.slug,
            categoryId,
            story.eventDate,
            story.location,
            story.description,
            story.isFeatured,
            story.sortOrder,
          ]
        );
        parentId = Number(res.insertId || 0);
      }

      await seedMediaIfEmpty(parentId, story.description, story.media);

      // Seed nested Sub-Albums as real child rows in `albums` (parent_album_id = parentId)
      if (story.subAlbums && story.subAlbums.length > 0) {
        for (const sub of story.subAlbums) {
          const existingSub = await db.queryOne<{ id: number }>(
            'SELECT id FROM albums WHERE slug = ? LIMIT 1',
            [sub.slug]
          );
          let subId: number;
          if (existingSub) {
            subId = Number(existingSub.id);
            await db.execute(
              'UPDATE albums SET parent_album_id = ?, sort_order = ? WHERE id = ?',
              [parentId, sub.sortOrder, subId]
            );
          } else {
            const subRes = await db.execute(
              `INSERT INTO albums
                (title, title_bn, slug, category_id, parent_album_id, cover_image_id, event_date, location, description, is_featured, is_published, sort_order, view_count)
               VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, 0, 1, ?, 0)`,
              [
                sub.title,
                sub.titleBn,
                sub.slug,
                categoryId,
                parentId,
                story.eventDate,
                story.location,
                sub.description,
                sub.sortOrder,
              ]
            );
            subId = Number(subRes.insertId || 0);
          }

          await seedMediaIfEmpty(subId, sub.description, sub.media);
        }
      }
    }

    await db.execute(
      'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)',
      ['stories_seed_v2_done', '1']
    );
  }

  // 7. Seed Homepage Hero Slides
  const existingSlide = await db.queryOne<{ id: number }>('SELECT id FROM hero_slides LIMIT 1');
  if (!existingSlide) {
    const defaultHeroSlides = [
      {
        imageUrl: SEEDED_MEDIA.heroBride,
        subtitle: 'WEDDING PHOTOGRAPHY & CINEMATOGRAPHY - BANGLADESH',
        title: 'Others Capture Images, We Capture Emotions',
        ctaText: 'Book Your date — 01617-666229',
        ctaLink: 'tel:01617666229',
        sortOrder: 1,
      },
      {
        imageUrl: SEEDED_MEDIA.heroMandap,
        subtitle: 'GRAND RECEPTION & CINEMA — SYLHET & SREEMANGAL',
        title: 'Others Capture Images, We Capture Emotions',
        ctaText: 'Book Your date — 01617-666229',
        ctaLink: 'tel:01617666229',
        sortOrder: 2,
      },
      {
        imageUrl: SEEDED_MEDIA.heroHolud,
        subtitle: 'GAYE HOLUD & HERITAGE RITUALS — BANGLADESH',
        title: 'Others Capture Images, We Capture Emotions',
        ctaText: 'Book Your date — 01617-666229',
        ctaLink: 'tel:01617666229',
        sortOrder: 3,
      },
      {
        imageUrl: SEEDED_MEDIA.sreemangalTea,
        subtitle: 'PRE-WEDDING OUTDOOR — SREEMANGAL TEA VALLEY',
        title: 'Others Capture Images, We Capture Emotions',
        ctaText: 'Book Your date — 01617-666229',
        ctaLink: 'tel:01617666229',
        sortOrder: 4,
      },
      {
        imageUrl: SEEDED_MEDIA.outdoorForest,
        subtitle: 'POST-WEDDING CINEMA — LAWACHARA SANCTUARY',
        title: 'Others Capture Images, We Capture Emotions',
        ctaText: 'Book Your date — 01617-666229',
        ctaLink: 'tel:01617666229',
        sortOrder: 5,
      },
    ];

    for (const slide of defaultHeroSlides) {
      await db.execute(
        `INSERT INTO hero_slides
          (media_item_id, image_url, subtitle, title, cta_text, cta_link, sort_order, is_active)
         VALUES (NULL, ?, ?, ?, ?, ?, ?, 1)`,
        [
          slide.imageUrl,
          slide.subtitle,
          slide.title,
          slide.ctaText,
          slide.ctaLink,
          slide.sortOrder,
        ]
      );
    }
  }

  // 8. Backfill tier/coverage_hours/title_bn on existing seeded packages
  const pkgRows = await db.query<Record<string, unknown>>(
    'SELECT id, slug, title, duration, tier, coverage_hours FROM packages'
  );
  for (const row of pkgRows) {
    const id = Number(row.id);
    const slug = String(row.slug || '');
    const title = String(row.title || '');
    let tier = String(row.tier || 'Custom');
    if (tier === 'Custom') {
      if (slug.includes('diamond') || title.includes('Diamond')) tier = 'Diamond';
      else if (slug.includes('gold') || title.includes('Gold') || slug.includes('royal')) tier = 'Gold';
      else if (slug.includes('silver') || title.includes('Silver') || slug.includes('signature')) tier = 'Silver';
      else if (slug.includes('special') || title.includes('SPECIAL') || slug.includes('outdoor')) tier = 'Special';
    }
    const cov = String(row.coverage_hours || '') || String(row.duration || '');
    if (tier !== String(row.tier || '') || cov !== String(row.coverage_hours || '')) {
      await db.execute(
        'UPDATE packages SET tier = ?, coverage_hours = ? WHERE id = ?',
        [tier, cov, id]
      );
    }
  }

  // 9. Seed Package Add-Ons if empty
  const existingAddon = await db.queryOne<{ id: number }>('SELECT id FROM package_addons LIMIT 1');
  if (!existingAddon) {
    const seededAddons = [
      {
        name: 'Drone Shot / Aerial Coverage',
        nameBn: 'ড্রোন শট / এরিয়াল কভারেজ',
        description: '4K cinematic aerial venue & couple footage (subject to venue clearance).',
        priceBdt: 12000,
        sortOrder: 1,
      },
      {
        name: 'Extra Hour Coverage',
        nameBn: 'অতিরিক্ত ঘণ্টা কভারেজ',
        description: 'Extend lead photographer & cinematographer coverage per additional hour.',
        priceBdt: 4000,
        sortOrder: 2,
      },
      {
        name: 'Premium Photo Album Print (12x36)',
        nameBn: 'প্রিমিয়াম ফটো অ্যালবাম প্রিন্ট (১২×৩৬)',
        description: 'Handcrafted luxury leather-bound layflat photobook (60 pages).',
        priceBdt: 15000,
        sortOrder: 3,
      },
      {
        name: 'Same-Day Highlight Edit',
        nameBn: 'সেইম-ডে হাইলাইট এডিট',
        description: 'Express edited highlight reel ready to screen at your evening reception.',
        priceBdt: 18000,
        sortOrder: 4,
      },
      {
        name: 'Additional Photographer',
        nameBn: 'অতিরিক্ত সিনিয়র ফটোগ্রাফার',
        description: 'Dedicated senior candid photographer for large guest lists or parallel rituals.',
        priceBdt: 8000,
        sortOrder: 5,
      },
    ];

    for (const addon of seededAddons) {
      await db.execute(
        `INSERT INTO package_addons (name, name_bn, description, price_bdt, is_active, sort_order)
         VALUES (?, ?, ?, ?, 1, ?)`,
        [addon.name, addon.nameBn, addon.description, addon.priceBdt, addon.sortOrder]
      );
    }
  }

  // 10. Backfill booking_code on any Phase 1 bookings missing one
  const bookingsMissingCode = await db.query<{ id: number; created_at: string }>(
    "SELECT id, created_at FROM bookings WHERE booking_code IS NULL OR booking_code = ''"
  );
  for (const b of bookingsMissingCode) {
    const yr = String(b.created_at || '').slice(0, 4) || String(new Date().getFullYear());
    const code = `PK-${yr}-${String(Number(b.id)).padStart(4, '0')}`;
    await db.execute('UPDATE bookings SET booking_code = ? WHERE id = ?', [code, Number(b.id)]);
  }

  // 11. Seed Phase 5 Store Products (4 curated studio editions)
  const existingProduct = await db.queryOne<{ id: number }>(
    'SELECT id FROM store_products LIMIT 1'
  );
  if (!existingProduct) {
    const seededProducts = [
      {
        title: 'Sreemangal Tea Garden Mist — Framed Print',
        titleBn: 'শ্রীমঙ্গল চা-বাগানের কুয়াশা — ফ্রেমড প্রিন্ট',
        slug: 'sreemangal-tea-garden-mist-framed-print',
        description:
          'Archival museum-grade matte fine-art print mounted inside a handcrafted matte-black gallery frame with subtle gold inner fillet. Captured at dawn over Sreemangal tea hills.',
        productType: 'framed_print',
        priceBdt: 4500,
        priceUsd: 42,
        variants: [
          { label: '12x18" Gallery Frame', priceDeltaBdt: 0 },
          { label: '16x24" Statement Frame', priceDeltaBdt: 1800 },
          { label: '24x36" Exhibition Frame', priceDeltaBdt: 4200 },
        ],
        stockQty: 25,
        imageUrl: SEEDED_MEDIA.sreemangalTea,
        sortOrder: 1,
      },
      {
        title: 'Royal Bengali Bridal Portrait — Canvas',
        titleBn: 'রাজকীয় বাঙালি কনে পোর্ট্রেট — গ্যালারি ক্যানভাস',
        slug: 'royal-bengali-bridal-portrait-canvas',
        description:
          'Hand-stretched archival cotton canvas celebrating timeless crimson Banarasi silk and candlelit Bengali heritage artistry, finished with UV-protective satin varnish.',
        productType: 'canvas',
        priceBdt: 6200,
        priceUsd: 58,
        variants: [
          { label: '16x24" Stretched Canvas', priceDeltaBdt: 0 },
          { label: '20x30" Grand Canvas', priceDeltaBdt: 2500 },
          { label: '24x36" Masterpiece Canvas', priceDeltaBdt: 4800 },
        ],
        stockQty: 18,
        imageUrl: SEEDED_MEDIA.heroBride,
        sortOrder: 2,
      },
      {
        title: 'Monsoon Lawachhara Fine Art — Digital Download',
        titleBn: 'বর্ষার লাউয়াছড়া ফাইন আর্ট — ডিজিটাল ডাউনলোড',
        slug: 'monsoon-lawachhara-fine-art-digital',
        description:
          'Instant full-resolution collector digital edition captured beneath the golden sunbeams of Lawachhara rainforest. Licensed for personal large-format wall printing and displays.',
        productType: 'digital_download',
        priceBdt: 1800,
        priceUsd: 18,
        variants: [
          { label: '4K Print-Ready High-Res File', priceDeltaBdt: 0 },
          { label: 'Studio Master Collector Edition', priceDeltaBdt: 1200 },
        ],
        stockQty: null,
        imageUrl: SEEDED_MEDIA.outdoorForest,
        sortOrder: 3,
      },
      {
        title: 'Heirloom Velvet Wedding Album Box',
        titleBn: 'হেইরলুম ভেলভেট ওয়েডিং অ্যালবাম বক্স',
        slug: 'heirloom-velvet-wedding-album-box',
        description:
          'Bespoke black velvet presentation box with gold foil embossing, housing a layflat Italian-paper wedding photobook crafted by PK Photography print artisans.',
        productType: 'album_box',
        priceBdt: 14500,
        priceUsd: 135,
        variants: [
          { label: '12x18" Classic (40 Pages)', priceDeltaBdt: 0 },
          { label: '12x36" Luxury Layflat (60 Pages)', priceDeltaBdt: 5500 },
        ],
        stockQty: 15,
        imageUrl: SEEDED_MEDIA.heroMandap,
        sortOrder: 4,
      },
    ];

    for (const p of seededProducts) {
      await db.execute(
        `INSERT INTO store_products
          (media_item_id, title, title_bn, slug, description, product_type, price_bdt, price_usd, variants_json, stock_qty, image_url, is_active, sort_order)
         VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          p.title,
          p.titleBn,
          p.slug,
          p.description,
          p.productType,
          p.priceBdt,
          p.priceUsd,
          JSON.stringify(p.variants),
          p.stockQty,
          p.imageUrl,
          p.sortOrder,
        ]
      );
    }
  }

  // 12. Seed Sample Welcome Coupon
  const existingCoupon = await db.queryOne<{ id: number }>(
    'SELECT id FROM coupons WHERE code = ? LIMIT 1',
    ['PKWELCOME10']
  );
  if (!existingCoupon) {
    await db.execute(
      `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_bdt, max_uses, used_count, starts_at, expires_at, is_active)
       VALUES (?, ?, 'percent', 10, 1000, 500, 0, NULL, NULL, 1)`,
      ['PKWELCOME10', 'Welcome 10% off on PK Photography Store prints & digital editions']
    );
  }

  // 13. Seed 5 Payment Gateways (SSLCommerz, bKash, Nagad, Stripe, PayPal)
  const existingGw = await db.queryOne<{ id: number }>(
    'SELECT id FROM payment_gateway_settings LIMIT 1'
  );
  if (!existingGw) {
    const gateways = [
      { key: 'sslcommerz', name: 'SSLCommerz (Cards, Mobile Banking & NetBanking)' },
      { key: 'bkash', name: 'bKash Payment' },
      { key: 'nagad', name: 'Nagad Payment' },
      { key: 'stripe', name: 'Stripe (International Credit / Debit Card)' },
      { key: 'paypal', name: 'PayPal (International Express)' },
    ];
    for (const gw of gateways) {
      await db.execute(
        `INSERT INTO payment_gateway_settings (gateway_key, display_name, is_enabled, is_sandbox)
         VALUES (?, ?, 1, 1)`,
        [gw.key, gw.name]
      );
    }
  }

  // 14. Seed Phase 6 Site Settings defaults
  const defaultSettings: Array<[string, string]> = [
    ['brand_name', 'PK Photography'],
    ['brand_name_bn', 'পিকে ফটোগ্রাফি'],
    ['phone', '01617-666229'],
    ['email', 'pkphotography666229@gmail.com'],
    ['address', 'College Road, 3rd Floor — opposite Sreemangal Thana Masjid, Sreemangal, Moulvibazar 3210, Bangladesh'],
    ['facebook_url', 'https://www.facebook.com/pkphotography2016/'],
    ['instagram_url', 'https://www.instagram.com/pkphotographybd/'],
    ['linkedin_url', ''],
    ['flickr_url', ''],
    ['whatsapp_url', ''],
    ['youtube_url', 'https://www.youtube.com/@pkphotography-qg1mp'],
    ['whatsapp_number', '8801617666229'],
    ['logo_url', ''],
    ['favicon_url', ''],
    ['right_click_protection', 'false'],
    ['download_protection', 'false'],
    [
      'robots_txt',
      'User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\nSitemap: /sitemap.xml\nSitemap: /image-sitemap.xml\n',
    ],
    ['ga4_measurement_id', ''],
    ['meta_pixel_id', ''],
    ['gsc_verification_code', ''],
    ['custom_header_scripts', ''],
    ['custom_footer_scripts', ''],
    ['email_notifications_enabled', 'true'],
    [
      'whatsapp_alert_template',
      'Hello from PK Photography (পিকে ফটোগ্রাফি)! Regarding: {{title}} — {{message}}',
    ],
  ];

  // Upgrade older placeholder contact/social values once if still unchanged
  const legacySettingUpgrades: Array<[string, string, string]> = [
    ['phone', '+880 1617-666229', '01617-666229'],
    ['email', 'hello@pkphotography.com', 'pkphotography666229@gmail.com'],
    [
      'address',
      'Sreemangal, Moulvibazar, Sylhet Division, Bangladesh',
      'College Road, 3rd Floor — opposite Sreemangal Thana Masjid, Sreemangal, Moulvibazar 3210, Bangladesh',
    ],
    ['facebook_url', 'https://www.facebook.com/pkphotography.bd', 'https://www.facebook.com/pkphotography2016/'],
    ['instagram_url', 'https://www.instagram.com/pkphotography.bd', 'https://www.instagram.com/pkphotographybd/'],
    ['youtube_url', 'https://www.youtube.com/@pkphotographybd', 'https://www.youtube.com/@pkphotography-qg1mp'],
  ];

  for (const [key, oldVal, newVal] of legacySettingUpgrades) {
    await db.execute(
      'UPDATE site_settings SET setting_value = ? WHERE setting_key = ? AND setting_value = ?',
      [newVal, key, oldVal]
    );
  }

  for (const [key, value] of defaultSettings) {
    const existing = await db.queryOne<{ id: number }>(
      'SELECT id FROM site_settings WHERE setting_key = ? LIMIT 1',
      [key]
    );
    if (!existing) {
      await db.execute(
        'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)',
        [key, value]
      );
    }
  }

  // One-time WhatsApp URL seed from existing site phone/whatsapp_number (never resurrects if admin later blanks it)
  const whatsappSeedDone = await db.queryOne<{ id: number }>(
    'SELECT id FROM site_settings WHERE setting_key = ? LIMIT 1',
    ['social_whatsapp_seed_v1_done']
  );
  if (!whatsappSeedDone) {
    const currentWaRow = await db.queryOne<{ setting_value: string }>(
      'SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1',
      ['whatsapp_url']
    );
    if (!currentWaRow || !String(currentWaRow.setting_value || '').trim()) {
      const waNumRow = await db.queryOne<{ setting_value: string }>(
        'SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1',
        ['whatsapp_number']
      );
      const phoneRow = await db.queryOne<{ setting_value: string }>(
        'SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1',
        ['phone']
      );
      const rawPhone = String(waNumRow?.setting_value || phoneRow?.setting_value || '').trim();
      let digits = rawPhone.replace(/[^\d]/g, '');
      if (digits.startsWith('01') && digits.length === 11) {
        digits = `88${digits}`;
      }
      if (digits.length >= 7) {
        const waUrl = `https://wa.me/${digits}`;
        if (currentWaRow) {
          await db.execute(
            'UPDATE site_settings SET setting_value = ? WHERE setting_key = ?',
            [waUrl, 'whatsapp_url']
          );
        } else {
          await db.execute(
            'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)',
            ['whatsapp_url', waUrl]
          );
        }
      }
    }
    await db.execute(
      'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)',
      ['social_whatsapp_seed_v1_done', 'true']
    );
  }

  // 15. Seed Phase 6 Default SEO Meta Records
  const defaultSeoPages = [
    {
      path: '/',
      title: 'PK Photography (পিকে ফটোগ্রাফি) — Luxury Wedding Photography & Cinematography',
      description:
        'Premier Bangladeshi wedding photography and 4K cinematography studio based in Sreemangal, Sylhet. Others capture images, we capture emotions.',
      ogImage: SEEDED_MEDIA.heroBride,
    },
    {
      path: '/about',
      title: 'About PK Photography — Our Founders, Craft & Sreemangal Heritage',
      description:
        'Meet the founders and artistic storytellers behind PK Photography in Sreemangal, capturing heartfelt Bengali weddings across Bangladesh.',
      ogImage: SEEDED_MEDIA.portraitCouple,
    },
    {
      path: '/packages',
      title: 'Wedding & Outdoor Photography Packages — PK Photography Bangladesh',
      description:
        'Explore transparent BDT wedding, Gaye Holud, reception, and Sreemangal pre/post-wedding outdoor photography & cinematography packages.',
      ogImage: SEEDED_MEDIA.heroMandap,
    },
    {
      path: '/portfolio',
      title: 'Wedding Photography Portfolio & Stories — PK Photography',
      description:
        'Browse real Bengali wedding stories, Gaye Holud celebrations, and Sreemangal tea garden couple sessions documented by PK Photography.',
      ogImage: SEEDED_MEDIA.sreemangalTea,
    },
    {
      path: '/stories',
      title: 'Featured Wedding Stories & Couple Monographs — PK Photography',
      description:
        'Browse real Bengali wedding stories, Gaye Holud celebrations, and Sreemangal tea garden couple sessions documented by PK Photography.',
      ogImage: SEEDED_MEDIA.sreemangalTea,
    },
    {
      path: '/store',
      title: 'Fine Art Print & Digital Store — PK Photography',
      description:
        'Order museum-grade framed prints, gallery canvases, heirloom velvet wedding album boxes, and instant high-resolution digital art.',
      ogImage: SEEDED_MEDIA.outdoorForest,
    },
    {
      path: '/journal',
      title: 'Wedding Photography Journal & Sreemangal Guides — PK Photography',
      description:
        'Bilingual Bengali and English wedding planning guides, Sreemangal pre-wedding location tips, and cinematography insights from PK Photography.',
      ogImage: SEEDED_MEDIA.sreemangalTea,
    },
    {
      path: '/why-us',
      title: 'Why Choose PK Photography — Wedding FAQs & Studio Promise',
      description:
        'Discover why couples across Sylhet, Dhaka, and Sreemangal trust PK Photography for timeless wedding photography, delivery timelines, and FAQs.',
      ogImage: SEEDED_MEDIA.heroBride,
    },
    {
      path: '/book',
      title: 'Book Your Wedding Date — PK Photography Sreemangal',
      description:
        'Check live wedding date availability, customize add-ons, and reserve PK Photography for your upcoming celebration in Bangladesh.',
      ogImage: SEEDED_MEDIA.heroMandap,
    },
    {
      path: '/career',
      title: 'Careers at PK Photography — Join Our Sreemangal Creative Studio',
      description:
        'Apply to join PK Photography as a wedding photographer, cinematographer, colorist, or album designer in Sreemangal & Sylhet.',
      ogImage: SEEDED_MEDIA.outdoorForest,
    },
  ];

  for (const item of defaultSeoPages) {
    const exists = await db.queryOne<{ id: number }>(
      'SELECT id FROM seo_meta WHERE page_path = ? LIMIT 1',
      [item.path]
    );
    if (!exists) {
      await db.execute(
        `INSERT INTO seo_meta
          (page_path, meta_title, meta_description, og_title, og_description, og_image_url, twitter_card_type)
         VALUES (?, ?, ?, ?, ?, ?, 'summary_large_image')`,
        [item.path, item.title, item.description, item.title, item.description, item.ogImage]
      );
    }
  }
  await db.execute('DELETE FROM seo_meta WHERE page_path = ?', ['/services']);

  // 16. Seed Phase 6 Bilingual Journal Articles (2 curated posts)
  const existingPost = await db.queryOne<{ id: number }>('SELECT id FROM blog_posts LIMIT 1');
  if (!existingPost) {
    const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const seededPosts = [
      {
        title: 'Sreemangal Pre-Wedding Shoot Guide: Tea Estates, Mist & Golden Hour',
        titleBn: 'শ্রীমঙ্গলে প্রি-ওয়েডিং শুট গাইড: চা-বাগান, কুয়াশা ও গোল্ডেন আওয়ার',
        slug: 'sreemangal-pre-wedding-shoot-guide',
        excerpt:
          'Plan an unforgettable outdoor couple session in the tea capital of Bangladesh—from Finlay Tea Estate sunrise trails to Lawachara rainforest sunbeams.',
        contentHtml: `
<p>Nestled in the emerald hills of Moulvibazar, <strong>Sreemangal</strong> offers Bangladesh’s most poetic backdrop for pre-wedding and post-wedding storytelling. Between dawn mist drifting over rolling tea gardens and shafts of afternoon light piercing the Lawachara canopy, every hour writes a distinct mood.</p>
<h2>১. সেরা সময় ও আলোর পরিকল্পনা (Best Light &amp; Timing)</h2>
<p>চা-বাগানের সোনালি সকাল ধরতে ভোর ৫:৩০ থেকে ৮:৩০ পর্যন্ত সময়টি সবচেয়ে আদর্শ। এই সময়ে হালকা কুয়াশা ও নরম সূর্যরশ্মি প্রতিটি ফ্রেমে সিনেম্যাটিক গভীরতা আনে। বিকেলের গোল্ডেন আওয়ারে (৩:৩০ – ৫:১৫) লাউয়াছড়া বা রিসোর্ট লনে উষ্ণ টোন পাওয়া যায়।</p>
<h2>2. Curated Wardrobe &amp; Color Palette</h2>
<ul>
  <li><strong>Emerald Tea Gardens:</strong> Ivory, champagne gold, deep crimson Banarasi, or pastel rose stand out effortlessly against deep green foliage.</li>
  <li><strong>Lawachara Rainforest Canopy:</strong> Warm mustard, heirloom maroon, or classic black-and-gold silhouettes create dramatic editorial contrast.</li>
</ul>
<blockquote>“Others capture images, we capture emotions — let the unhurried calm of Sreemangal slow your wedding week into timeless art.”</blockquote>
<h2>3. Permits, Comfort &amp; Studio Logistics</h2>
<p>Our Sreemangal studio coordinates estate permissions, comfortable transport between locations, and portable reflector/strobe lighting so you can focus purely on each other while we document every glance in 4K and high-resolution stills.</p>
        `.trim(),
        coverImageUrl: SEEDED_MEDIA.sreemangalTea,
        authorName: 'Bijoy Pk Joy',
        tags: ['Sreemangal', 'Pre-Wedding', 'Outdoor Guide', 'বাংলা'],
        metaTitle: 'Sreemangal Pre-Wedding Shoot Guide — PK Photography Bangladesh',
        metaDescription:
          'Complete Bengali & English guide to planning a luxury pre-wedding shoot in Sreemangal tea gardens and Lawachara rainforest with PK Photography.',
        ogImageUrl: SEEDED_MEDIA.sreemangalTea,
        viewCount: 42,
      },
      {
        title: 'How to Choose Your Wedding Photography & Cinematography Package',
        titleBn: 'আপনার বিবাহের ফটোগ্রাফি ও সিনেমাটোগ্রাফি প্যাকেজ কীভাবে বাছাই করবেন',
        slug: 'how-to-choose-wedding-cinematography-package',
        excerpt:
          'A practical checklist for Bangladeshi couples comparing crew size, multi-day Gaye Holud & Reception coverage, 4K cinema deliverables, and heirloom photobooks.',
        contentHtml: `
<p>Selecting the right wedding photography and cinematography team is one of the few wedding decisions whose value grows every decade. Before comparing BDT package prices, start with how your celebrations unfold across days and guest counts.</p>
<h2>১. ইভেন্ট সংখ্যা ও অতিথি অনুপাত (Event Days &amp; Crew Ratio)</h2>
<p>গায়ে হলুদ, মূল বিবাহ (সনাতন বা মুসলিম নিকাহ) এবং বৌভাত/রিসেপশনে অতিথি সংখ্যা ৩০০-এর বেশি হলে অন্তত ২ জন ফটোগ্রাফার ও ২ জন সিনেমাটোগ্রাফার থাকা জরুরি—যাতে একদিকে ক্যান্ডিড আবেগ এবং অন্যদিকে পরিবার ও মঞ্চের নিখুঁত ফ্রেম একই সাথে ধারণ করা যায়।</p>
<h2>2. What Truly Separates a Luxury Package</h2>
<ul>
  <li><strong>Dual-System Backup &amp; Color Science:</strong> Dual-slot cameras, calibrated prime lenses, and consistent skin-tone grading across candlelit venues.</li>
  <li><strong>Sound-Driven 4K Wedding Cinema:</strong> Recording live vows, blessings, and ambient music elevates a highlight film into an heirloom documentary.</li>
  <li><strong>Tactile Archival Prints:</strong> Ensure your package includes a handcrafted layflat leather or velvet photobook so your memories live beyond screens.</li>
</ul>
<h2>3. Booking Early for Peak Winter Season</h2>
<p>In Sylhet, Sreemangal, and Dhaka, peak November–February wedding dates often book 4 to 8 months in advance. Use our live availability calendar on the <strong>Book Us</strong> page to lock your date with transparent pricing and custom add-ons like drone coverage or same-day edits.</p>
        `.trim(),
        coverImageUrl: SEEDED_MEDIA.heroMandap,
        authorName: 'PK Photography Editorial',
        tags: ['Wedding Planning', 'Cinematography', 'Packages', 'বাংলা'],
        metaTitle: 'How to Choose Your Wedding Photography & Cinematography Package — PK Photography',
        metaDescription:
          'Learn how Bangladeshi couples choose the right wedding photography crew size, 4K cinematography deliverables, and BDT package tiers.',
        ogImageUrl: SEEDED_MEDIA.heroMandap,
        viewCount: 31,
      },
    ];

    for (const post of seededPosts) {
      await db.execute(
        `INSERT INTO blog_posts
          (title, title_bn, slug, excerpt, content_html, cover_image_url, author_name, tags_json, meta_title, meta_description, og_image_url, is_published, published_at, view_count, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [
          post.title,
          post.titleBn,
          post.slug,
          post.excerpt,
          post.contentHtml,
          post.coverImageUrl,
          post.authorName,
          JSON.stringify(post.tags),
          post.metaTitle,
          post.metaDescription,
          post.ogImageUrl,
          nowIso,
          post.viewCount,
          nowIso,
        ]
      );
    }
  }

  // 17. One-Time Seed for Team & Founding Members (NEVER resurrects deleted members)
  const teamSeedDone = await db.queryOne<{ id: number }>(
    'SELECT id FROM site_settings WHERE setting_key = ? LIMIT 1',
    ['team_seed_v1_done']
  );

  if (!teamSeedDone) {
    const existingTeam = await db.queryOne<{ id: number }>(
      'SELECT id FROM team_members LIMIT 1'
    );
    if (!existingTeam) {
      const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const defaultFounders = [
        {
          name: 'Bijoy Pk Joy',
          role: 'Co-Founder',
          groupType: 'founder',
          photoUrl: SEEDED_MEDIA.portraitCouple,
          facebookUrl: 'https://www.facebook.com/bijoy.pk.joy.2024',
          instagramUrl: null,
          bio: 'Co-Founder of PK Photography, leading wedding photography and visual storytelling since 2016.',
          sortOrder: 1,
        },
        {
          name: 'Bikash Pk Hridam',
          role: 'Director',
          groupType: 'founder',
          photoUrl: SEEDED_MEDIA.outdoorForest,
          facebookUrl: 'https://www.facebook.com/bikash.pkhridam',
          instagramUrl: null,
          bio: 'Director of PK Photography, crafting cinematic wedding films and visual direction.',
          sortOrder: 2,
        },
      ];

      for (const founder of defaultFounders) {
        await db.execute(
          `INSERT INTO team_members
            (name, role, group_type, photo_url, facebook_url, instagram_url, bio, sort_order, is_active, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          [
            founder.name,
            founder.role,
            founder.groupType,
            founder.photoUrl,
            founder.facebookUrl,
            founder.instagramUrl,
            founder.bio,
            founder.sortOrder,
            nowIso,
          ]
        );
      }
    }

    await db.execute(
      'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)',
      ['team_seed_v1_done', 'true']
    );
  }

  // 18. One-Time Seed for Dynamic Package Subcategory Tabs (NEVER resurrects deleted tabs)
  const packageTabsSeedDone = await db.queryOne<{ id: number }>(
    'SELECT id FROM site_settings WHERE setting_key = ? LIMIT 1',
    ['package_tabs_seed_v1_done']
  );

  if (!packageTabsSeedDone) {
    const existingTab = await db.queryOne<{ id: number }>(
      'SELECT id FROM package_tabs LIMIT 1'
    );
    if (!existingTab) {
      const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
      // Preserve exact outdoor sub_category string from seeded packages so existing packages remain linked
      const existingOutdoorPkg = await db.queryOne<{ sub_category: string }>(
        "SELECT sub_category FROM packages WHERE category = 'outdoor' AND is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1"
      );
      const defaultOutdoorTabName =
        existingOutdoorPkg?.sub_category?.trim() || 'প্রি ওয়েডিং / পোস্ট ওয়েডিং';

      const defaultTabs = [
        { category: 'wedding', name: 'Premium', slug: 'premium', sortOrder: 1 },
        { category: 'wedding', name: 'Sonaton', slug: 'sonaton', sortOrder: 2 },
        { category: 'wedding', name: 'Muslim', slug: 'muslim', sortOrder: 3 },
        { category: 'outdoor', name: defaultOutdoorTabName, slug: 'pre-post-wedding', sortOrder: 1 },
      ];

      for (const tab of defaultTabs) {
        await db.execute(
          `INSERT INTO package_tabs (category, name, slug, sort_order, is_active, updated_at)
           VALUES (?, ?, ?, ?, 1, ?)`,
          [tab.category, tab.name, tab.slug, tab.sortOrder, nowIso]
        );
      }

      // Also include any custom sub_category values already present in packages for wedding/outdoor
      const existingPkgSubs = await db.query<{ category: string; sub_category: string }>(
        "SELECT DISTINCT category, sub_category FROM packages WHERE category IN ('wedding', 'outdoor')"
      );
      let extraIdx = 10;
      for (const row of existingPkgSubs) {
        const cat = String(row.category || '');
        const subName = String(row.sub_category || '').trim();
        if (!subName) continue;
        const already = await db.queryOne<{ id: number }>(
          'SELECT id FROM package_tabs WHERE category = ? AND name = ? LIMIT 1',
          [cat, subName]
        );
        if (!already) {
          extraIdx += 1;
          const asciiSlug =
            subName
              .toLowerCase()
              .replace(/[^a-z0-9\s-]/g, '')
              .replace(/\s+/g, '-')
              .replace(/-+/g, '-')
              .replace(/^-|-$/g, '') || `tab-${extraIdx}`;
          await db.execute(
            `INSERT INTO package_tabs (category, name, slug, sort_order, is_active, updated_at)
             VALUES (?, ?, ?, ?, 1, ?)`,
            [cat, subName, `${asciiSlug}-${extraIdx}`, extraIdx, nowIso]
          );
        }
      }
    }

    await db.execute(
      'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)',
      ['package_tabs_seed_v1_done', 'true']
    );
  }

  // 19. Seed Phase 3A Content Blocks (idempotent per block_key — never overwrites admin edits)
  const defaultContentBlocks: Array<{
    key: string;
    page: string;
    section: string;
    label: string;
    valueEn: string;
    valueBn: string;
    type: 'text' | 'textarea' | 'image' | 'video' | 'audio' | 'url';
    sortOrder: number;
  }> = [
    // Announcement (optional top notice — hidden when blank)
    {
      key: 'announcement.text',
      page: 'announcement',
      section: 'banner',
      label: 'Site Announcement Banner Text (leave blank to hide)',
      valueEn: '',
      valueBn: '',
      type: 'text',
      sortOrder: 1,
    },
    {
      key: 'announcement.url',
      page: 'announcement',
      section: 'banner',
      label: 'Site Announcement Link URL (optional)',
      valueEn: '',
      valueBn: '',
      type: 'url',
      sortOrder: 2,
    },

    // Home page
    {
      key: 'home.hero.eyebrow',
      page: 'home',
      section: 'hero',
      label: 'Hero Eyebrow Text',
      valueEn: 'Wedding Photography & Cinematography · Bangladesh',
      valueBn: 'ওয়েডিং ফটোগ্রাফি ও সিনেমাটোগ্রাফি · বাংলাদেশ',
      type: 'text',
      sortOrder: 10,
    },
    {
      key: 'home.hero.headline',
      page: 'home',
      section: 'hero',
      label: 'Hero Main Headline',
      valueEn: 'Others Capture Images, We Capture Emotions',
      valueBn: 'অন্যরা ছবি তোলে, আমরা আবেগ ধরে রাখি',
      type: 'text',
      sortOrder: 11,
    },
    {
      key: 'home.hero.subtext',
      page: 'home',
      section: 'hero',
      label: 'Hero Subtext',
      valueEn: 'Timeless wedding photography and 4K cinematography from Sreemangal across all of Bangladesh.',
      valueBn: 'শ্রীমঙ্গল থেকে সারা বাংলাদেশে চিরন্তন ওয়েডিং ফটোগ্রাফি ও ৪কে সিনেমাটোগ্রাফি।',
      type: 'textarea',
      sortOrder: 12,
    },
    {
      key: 'home.hero.cta_label',
      page: 'home',
      section: 'hero',
      label: 'Hero CTA Button Label',
      valueEn: 'Book Your Date',
      valueBn: 'তারিখ বুক করুন',
      type: 'text',
      sortOrder: 13,
    },
    {
      key: 'home.hero.cta_url',
      page: 'home',
      section: 'hero',
      label: 'Hero CTA Link URL',
      valueEn: '/book',
      valueBn: '/book',
      type: 'url',
      sortOrder: 14,
    },
    {
      key: 'home.intro.eyebrow',
      page: 'home',
      section: 'intro',
      label: 'Home Intro Eyebrow',
      valueEn: 'PK Photography · পিকে ফটোগ্রাফি',
      valueBn: 'পিকে ফটোগ্রাফি · PK Photography',
      type: 'text',
      sortOrder: 20,
    },
    {
      key: 'home.intro.title',
      page: 'home',
      section: 'intro',
      label: 'Home Intro Brand Title',
      valueEn: 'PK Photography',
      valueBn: 'পিকে ফটোগ্রাফি',
      type: 'text',
      sortOrder: 21,
    },
    {
      key: 'home.intro.tagline',
      page: 'home',
      section: 'intro',
      label: 'Home Intro Tagline',
      valueEn: 'Others Capture Images, We Capture Emotions',
      valueBn: 'অন্যরা ছবি তোলে, আমরা আবেগ ধরে রাখি',
      type: 'text',
      sortOrder: 22,
    },
    {
      key: 'home.intro.body',
      page: 'home',
      section: 'intro',
      label: 'Home Intro / About Teaser Copy',
      valueEn:
        'PK Photography is a wedding photography and cinematography studio based in Sreemangal, Moulvibazar — founded in 2016 by Bijoy Pk Joy and Bikash Pk Hridam. Over 500 couples across Sylhet, Dhaka, and Bangladesh have trusted us to document their weddings, Gaye Holud celebrations, and pre-wedding portraits with honesty, warmth, and timeless artistry.',
      valueBn:
        'পিকে ফটোগ্রাফি (PK Photography) — ২০১৬ সালে শ্রীমঙ্গলে যাত্রা শুরু করা একটি পেশাদার ওয়েডিং ফটোগ্রাফি ও সিনেমাটোগ্রাফি স্টুডিও। বিবাহ, গায়ে হলুদ, বৌভাত ও প্রি-ওয়েডিংয়ের প্রতিটি আবেগঘন মুহূর্তকে যত্ন ও শিল্পমানের সাথে ধরে রাখাই আমাদের লক্ষ্য।',
      type: 'textarea',
      sortOrder: 23,
    },
    {
      key: 'home.featured.heading',
      page: 'home',
      section: 'featured',
      label: 'Featured Stories Section Heading',
      valueEn: 'FEATURED STORIES',
      valueBn: 'ফিচার্ড স্টোরি',
      type: 'text',
      sortOrder: 30,
    },
    {
      key: 'home.featured.subtext',
      page: 'home',
      section: 'featured',
      label: 'Featured Stories Section Subtext',
      valueEn: 'A curated monograph of recent weddings, ceremonies, and portraits',
      valueBn: 'সাম্প্রতিক বিবাহ, গায়ে হলুদ ও যুগল পোর্ট্রেটের নির্বাচিত গল্প',
      type: 'text',
      sortOrder: 31,
    },
    {
      key: 'home.media.promo_image',
      page: 'home',
      section: 'media',
      label: 'Optional Studio Feature Image (leave blank to hide)',
      valueEn: '',
      valueBn: '',
      type: 'image',
      sortOrder: 32,
    },
    {
      key: 'home.media.showreel_video',
      page: 'home',
      section: 'media',
      label: 'Optional Studio Showreel Video (MP4/WebM or URL)',
      valueEn: '',
      valueBn: '',
      type: 'video',
      sortOrder: 33,
    },
    {
      key: 'home.media.ambient_audio',
      page: 'home',
      section: 'media',
      label: 'Optional Studio Audio Track (MP3/WAV or URL)',
      valueEn: '',
      valueBn: '',
      type: 'audio',
      sortOrder: 34,
    },

    // About page
    {
      key: 'about.page.title',
      page: 'about',
      section: 'header',
      label: 'About Page Heading',
      valueEn: 'About Us',
      valueBn: 'আমাদের সম্পর্কে',
      type: 'text',
      sortOrder: 40,
    },
    {
      key: 'about.welcome.heading',
      page: 'about',
      section: 'story',
      label: 'About Welcome Heading',
      valueEn: 'পিকে ফটোগ্রাফি (PK Photography)-এ স্বাগতম!',
      valueBn: 'পিকে ফটোগ্রাফি (PK Photography)-এ স্বাগতম!',
      type: 'text',
      sortOrder: 41,
    },
    {
      key: 'about.story.body',
      page: 'about',
      section: 'story',
      label: 'About Studio Story (separate paragraphs with blank lines)',
      valueEn:
        'একটি ছবি হাজারো শব্দের চেয়ে বেশি কিছু বলে। আমাদের জীবনের সবচেয়ে সুন্দর ও আবেগঘন মুহূর্তগুলো যেন কখনোই সময়ের গহ্বরে হারিয়ে না যায়, সেই ভাবনা থেকেই ২০১৬ সালে চায়ের দেশ শ্রীমঙ্গলে যাত্রা শুরু করে ‘পিকে ফটোগ্রাফি’।\n\nসহ-প্রতিষ্ঠাতা বিজয় পিকে জয় (Bijoy Pk Joy) এবং পরিচালক বিকাশ পিকে হৃদম (Bikash Pk Hridam)-এর হাত ধরে আমাদের এই সৃজনশীল পথচলা শুরু হয়। গত এক দশকে আমরা শত শত দম্পতির জীবনের সবচেয়ে বিশেষ দিনগুলোর সাক্ষী হয়েছি। আমাদের মূল মন্ত্র হলো— “Others Capture Images, We Capture Emotions”। আমরা কেবল ক্যামেরায় ছবি তুলি না; আমরা ফ্রেমবন্দী করি আপনার আনন্দাশ্রু, হাসি আর ভালোবাসার গল্পগুলো।\n\nবিবাহ (Wedding), গায়ে হলুদ, বৌভাত, প্রি-ওয়েডিং এবং পোস্ট-ওয়েডিং ফটোগ্রাফি ও সিনেমাটোগ্রাফিতে আমাদের রয়েছে এক ঝাঁক দক্ষ ও সৃজনশীল কর্মী। আধুনিক প্রযুক্তি এবং শৈল্পিক দৃষ্টিভঙ্গির সমন্বয়ে আমরা প্রতিটি ইভেন্টকে করে তুলি অবিস্মরণীয়।\n\nশ্রীমঙ্গলের কলেজ রোডে (থানা মসজিদের বিপরীতে ৪র্থ তলায়) আমাদের স্টুডিও অবস্থিত হলেও আমরা সিলেটসহ বাংলাদেশের যেকোনো প্রান্তে আপনার স্বপ্নগুলোকে বাস্তবে রূপ দিতে প্রস্তুত। আপনার জীবনের সবচেয়ে সুন্দর অধ্যায়টিকে চিরস্মরণীয় করে রাখতে পিকে ফটোগ্রাফির ওপর ভরসা রাখতে পারেন।\n\nআমাদের সাথে যোগাযোগ করুন এবং আপনার বিশেষ দিনটির গল্প বলার দায়িত্ব আমাদের হাতে তুলে দিন।',
      valueBn:
        'একটি ছবি হাজারো শব্দের চেয়ে বেশি কিছু বলে। আমাদের জীবনের সবচেয়ে সুন্দর ও আবেগঘন মুহূর্তগুলো যেন কখনোই সময়ের গহ্বরে হারিয়ে না যায়, সেই ভাবনা থেকেই ২০১৬ সালে চায়ের দেশ শ্রীমঙ্গলে যাত্রা শুরু করে ‘পিকে ফটোগ্রাফি’।\n\nসহ-প্রতিষ্ঠাতা বিজয় পিকে জয় (Bijoy Pk Joy) এবং পরিচালক বিকাশ পিকে হৃদম (Bikash Pk Hridam)-এর হাত ধরে আমাদের এই সৃজনশীল পথচলা শুরু হয়। গত এক দশকে আমরা শত শত দম্পতির জীবনের সবচেয়ে বিশেষ দিনগুলোর সাক্ষী হয়েছি। আমাদের মূল মন্ত্র হলো— “Others Capture Images, We Capture Emotions”। আমরা কেবল ক্যামেরায় ছবি তুলি না; আমরা ফ্রেমবন্দী করি আপনার আনন্দাশ্রু, হাসি আর ভালোবাসার গল্পগুলো।\n\nবিবাহ (Wedding), গায়ে হলুদ, বৌভাত, প্রি-ওয়েডিং এবং পোস্ট-ওয়েডিং ফটোগ্রাফি ও সিনেমাটোগ্রাফিতে আমাদের রয়েছে এক ঝাঁক দক্ষ ও সৃজনশীল কর্মী। আধুনিক প্রযুক্তি এবং শৈল্পিক দৃষ্টিভঙ্গির সমন্বয়ে আমরা প্রতিটি ইভেন্টকে করে তুলি অবিস্মরণীয়।\n\nশ্রীমঙ্গলের কলেজ রোডে (থানা মসজিদের বিপরীতে ৪র্থ তলায়) আমাদের স্টুডিও অবস্থিত হলেও আমরা সিলেটসহ বাংলাদেশের যেকোনো প্রান্তে আপনার স্বপ্নগুলোকে বাস্তবে রূপ দিতে প্রস্তুত। আপনার জীবনের সবচেয়ে সুন্দর অধ্যায়টিকে চিরস্মরণীয় করে রাখতে পিকে ফটোগ্রাফির ওপর ভরসা রাখতে পারেন।\n\nআমাদের সাথে যোগাযোগ করুন এবং আপনার বিশেষ দিনটির গল্প বলার দায়িত্ব আমাদের হাতে তুলে দিন।',
      type: 'textarea',
      sortOrder: 42,
    },
    {
      key: 'about.tagline',
      page: 'about',
      section: 'story',
      label: 'About Quote / Tagline',
      valueEn: 'Others Capture Images, We Capture Emotions',
      valueBn: 'অন্যরা ছবি তোলে, আমরা আবেগ ধরে রাখি',
      type: 'text',
      sortOrder: 43,
    },
    {
      key: 'about.meta',
      page: 'about',
      section: 'story',
      label: 'About Studio Heritage Line',
      valueEn: 'Est. 2016 · Sreemangal, Moulvibazar · +880 1617-666229',
      valueBn: 'প্রতিষ্ঠিত ২০১৬ · শ্রীমঙ্গল, মৌলভীবাজার · +880 1617-666229',
      type: 'text',
      sortOrder: 44,
    },
    {
      key: 'about.founders.heading',
      page: 'about',
      section: 'team',
      label: 'Founders Section Heading',
      valueEn: 'Co-Founder & Director',
      valueBn: 'সহ-প্রতিষ্ঠাতা ও পরিচালক',
      type: 'text',
      sortOrder: 45,
    },
    {
      key: 'about.founders.subtext',
      page: 'about',
      section: 'team',
      label: 'Founders Section Subtext',
      valueEn: 'The visionaries behind PK Photography since 2016',
      valueBn: '২০১৬ সাল থেকে পিকে ফটোগ্রাফির পথপ্রদর্শক',
      type: 'text',
      sortOrder: 46,
    },
    {
      key: 'about.team.heading',
      page: 'about',
      section: 'team',
      label: 'Team Members Section Heading',
      valueEn: 'Team Members',
      valueBn: 'আমাদের টিম',
      type: 'text',
      sortOrder: 47,
    },
    {
      key: 'about.team.subtext',
      page: 'about',
      section: 'team',
      label: 'Team Members Section Subtext',
      valueEn: 'The photographers, cinematographers & storytellers of PK Photography',
      valueBn: 'পিকে ফটোগ্রাফির ফটোগ্রাফার, সিনেমাটোগ্রাফার ও স্টোরিটেলার',
      type: 'text',
      sortOrder: 48,
    },
    {
      key: 'about.career.heading',
      page: 'about',
      section: 'career',
      label: 'Join Our Team Callout Heading',
      valueEn: 'Join Our Team',
      valueBn: 'আমাদের টিমে যোগ দিন',
      type: 'text',
      sortOrder: 49,
    },
    {
      key: 'about.career.cta_label',
      page: 'about',
      section: 'career',
      label: 'Join Our Team Button Label',
      valueEn: 'Career',
      valueBn: 'ক্যারিয়ার',
      type: 'text',
      sortOrder: 50,
    },

    // Why Us page
    {
      key: 'why_us.page.title',
      page: 'why-us',
      section: 'header',
      label: 'Why Us Page Heading',
      valueEn: 'WHY US',
      valueBn: 'কেন আমরাই সেরা',
      type: 'text',
      sortOrder: 60,
    },
    {
      key: 'why_us.page.intro',
      page: 'why-us',
      section: 'header',
      label: 'Why Us Intro Paragraph',
      valueEn:
        'We are PK Photography — a dedicated team of wedding photographers and cinematographers in Sreemangal, Bangladesh. Below are honest answers to the questions couples and families ask us most before booking.',
      valueBn:
        'আমরা পিকে ফটোগ্রাফি — শ্রীমঙ্গল, বাংলাদেশের নিবেদিতপ্রাণ ওয়েডিং ফটোগ্রাফি ও সিনেমাটোগ্রাফি টিম। বুকিংয়ের আগে দম্পতি ও পরিবারগুলোর সবচেয়ে বেশি জিজ্ঞাসিত প্রশ্নের উত্তর নিচে দেওয়া হলো।',
      type: 'textarea',
      sortOrder: 61,
    },

    // Packages page
    {
      key: 'packages.page.title',
      page: 'packages',
      section: 'header',
      label: 'Packages Main Heading',
      valueEn: 'FIND THE RIGHT PLAN',
      valueBn: 'সঠিক প্যাকেজ বেছে নিন',
      type: 'text',
      sortOrder: 70,
    },
    {
      key: 'packages.page.intro',
      page: 'packages',
      section: 'header',
      label: 'Packages Main Intro Text',
      valueEn:
        'Transparent Bangladeshi wedding photography, cinematography, and outdoor portrait packages crafted for every scale of celebration.',
      valueBn: 'প্রতিটি বিবাহ, গায়ে হলুদ ও আউটডোর ফটোশুটের জন্য স্বচ্ছ ও সম্পূর্ণ প্যাকেজ।',
      type: 'textarea',
      sortOrder: 71,
    },
    {
      key: 'packages.wedding.title',
      page: 'packages',
      section: 'wedding',
      label: 'Wedding Packages Heading',
      valueEn: 'Wedding Packages',
      valueBn: 'ওয়েডিং প্যাকেজ',
      type: 'text',
      sortOrder: 72,
    },
    {
      key: 'packages.wedding.intro',
      page: 'packages',
      section: 'wedding',
      label: 'Wedding Packages Intro',
      valueEn:
        'Select a category below to explore complete photography and cinematography plans for your wedding celebrations.',
      valueBn: 'আপনার বিবাহের অনুষ্ঠানের জন্য সম্পূর্ণ ফটোগ্রাফি ও সিনেমাটোগ্রাফি প্যাকেজ দেখতে নিচে ক্যাটাগরি নির্বাচন করুন।',
      type: 'textarea',
      sortOrder: 73,
    },
    {
      key: 'packages.outdoor.title',
      page: 'packages',
      section: 'outdoor',
      label: 'Outdoor Packages Heading',
      valueEn: 'Outdoor',
      valueBn: 'আউটডোর',
      type: 'text',
      sortOrder: 74,
    },
    {
      key: 'packages.outdoor.intro',
      page: 'packages',
      section: 'outdoor',
      label: 'Outdoor Packages Intro',
      valueEn:
        'Curated pre-wedding, post-wedding, and couple outdoor portrait sessions in Sreemangal and across Bangladesh.',
      valueBn: 'শ্রীমঙ্গল ও সারা বাংলাদেশে প্রি-ওয়েডিং, পোস্ট-ওয়েডিং এবং আউটডোর যুগল সেশন।',
      type: 'textarea',
      sortOrder: 75,
    },
    {
      key: 'packages.terms.heading',
      page: 'packages',
      section: 'terms',
      label: 'Package Terms & Conditions Heading',
      valueEn: 'Terms & Conditions',
      valueBn: 'শর্তাবলী',
      type: 'text',
      sortOrder: 76,
    },
    {
      key: 'packages.terms.body',
      page: 'packages',
      section: 'terms',
      label: 'Package Terms & Conditions (one bullet per line)',
      valueEn: [
        '50% advance payment is required to lock your event date(s). Dates are confirmed only upon advance receipt.',
        '25% payment is due on the main event day, and the remaining 25% upon final delivery.',
        'For events outside Sreemangal / Moulvibazar, transport, accommodation, and meals for the crew are arranged or reimbursed by the client.',
        'Edited photos are delivered within 30–45 working days and cinematic films within 45–60 working days from the final event date.',
        'Raw/unprocessed files are archived securely for 6 months after delivery; please back up your delivered drives promptly.',
        'PK Photography retains artistic copyright for portfolio, exhibition, and social showcase unless an NDA/privacy clause is agreed in advance.',
        'Extra hours beyond package coverage or additional photographers/cinematographers can be added on request.',
        'Advance payments are non-refundable in case of cancellation, but dates may be rescheduled once subject to availability.',
      ].join('\n'),
      valueBn: [
        'তারিখ কনফার্ম করতে ৫০% অগ্রিম পেমেন্ট প্রয়োজন। অগ্রিম প্রাপ্তির পরই তারিখ চূড়ান্ত হয়।',
        'মূল ইভেন্টের দিন ২৫% এবং চূড়ান্ত ডেলিভারির সময় বাকি ২৫% পরিশোধ করতে হবে।',
        'শ্রীমঙ্গল/মৌলভীবাজারের বাইরের ইভেন্টে টিমের যাতায়াত, থাকা ও খাওয়ার ব্যবস্থা ক্লায়েন্টের।',
        'ইভেন্ট শেষে ৩০–৪৫ কর্মদিবসের মধ্যে এডিটেড ছবি এবং ৪৫–৬০ কর্মদিবসের মধ্যে সিনেমাটিক ভিডিও ডেলিভারি করা হয়।',
        'ডেলিভারির পর ৬ মাস পর্যন্ত ব্যাকআপ সংরক্ষণ করা হয়; অনুগ্রহ করে আপনার ড্রাইভ নিরাপদে সংরক্ষণ করুন।',
        'আগে থেকে গোপনীয়তা চুক্তি না থাকলে পোর্টফোলিও ও প্রদর্শনীর স্বত্ব পিকে ফটোগ্রাফির থাকবে।',
        'প্যাকেজের নির্ধারিত সময়ের বেশি কভারেজ বা অতিরিক্ত টিম সদস্য চাহিদা অনুযায়ী যোগ করা যাবে।',
        'বুকিং বাতিল হলে অগ্রিম ফেরতযোগ্য নয়, তবে প্রাপ্যতা সাপেক্ষে একবার তারিখ পরিবর্তন করা যাবে।',
      ].join('\n'),
      type: 'textarea',
      sortOrder: 77,
    },

    // Book page
    {
      key: 'book.page.title',
      page: 'book',
      section: 'header',
      label: 'Booking Page Heading',
      valueEn: 'BOOK US',
      valueBn: 'বুক করুন',
      type: 'text',
      sortOrder: 80,
    },
    {
      key: 'book.page.intro',
      page: 'book',
      section: 'header',
      label: 'Booking Page Intro Text',
      valueEn:
        'Select your wedding or shoot dates, review transparent package pricing, and request a booking confirmation directly from our Sreemangal studio.',
      valueBn:
        'আপনার বিবাহ বা ফটোশুটের তারিখ নির্বাচন করুন, স্বচ্ছ প্যাকেজ মূল্য দেখুন এবং সরাসরি আমাদের শ্রীমঙ্গল স্টুডিও থেকে বুকিং নিশ্চিত করুন।',
      type: 'textarea',
      sortOrder: 81,
    },
    {
      key: 'book.tab.booking',
      page: 'book',
      section: 'tabs',
      label: 'Book Date Tab Label',
      valueEn: 'Book a Date',
      valueBn: 'তারিখ বুক করুন',
      type: 'text',
      sortOrder: 82,
    },
    {
      key: 'book.tab.quote',
      page: 'book',
      section: 'tabs',
      label: 'Custom Quote Tab Label',
      valueEn: 'Request Custom Quote',
      valueBn: 'কাস্টম কোটেশন',
      type: 'text',
      sortOrder: 83,
    },

    // Portfolio / Stories page
    {
      key: 'portfolio.page.eyebrow',
      page: 'portfolio',
      section: 'header',
      label: 'Portfolio Page Eyebrow',
      valueEn: 'PK PHOTOGRAPHY PORTFOLIO',
      valueBn: 'পিকে ফটোগ্রাফি পোর্টফোলিও',
      type: 'text',
      sortOrder: 90,
    },
    {
      key: 'portfolio.page.title',
      page: 'portfolio',
      section: 'header',
      label: 'Portfolio Page Heading',
      valueEn: 'Stories',
      valueBn: 'গল্পসমূহ',
      type: 'text',
      sortOrder: 91,
    },
    {
      key: 'portfolio.page.intro',
      page: 'portfolio',
      section: 'header',
      label: 'Portfolio Page Intro',
      valueEn:
        'Explore our curated wedding monographs, Gaye Holud celebrations, and Sreemangal couple sessions. Select any story below to open its full gallery.',
      valueBn:
        'আমাদের নির্বাচিত ওয়েডিং স্টোরি, গায়ে হলুদ এবং শ্রীমঙ্গলের যুগল ফটোশুট দেখুন। সম্পূর্ণ গ্যালারি দেখতে যেকোনো গল্পে ক্লিক করুন।',
      type: 'textarea',
      sortOrder: 92,
    },
    {
      key: 'portfolio.page.cta_label',
      page: 'portfolio',
      section: 'header',
      label: 'Portfolio CTA Button Label',
      valueEn: 'Book Your Date',
      valueBn: 'তারিখ বুক করুন',
      type: 'text',
      sortOrder: 93,
    },
    {
      key: 'portfolio.section.heading',
      page: 'portfolio',
      section: 'grid',
      label: 'Portfolio Grid Heading',
      valueEn: 'CURATED STORIES',
      valueBn: 'নির্বাচিত গল্পসমূহ',
      type: 'text',
      sortOrder: 94,
    },

    // Career page
    {
      key: 'career.page.title',
      page: 'career',
      section: 'header',
      label: 'Career Page Heading',
      valueEn: 'CAREER',
      valueBn: 'ক্যারিয়ার',
      type: 'text',
      sortOrder: 100,
    },
    {
      key: 'career.page.intro',
      page: 'career',
      section: 'header',
      label: 'Career Page Intro Text',
      valueEn:
        'We are always looking for passionate photographers, cinematographers, editors, and visual storytellers who care deeply about emotion and craft.',
      valueBn:
        'আমরা সবসময় আবেগ ও শিল্পমানকে ভালোবাসা ফটোগ্রাফার, সিনেমাটোগ্রাফার, এডিটর ও স্টোরিটেলারদের খুঁজছি।',
      type: 'textarea',
      sortOrder: 101,
    },
    {
      key: 'career.form.heading',
      page: 'career',
      section: 'form',
      label: 'Career Application Form Heading',
      valueEn: 'JOIN US',
      valueBn: 'যোগ দিন',
      type: 'text',
      sortOrder: 102,
    },

    // Contact info
    {
      key: 'contact.office.heading',
      page: 'contact',
      section: 'office',
      label: 'Office Section Heading',
      valueEn: 'PK Photography Office',
      valueBn: 'পিকে ফটোগ্রাফি অফিস',
      type: 'text',
      sortOrder: 110,
    },
    {
      key: 'contact.phone',
      page: 'contact',
      section: 'office',
      label: 'Studio Phone Number',
      valueEn: '01617-666229',
      valueBn: '০১৬১৭-৬৬৬২২৯',
      type: 'text',
      sortOrder: 111,
    },
    {
      key: 'contact.email',
      page: 'contact',
      section: 'office',
      label: 'Studio Email Address',
      valueEn: 'pkphotography666229@gmail.com',
      valueBn: 'pkphotography666229@gmail.com',
      type: 'text',
      sortOrder: 112,
    },
    {
      key: 'contact.address',
      page: 'contact',
      section: 'office',
      label: 'Studio Address',
      valueEn:
        'College Road, 3rd Floor — opposite Sreemangal Thana Masjid, Sreemangal, Moulvibazar 3210, Bangladesh',
      valueBn: 'কলেজ রোড (৪র্থ তলা), শ্রীমঙ্গল থানা মসজিদের বিপরীতে, শ্রীমঙ্গল, মৌলভীবাজার ৩২১০',
      type: 'textarea',
      sortOrder: 113,
    },
    {
      key: 'contact.hours',
      page: 'contact',
      section: 'office',
      label: 'Studio Opening Hours',
      valueEn: 'Daily: 10:00 AM – 9:00 PM',
      valueBn: 'প্রতিদিন সকাল ১০টা – রাত ৯টা',
      type: 'text',
      sortOrder: 114,
    },
    {
      key: 'contact.maps_url',
      page: 'contact',
      section: 'office',
      label: 'Google Maps Directions URL',
      valueEn:
        'https://www.google.com/maps/search/?api=1&query=Sreemangal+Thana+Masjid+College+Road+Sreemangal+Bangladesh',
      valueBn:
        'https://www.google.com/maps/search/?api=1&query=Sreemangal+Thana+Masjid+College+Road+Sreemangal+Bangladesh',
      type: 'url',
      sortOrder: 115,
    },

    // Footer
    {
      key: 'footer.tagline',
      page: 'footer',
      section: 'footer',
      label: 'Footer Tagline',
      valueEn: 'Others Capture Images, We Capture Emotions',
      valueBn: 'অন্যরা ছবি তোলে, আমরা আবেগ ধরে রাখি',
      type: 'text',
      sortOrder: 120,
    },
    {
      key: 'footer.copyright',
      page: 'footer',
      section: 'footer',
      label: 'Footer Copyright Text',
      valueEn: '© 2016 - 2026 PK Photography · All rights reserved',
      valueBn: '© ২০১৬ - ২০২৬ পিকে ফটোগ্রাফি · সর্বস্বত্ব সংরক্ষিত',
      type: 'text',
      sortOrder: 121,
    },
  ];

  for (const blk of defaultContentBlocks) {
    const exists = await db.queryOne<{ id: number }>(
      'SELECT id FROM content_blocks WHERE block_key = ? LIMIT 1',
      [blk.key]
    );
    if (!exists) {
      await db.execute(
        `INSERT INTO content_blocks
          (block_key, page, section, label, value_en, value_bn, block_type, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [blk.key, blk.page, blk.section, blk.label, blk.valueEn, blk.valueBn, blk.type, blk.sortOrder]
      );
    }
  }

  // 20. One-Time Seed for Live-Synced FAQs (never resurrects deleted FAQs)
  const faqSeedDone = await db.queryOne<{ id: number }>(
    'SELECT id FROM site_settings WHERE setting_key = ? LIMIT 1',
    ['faq_items_seed_v1_done']
  );

  if (!faqSeedDone) {
    const existingFaq = await db.queryOne<{ id: number }>('SELECT id FROM faq_items LIMIT 1');
    if (!existingFaq) {
      const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const seededFaqs: Array<{
        qEn: string;
        qBn: string;
        aEn: string;
        aBn: string;
      }> = [
        {
          qEn: 'How long has PK Photography been photographing weddings?',
          qBn: 'পিকে ফটোগ্রাফি কত বছর ধরে ওয়েডিং ফটোগ্রাফি করছে?',
          aEn: 'PK Photography was founded in 2016 in Sreemangal, Moulvibazar by Bijoy Pk Joy and Bikash Pk Hridam. For a decade we have photographed hundreds of weddings across Sreemangal, Sylhet, Dhaka and all over Bangladesh — always guided by our motto: Others Capture Images, We Capture Emotions.',
          aBn: '২০১৬ সালে মৌলভীবাজারের শ্রীমঙ্গলে বিজয় পিকে জয় এবং বিকাশ পিকে হৃদমের হাত ধরে পিকে ফটোগ্রাফির যাত্রা শুরু হয়। গত এক দশকে আমরা শ্রীমঙ্গল, সিলেট, ঢাকা এবং সারা বাংলাদেশে শত শত বিবাহের আবেগঘন মুহূর্ত ফ্রেমবন্দী করেছি।',
        },
        {
          qEn: 'How would you describe your photography and cinematography style?',
          qBn: 'আপনাদের ফটোগ্রাফি ও সিনেমাটোগ্রাফির ধরন কেমন?',
          aEn: 'Timeless, emotional and cinematic. We focus on genuine laughter, quiet tears, family warmth and unscripted Bengali wedding rituals rather than stiff, overly staged poses. Every frame is color-graded so it still feels honest and refined twenty years from now.',
          aBn: 'আমাদের কাজের ধরন চিরন্তন, আবেগঘন ও সিনেমাটিক। কৃত্রিম পোজের বদলে আমরা সত্যিকারের হাসি, আনন্দাশ্রু, পারিবারিক উষ্ণতা এবং বাঙালি বিয়ের স্বাভাবিক আবেগগুলোকে নিখুঁত কালার গ্রেডিংয়ের মাধ্যমে ফুটিয়ে তুলি।',
        },
        {
          qEn: 'Do you cover both Hindu (Sonaton) and Muslim weddings?',
          qBn: 'আপনারা কি সনাতন এবং মুসলিম উভয় ধরনের বিবাহ কভার করেন?',
          aEn: 'Yes. We have dedicated experience documenting both Sonaton ceremonies (Ashirbaad, Gaye Holud, Adhibas, Biye, Boubhat) and Muslim weddings (Gaye Holud, Akhd, Walima, Reception), as well as Christian ceremonies, engagements, birthdays and cultural celebrations.',
          aBn: 'হ্যাঁ। সনাতন বিয়ের আশীর্বাদ, গায়ে হলুদ, অধিবাস, বিবাহ, বৌভাত এবং মুসলিম বিয়ের গায়ে হলুদ, আকদ, ওয়ালিমা ও রিসেপশন—সব ধরনের অনুষ্ঠানই আমরা সমান দক্ষতার সাথে কভার করি।',
        },
        {
          qEn: 'Where are you based, and do you travel outside Sreemangal?',
          qBn: 'আপনাদের স্টুডিও কোথায় এবং শ্রীমঙ্গলের বাইরে কি কাজ করেন?',
          aEn: 'Our studio is on College Road (3rd Floor, opposite Sreemangal Thana Masjid), Sreemangal, Moulvibazar. We regularly travel to Sylhet, Moulvibazar, Habiganj, Sunamganj, Dhaka, Chattogram and anywhere across Bangladesh for weddings and destination shoots.',
          aBn: 'আমাদের স্টুডিও শ্রীমঙ্গলের কলেজ রোডে (থানা মসজিদের বিপরীতে ৪র্থ তলায়)। আমরা নিয়মিত সিলেট, মৌলভীবাজার, হবিগঞ্জ, সুনামগঞ্জ, ঢাকা, চট্টগ্রামসহ বাংলাদেশের যেকোনো প্রান্তে কাজ করি।',
        },
        {
          qEn: 'How much do you charge for wedding and outdoor packages?',
          qBn: 'আপনাদের ওয়েডিং এবং আউটডোর প্যাকেজের মূল্য কত?',
          aEn: 'Our wedding photography and cinematography packages start from {{packages:wedding:min_price}} and go up to {{packages:wedding:max_price}} (for example, our flagship Luxury Diamond multi-event plan is {{package:premium-luxury-diamond:price}}). Outdoor pre-wedding and post-wedding couple sessions range from {{packages:outdoor:min_price}} to {{packages:outdoor:max_price}}. You can view every package and its complete deliverables on our Packages page, or call us at {{site:phone}} for a tailored quote.',
          aBn: 'আমাদের ওয়েডিং ফটোগ্রাফি ও সিনেমাটোগ্রাফি প্যাকেজ {{packages:wedding:min_price}} থেকে শুরু হয়ে {{packages:wedding:max_price}} পর্যন্ত (যেমন আমাদের লাক্সারি ডায়মন্ড প্যাকেজ {{package:premium-luxury-diamond:price}})। প্রি-ওয়েডিং ও পোস্ট-ওয়েডিং আউটডোর সেশন {{packages:outdoor:min_price}} থেকে {{packages:outdoor:max_price}}। বিস্তারিত দেখতে প্যাকেজ পেজ ভিজিট করুন অথবা কল করুন {{site:phone}} নম্বরে।',
        },
        {
          qEn: 'Can we customize a package if our wedding has multiple days or custom needs?',
          qBn: 'একাধিক দিনের অনুষ্ঠান বা বিশেষ চাহিদা অনুযায়ী কি প্যাকেজ কাস্টমাইজ করা যাবে?',
          aEn: 'Absolutely. While our Premium, Sonaton, Muslim and Outdoor tiers cover most weddings, we are happy to tailor team size, cinematography hours, drone coverage, album pages or multi-day schedules to fit your celebration.',
          aBn: 'অবশ্যই। আমাদের প্রিমিয়াম, সনাতন, মুসলিম ও আউটডোর প্যাকেজের পাশাপাশি আপনার অনুষ্ঠানের দিনসংখ্যা, টিম সদস্য, ড্রোন কভারেজ বা অ্যালবামের চাহিদা অনুযায়ী প্যাকেজ কাস্টমাইজ করে নিতে পারবেন।',
        },
        {
          qEn: 'How far in advance should we book PK Photography?',
          qBn: 'অনুষ্ঠানের কতদিন আগে বুকিং করা উচিত?',
          aEn: 'Peak wedding season in Bangladesh (November through March) fills up quickly — often 3 to 6 months ahead. We recommend securing your dates as soon as your venue and calendar are finalized so our core team is guaranteed for you.',
          aBn: 'বাংলাদেশের পিক ওয়েডিং মৌসুমে (নভেম্বর থেকে মার্চ) তারিখ দ্রুত বুক হয়ে যায়। তাই ভেন্যু ও তারিখ চূড়ান্ত হওয়ার সাথে সাথেই ৩ থেকে ৬ মাস আগে বুকিং নিশ্চিত করার পরামর্শ দিই।',
        },
        {
          qEn: 'How do we confirm a booking and what is the payment schedule?',
          qBn: 'বুকিং কীভাবে নিশ্চিত করব এবং পেমেন্টের নিয়ম কী?',
          aEn: 'A 50% booking advance locks your event dates on our calendar. 25% is payable on the main event day, and the remaining 25% upon final delivery of your edited photos, films and printed albums.',
          aBn: 'তারিখ চূড়ান্ত করতে ৫০% অগ্রিম বুকিং পেমেন্ট করতে হয়। মূল ইভেন্টের দিন ২৫% এবং চূড়ান্ত ছবি, ভিডিও ও অ্যালবাম ডেলিভারির সময় বাকি ২৫% পরিশোধ করতে হয়।',
        },
        {
          qEn: 'How long does it take to receive our edited photos and wedding films?',
          qBn: 'এডিটেড ছবি এবং ওয়েডিং ফিল্ম পেতে কতদিন সময় লাগে?',
          aEn: 'Every photograph and frame of footage is hand-culled and individually color-graded in-house — never rushed. Edited photographs are typically delivered within 30–45 working days and cinematic films within 45–60 working days after your final event.',
          aBn: 'প্রতিটি ছবি ও ফুটেজ আমাদের নিজস্ব স্টুডিওতে যত্নসহকারে এডিট ও কালার গ্রেড করা হয়। সাধারণত শেষ ইভেন্টের ৩০–৪৫ কর্মদিবসের মধ্যে ছবি এবং ৪৫–৬০ কর্মদিবসের মধ্যে সিনেমাটিক ভিডিও ডেলিভারি করা হয়।',
        },
        {
          qEn: 'How many photographers and cinematographers will cover our event?',
          qBn: 'আমাদের অনুষ্ঠানে কতজন ফটোগ্রাফার ও সিনেমাটোগ্রাফার থাকবেন?',
          aEn: 'Depending on the package you select, anywhere from 2 photographers for an intimate shoot up to 4 photographers (including Chief & Senior Photographers) and 2 cinematographers for grand multi-day weddings.',
          aBn: 'আপনার নির্বাচিত প্যাকেজ অনুযায়ী ঘরোয়া অনুষ্ঠানের জন্য ২ জন থেকে শুরু করে বড় মাল্টি-ডে বিবাহের জন্য চিফ ও সিনিয়র ফটোগ্রাফারসহ ৪ জন ফটোগ্রাফার এবং ২ জন সিনেমাটোগ্রাফার থাকেন।',
        },
        {
          qEn: 'Do you shoot pre-wedding and post-wedding outdoor sessions in Sreemangal?',
          qBn: 'আপনারা কি শ্রীমঙ্গলে প্রি-ওয়েডিং ও পোস্ট-ওয়েডিং আউটডোর শুট করেন?',
          aEn: 'Yes — Sreemangal is our home! We know the best sunrise mist spots in the tea gardens, quiet forest trails, resort locations and golden-hour light windows, and we offer dedicated Outdoor Photography & Cinematography packages.',
          aBn: 'হ্যাঁ—শ্রীমঙ্গলই আমাদের শহর! চা-বাগানের সকালের কুয়াশা, সবুজ বনপথ এবং রিসোর্টের সেরা গোল্ডেন-আওয়ার লোকেশনগুলোতে আমরা বিশেষ আউটডোর ফটোগ্রাফি ও সিনেমাটোগ্রাফি সেশন করে থাকি।',
        },
        {
          qEn: 'What equipment and backup systems do you use?',
          qBn: 'আপনারা কী ধরনের ক্যামেরা ও ব্যাকআপ সিস্টেম ব্যবহার করেন?',
          aEn: 'We shoot on professional full-frame mirrorless and cinema bodies with fast prime lenses, gimbals, wireless audio recorders and controlled lighting. Dual-card cameras and multi-drive studio backups protect your memories from the moment the shutter clicks.',
          aBn: 'আমরা প্রফেশনাল ফুল-ফ্রেম মিররলেস ও সিনেমা ক্যামেরা, প্রাইম লেন্স, গিম্বল ও স্টুডিও লাইটিং ব্যবহার করি। ডুয়াল-কার্ড রেকর্ডিং এবং মাল্টি-ড্রাইভ ব্যাকআপ আপনার স্মৃতিকে সম্পূর্ণ সুরক্ষিত রাখে।',
        },
        {
          qEn: 'Are prints and handmade photo albums included?',
          qBn: 'প্যাকেজের সাথে কি প্রিন্ট ও ফটো অ্যালবাম থাকে?',
          aEn: 'Yes. All our wedding packages include high-resolution Matte Prints in 4R/5R sizes plus 12L enlargements, and our Premium and higher tiers include handcrafted 12"×36" Story Books (20 to 30 sheets) designed in-house.',
          aBn: 'হ্যাঁ। আমাদের সব ওয়েডিং প্যাকেজেই ৪আর/৫আর ম্যাট প্রিন্ট ও ১২এল এনলার্জমেন্ট থাকে এবং প্রিমিয়াম ও উচ্চতর প্যাকেজে নিজস্ব ডিজাইনের ১২"×৩৬" স্টোরি বুক অ্যালবাম অন্তর্ভুক্ত থাকে।',
        },
        {
          qEn: 'What happens if there are travel or accommodation expenses outside Sreemangal?',
          qBn: 'শ্রীমঙ্গলের বাইরে ইভেন্ট হলে টিমের যাতায়াত ও থাকার ব্যবস্থা কীভাবে হয়?',
          aEn: 'For events outside Sreemangal and Moulvibazar town, transport, accommodation and meals for our crew are either arranged directly by the host family or added transparently at actual cost on your invoice.',
          aBn: 'শ্রীমঙ্গল ও মৌলভীবাজার শহরের বাইরের ইভেন্টে টিমের যাতায়াত, থাকা ও খাবারের ব্যবস্থা আয়োজক পরিবার করে থাকেন অথবা প্রকৃত খরচের ভিত্তিতে ইনভয়েসে স্বচ্ছভাবে যুক্ত হয়।',
        },
        {
          qEn: 'Can we meet your team at the studio before booking?',
          qBn: 'বুকিং করার আগে কি স্টুডিওতে এসে টিমের সাথে কথা বলা যাবে?',
          aEn: 'We love meeting couples and families in person! Visit our office on College Road, 3rd Floor (opposite Sreemangal Thana Masjid) or call {{site:phone}} to schedule a studio visit or video consultation.',
          aBn: 'অবশ্যই! আমাদের শ্রীমঙ্গলের কলেজ রোড অফিসে (থানা মসজিদের বিপরীতে ৪র্থ তলা) এসে সরাসরি কথা বলুন অথবা {{site:phone}} নম্বরে কল করে অ্যাপয়েন্টমেন্ট বা ভিডিও মিটিং ঠিক করুন।',
        },
        {
          qEn: 'What if our wedding date has to be rescheduled?',
          qBn: 'কোনো কারণে বিয়ের তারিখ পরিবর্তন করতে হলে কী হবে?',
          aEn: 'We understand that family schedules can change. While booking advances are non-refundable upon cancellation, we gladly reschedule your booking once to a new mutually available date with prior notice.',
          aBn: 'পারিবারিক প্রয়োজনে তারিখ পরিবর্তনের বিষয়টি আমরা গুরুত্ব দিয়ে দেখি। বুকিং বাতিল হলে অগ্রিম ফেরতযোগ্য না হলেও, পূর্ব নোটিশ সাপেক্ষে উভয়ের সুবিধাজনক নতুন তারিখে একবার রিশিডিউল করা যায়।',
        },
      ];

      let sortIdx = 1;
      for (const f of seededFaqs) {
        await db.execute(
          `INSERT INTO faq_items (question_en, question_bn, answer_en, answer_bn, sort_order, is_active, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, ?)`,
          [f.qEn, f.qBn, f.aEn, f.aBn, sortIdx++, nowIso]
        );
      }
    }

    await db.execute(
      'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)',
      ['faq_items_seed_v1_done', 'true']
    );
  }
}

export async function getDb(): Promise<DbClient> {
  if (activeDb && initialized) {
    return activeDb;
  }

  let mysqlConfig: MysqlConnectionConfig | null = null;
  try {
    mysqlConfig = resolveMysqlConfig();
  } catch (err) {
    console.error('[PK Photography DB] Invalid MySQL DATABASE_URL, falling back to SQLite:', err);
  }

  if (mysqlConfig) {
    try {
      activeDb = await createMysqlClient(mysqlConfig);
      console.log(
        `[PK Photography DB] Connected to MySQL via ${mysqlConfig.source} (${mysqlConfig.host}:${mysqlConfig.port}/${mysqlConfig.database})`
      );
    } catch (err) {
      console.error('[PK Photography DB] MySQL connection failed, falling back to SQLite:', err);
      activeDb = createSqliteClient();
    }
  } else {
    activeDb = createSqliteClient();
    console.log('[PK Photography DB] Running in local SQLite mode (data/pkphotography.db)');
  }

  await runMigrations(activeDb);
  await seedInitialData(activeDb);
  initialized = true;
  return activeDb;
}
