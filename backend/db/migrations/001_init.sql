-- =============================================================================
-- 001_init.sql — Skema awal POS Warung Bang Jack
-- Tim A26-CS297 · Capstone Asah 2026
--
-- Prinsip:
--  * Uang & jumlah = integer. Tidak ada float rupiah.
--  * Stok HANYA berubah lewat tabel stock_movements (trigger mengisi saldo).
--  * products.stock tidak boleh ditulis langsung (trigger penjaga).
--  * Stok tidak pernah negatif (trigger + CHECK).
--  * Buku besar append-only (tidak boleh UPDATE/DELETE).
--  * Semua tabel di schema public: RLS AKTIF TANPA POLICY.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- Ekstensi
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS citext;          -- username/email case-insensitive
CREATE EXTENSION IF NOT EXISTS pgcrypto;        -- gen_random_uuid()

-- ---------------------------------------------------------------------------
-- Helper: pembuat kunci normalisasi nama (huruf kecil, buang tanda baca,
-- rapikan spasi ganda). Dipakai untuk name_key & unit_key.
--   "KOPI kapal-api 25G"  ->  "kopi kapal api 25g"
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION normalize_name_key(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(
           regexp_replace(
             regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', ' ', 'g'),
             '\s+', ' ', 'g'
           )
         );
$$;

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name           text        NOT NULL,
  username            citext      NOT NULL UNIQUE,
  email               citext      UNIQUE,                       -- boleh null
  password_hash       text        NOT NULL,
  role                text        NOT NULL CHECK (role IN ('owner','keeper')),
  is_active           boolean     NOT NULL DEFAULT true,
  failed_login_count  integer     NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  locked_until        timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
CREATE TABLE categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  name_key    text        NOT NULL GENERATED ALWAYS AS (normalize_name_key(name)) STORED,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categories_name_key_unique UNIQUE (name_key)
);

