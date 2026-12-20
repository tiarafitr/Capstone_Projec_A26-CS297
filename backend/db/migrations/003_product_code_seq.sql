-- =============================================================================
-- 003_product_code_seq.sql
-- Penomoran kode produk baru: mulai BRG-0020 (4 digit) agar tidak menabrak
-- kode dataset BRG-001..BRG-019 yang dipertahankan apa adanya (1b-G).
-- Kode produk dataset tetap disimpan apa adanya; hanya PREFIX untuk barang baru.
-- =============================================================================

BEGIN;

-- Sequence mulai 20. next_product_code() menghasilkan 'BRG-0020', 'BRG-0021', ...
CREATE SEQUENCE IF NOT EXISTS product_code_seq START WITH 20 INCREMENT BY 1;

CREATE OR REPLACE FUNCTION next_product_code()
RETURNS text LANGUAGE sql VOLATILE AS $$
  SELECT 'BRG-' || lpad(nextval('product_code_seq')::text, 4, '0');
$$;

COMMIT;