-- ---------------------------------------------------------------------------
-- products
--   stock: saldo hasil hitung trigger. JANGAN ditulis langsung.
-- ---------------------------------------------------------------------------
CREATE TABLE products (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code         text        NOT NULL UNIQUE,            -- BRG-0001
  name         text        NOT NULL,
  name_key     text        NOT NULL GENERATED ALWAYS AS (normalize_name_key(name)) STORED,
  unit         text        NOT NULL,
  unit_key     text        NOT NULL GENERATED ALWAYS AS (normalize_name_key(unit)) STORED,
  category_id  uuid        REFERENCES categories(id) ON DELETE SET NULL,
  buy_price    integer     NOT NULL DEFAULT 0 CHECK (buy_price >= 0),
  sell_price   integer     NOT NULL CHECK (sell_price > 0),
  min_stock    integer     NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  stock        integer     NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_active    boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- Duplikat ditolak untuk barang AKTIF: (name_key, unit_key).
CREATE UNIQUE INDEX products_active_name_unit_uq
  ON products (name_key, unit_key)
  WHERE is_active;

CREATE INDEX products_category_idx ON products (category_id);

-- ---------------------------------------------------------------------------
-- product_aliases — nama seperti di struk pemasok -> barang.
--   Terisi otomatis dari koreksi penjaga.
-- ---------------------------------------------------------------------------
CREATE TABLE product_aliases (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid        NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  alias       text        NOT NULL,
  alias_key   text        NOT NULL GENERATED ALWAYS AS (normalize_name_key(alias)) STORED,
  created_by  uuid        REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_aliases_key_unique UNIQUE (alias_key)
);

-- ---------------------------------------------------------------------------
-- sale_counters — penomor transaksi per hari (buku).
-- ---------------------------------------------------------------------------
CREATE TABLE sale_counters (
  business_date  date    PRIMARY KEY,
  last_seq       integer NOT NULL DEFAULT 0 CHECK (last_seq >= 0)
);

-- ---------------------------------------------------------------------------
-- sales
-- ---------------------------------------------------------------------------
CREATE TABLE sales (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_number      text        NOT NULL UNIQUE,          -- TRX-YYYYMMDD-0001
  status           text        NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','completed','cancelled')),
  payment_method   text        NOT NULL
                     CHECK (payment_method IN ('cash','qris','dana')),
  total_amount     integer     NOT NULL CHECK (total_amount >= 0),
  total_cost       integer     NOT NULL CHECK (total_cost >= 0),
  amount_paid      integer     CHECK (amount_paid IS NULL OR amount_paid >= 0),
  change_amount    integer     CHECK (change_amount IS NULL OR change_amount >= 0),
  cashier_id       uuid        NOT NULL REFERENCES users(id),
  idempotency_key  text,
  business_date    date        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  completed_at     timestamptz,
  cancelled_at     timestamptz,
  cancel_reason    text,

  -- Transaksi completed WAJIB pembayaran lengkap & konsisten.
  CONSTRAINT sales_completed_ck CHECK (
    status <> 'completed' OR (
      payment_method IS NOT NULL
      AND amount_paid IS NOT NULL
      AND amount_paid >= total_amount
      AND change_amount = amount_paid - total_amount
      AND completed_at IS NOT NULL
    )
  )
);

-- Idempotency-Key unik per kasir (satu kunci = satu transaksi).
CREATE UNIQUE INDEX sales_idempotency_uq
  ON sales (cashier_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX sales_business_date_idx ON sales (business_date);
CREATE INDEX sales_cashier_idx ON sales (cashier_id);
CREATE INDEX sales_status_idx ON sales (status);

-- ---------------------------------------------------------------------------
-- sale_items — snapshot harga saat transaksi.
-- ---------------------------------------------------------------------------
CREATE TABLE sale_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id       uuid    NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id    uuid    NOT NULL REFERENCES products(id),
  product_name  text    NOT NULL,        -- snapshot
  unit          text    NOT NULL,        -- snapshot
  quantity      integer NOT NULL CHECK (quantity > 0),
  unit_price    integer NOT NULL CHECK (unit_price >= 0),   -- snapshot harga jual
  unit_cost     integer NOT NULL CHECK (unit_cost >= 0),    -- snapshot harga beli
  subtotal      integer NOT NULL CHECK (subtotal >= 0),
  CONSTRAINT sale_items_subtotal_ck CHECK (subtotal = quantity * unit_price)
);

CREATE INDEX sale_items_sale_idx ON sale_items (sale_id);
CREATE INDEX sale_items_product_idx ON sale_items (product_id);

-- ---------------------------------------------------------------------------
-- receipt_scans
-- ---------------------------------------------------------------------------
CREATE TABLE receipt_scans (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status               text        NOT NULL DEFAULT 'processing'
                         CHECK (status IN ('processing','failed','needs_review','confirmed','rejected')),
  uploaded_by          uuid        NOT NULL REFERENCES users(id),
  image_path           text        NOT NULL,
  image_mime           text        NOT NULL,
  image_size           integer     NOT NULL CHECK (image_size > 0),
  image_sha256         text        NOT NULL,
  supplier_name        text,
  receipt_number       text,
  receipt_date         date,
  content_fingerprint  text,
  duplicate_of         uuid        REFERENCES receipt_scans(id) ON DELETE SET NULL,
  duplicate_ack        boolean     NOT NULL DEFAULT false,   -- pemilik menyetujui dugaan ganda
  quality_flags        text[]      NOT NULL DEFAULT '{}',
  ai_raw               jsonb,                              -- SELALU disimpan (termasuk saat gagal)
  ai_duration_ms       integer,
  auto_applied         boolean     NOT NULL DEFAULT false,
  error_code           text,                                -- kode AI_* bila failed
  reject_reason        text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  confirmed_at         timestamptz,
  business_date        date        NOT NULL
);

-- Sidik berkas unik untuk scan yang masih "hidup" (bukan rejected/failed).
CREATE UNIQUE INDEX receipt_scans_image_sha256_uq
  ON receipt_scans (image_sha256)
  WHERE status IN ('processing','needs_review','confirmed');

CREATE INDEX receipt_scans_status_idx ON receipt_scans (status);
CREATE INDEX receipt_scans_fingerprint_idx ON receipt_scans (content_fingerprint);

-- ---------------------------------------------------------------------------
-- receipt_scan_items
-- ---------------------------------------------------------------------------
CREATE TABLE receipt_scan_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id       uuid    NOT NULL REFERENCES receipt_scans(id) ON DELETE CASCADE,
  line_no       integer NOT NULL CHECK (line_no > 0),
  raw_name      text,
  raw_quantity  text,
  raw_unit      text,
  quantity      integer CHECK (quantity IS NULL OR quantity > 0),
  product_id    uuid    REFERENCES products(id) ON DELETE SET NULL,
  status        text    NOT NULL DEFAULT 'needs_review'
                  CHECK (status IN ('matched','needs_review','unregistered','skipped')),
  issues        text[]  NOT NULL DEFAULT '{}',
  match_method  text,
  match_score   numeric(4,3),
  ai_confidence numeric(4,3),
  corrected     boolean NOT NULL DEFAULT false,
  corrected_by  uuid    REFERENCES users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT receipt_scan_items_scan_line_uq UNIQUE (scan_id, line_no)
);

CREATE INDEX receipt_scan_items_scan_idx ON receipt_scan_items (scan_id);
CREATE INDEX receipt_scan_items_product_idx ON receipt_scan_items (product_id);

-- ---------------------------------------------------------------------------
-- stock_movements — BUKU BESAR STOK (append-only)
--   Satu-satunya jalan mengubah stok. Unique index di bawah memastikan tiap
--   sumber hanya bergerak sekali.
-- ---------------------------------------------------------------------------
CREATE TABLE stock_movements (
  id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id            uuid        NOT NULL REFERENCES products(id),
  direction             text        NOT NULL CHECK (direction IN ('in','out')),
  reason                text        NOT NULL CHECK (reason IN (
                          'initial_stock','purchase_scan','purchase_manual',
                          'sale','adjustment_in','adjustment_out')),
  quantity              integer     NOT NULL CHECK (quantity > 0),
  stock_before          integer     NOT NULL,
  stock_after           integer     NOT NULL,
  sale_item_id          uuid        REFERENCES sale_items(id),
  receipt_scan_item_id  uuid        REFERENCES receipt_scan_items(id),
  batch_id              uuid,
  request_id            text,
  note                  text,
  created_by            uuid        REFERENCES users(id),
  business_date         date        NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),

  -- stock_before/after harus konsisten dengan arah (dijamin trigger, CHECK sebagai pengaman kedua).
  CONSTRAINT stock_movements_balance_ck CHECK (
    (direction = 'in'  AND stock_after = stock_before + quantity) OR
    (direction = 'out' AND stock_after = stock_before - quantity)
  ),
  CONSTRAINT stock_movements_after_nonneg_ck CHECK (stock_after >= 0)
);

-- Satu stok keluar per baris penjualan.
CREATE UNIQUE INDEX stock_movements_sale_item_uq
  ON stock_movements (sale_item_id) WHERE sale_item_id IS NOT NULL;

-- Satu stok masuk per baris struk.
CREATE UNIQUE INDEX stock_movements_receipt_item_uq
  ON stock_movements (receipt_scan_item_id) WHERE receipt_scan_item_id IS NOT NULL;

-- Satu stok awal per barang.
CREATE UNIQUE INDEX stock_movements_initial_uq
  ON stock_movements (product_id) WHERE reason = 'initial_stock';

-- Submit manual (request_id) tidak terhitung dua kali: per (batch, produk).
CREATE UNIQUE INDEX stock_movements_batch_product_uq
  ON stock_movements (batch_id, product_id) WHERE batch_id IS NOT NULL;

CREATE INDEX stock_movements_product_idx ON stock_movements (product_id);
CREATE INDEX stock_movements_created_idx ON stock_movements (created_at);
CREATE INDEX stock_movements_business_date_idx ON stock_movements (business_date);
CREATE INDEX stock_movements_request_idx ON stock_movements (request_id) WHERE request_id IS NOT NULL;

-- =============================================================================
-- TRIGGER: stock_movements_apply
--   Mengunci baris produk, mengisi stock_before/stock_after, memperbarui saldo.
--   Menolak bila hasil < 0. Saldo produk hanya bisa berubah lewat jalur ini
--   (lihat products_stock_guard di bawah, yang membaca penanda SET LOCAL ini).
-- =============================================================================
CREATE OR REPLACE FUNCTION stock_movements_apply()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_current integer;
BEGIN
  -- Kunci baris produk (satu per movement; pemanggil mengurutkan kunci agar bebas deadlock).
  SELECT stock INTO v_current
    FROM products
   WHERE id = NEW.product_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND: %', NEW.product_id
      USING ERRCODE = 'P0002';
  END IF;

  NEW.stock_before := v_current;

  IF NEW.direction = 'in' THEN
    NEW.stock_after := v_current + NEW.quantity;
  ELSE
    NEW.stock_after := v_current - NEW.quantity;
    IF NEW.stock_after < 0 THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK: stok tersisa %, diminta %', v_current, NEW.quantity
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- Izinkan perubahan saldo HANYA untuk update yang dipicu movement ini.
  PERFORM set_config('warung.allow_stock_write', 'on', true);
  BEGIN
    UPDATE products SET stock = NEW.stock_after, updated_at = now()
     WHERE id = NEW.product_id;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('warung.allow_stock_write', 'off', true);
    RAISE;
  END;

  RETURN NEW;
END;
$$;

CREATE TRIGGER stock_movements_apply_trg
  BEFORE INSERT ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION stock_movements_apply();

-- =============================================================================
-- TRIGGER: buku besar append-only (tolak UPDATE/DELETE)
-- =============================================================================
CREATE OR REPLACE FUNCTION stock_movements_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'STOCK_LEDGER_APPEND_ONLY: buku besar stok tidak boleh % diubah/dihapus', TG_OP
    USING ERRCODE = 'P0001';
END;
$$;

CREATE TRIGGER stock_movements_no_update_trg
  BEFORE UPDATE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION stock_movements_append_only();

CREATE TRIGGER stock_movements_no_delete_trg
  BEFORE DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION stock_movements_append_only();

-- =============================================================================
-- TRIGGER: larangan menulis products.stock langsung
--   Saldo hanya boleh berubah bila dipicu oleh insert stock_movements.
--   Caranya: selama trigger stock_movements_apply berjalan, sebuah penanda
--   lokal (SET LOCAL) dipasang; update stok hanya diizinkan saat penanda itu ada.
-- =============================================================================
CREATE OR REPLACE FUNCTION products_stock_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.stock IS DISTINCT FROM OLD.stock THEN
    IF current_setting('warung.allow_stock_write', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'STOCK_DIRECT_WRITE_FORBIDDEN: ubah stok lewat stock_movements'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER products_stock_guard_trg
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION products_stock_guard();

-- =============================================================================
-- Trigger updated_at umum
-- =============================================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_touch_trg      BEFORE UPDATE ON users      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER categories_touch_trg BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER products_touch_trg   BEFORE UPDATE ON products   FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER scans_touch_trg      BEFORE UPDATE ON receipt_scans      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER scan_items_touch_trg BEFORE UPDATE ON receipt_scan_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- VIEW: status stok (SATU definisi, dipakai view, daftar stok, dashboard, sales)
-- =============================================================================
CREATE OR REPLACE FUNCTION stock_status_of(p_stock integer, p_min integer)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
           WHEN p_stock = 0 THEN 'out_of_stock'
           WHEN p_stock <= p_min THEN 'low_stock'
           ELSE 'available'
         END;
$$;

CREATE OR REPLACE FUNCTION stock_status_label(p_status text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_status
           WHEN 'out_of_stock' THEN 'Habis'
           WHEN 'low_stock'   THEN 'Menipis'
           ELSE 'Tersedia'
         END;
$$;

CREATE OR REPLACE VIEW v_product_stock AS
SELECT
  p.id,
  p.code,
  p.name,
  p.name_key,
  p.unit,
  p.unit_key,
  p.category_id,
  p.buy_price,
  p.sell_price,
  p.min_stock,
  p.stock,
  p.is_active,
  stock_status_of(p.stock, p.min_stock)        AS stock_status,
  stock_status_label(stock_status_of(p.stock, p.min_stock)) AS stock_status_label
FROM products p;

-- View mismatch: saldo products.stock vs jumlah buku besar. Normalnya KOSONG.
CREATE OR REPLACE VIEW v_stock_mismatch AS
SELECT
  p.id AS product_id,
  p.code,
  p.name,
  p.stock AS stock_balance,
  COALESCE(SUM(CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END), 0) AS ledger_balance,
  p.stock - COALESCE(SUM(CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END), 0) AS diff
FROM products p
LEFT JOIN stock_movements m ON m.product_id = p.id
GROUP BY p.id, p.code, p.name, p.stock
HAVING p.stock <> COALESCE(SUM(CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END), 0);

-- =============================================================================
-- RLS: AKTIF di semua tabel public, TANPA POLICY.
--   Supabase REST (anon key) tertutup; backend `pg` terhubung sebagai pemilik
--   tabel sehingga tetap bisa akses.
-- =============================================================================
ALTER TABLE users               ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories          ENABLE ROW LEVEL SECURITY;
ALTER TABLE products            ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_aliases     ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_counters       ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales               ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items          ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipt_scans       ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipt_scan_items  ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements     ENABLE ROW LEVEL SECURITY;

COMMIT;
