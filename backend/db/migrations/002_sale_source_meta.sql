-- =============================================================================
-- 002_sale_source_meta.sql
-- Kolom metadata untuk menjaga ketertelusuran transaksi seed demo:
--   source_reference = nomor asal dataset (mis. TRX-202611-001),
--   source_dataset   = penanda asal (mis. 'warung-bang-jack-demo').
-- Tidak mengubah kontrak API. Hanya kolom internal.
-- =============================================================================

BEGIN;

ALTER TABLE sales ADD COLUMN source_reference text;
ALTER TABLE sales ADD COLUMN source_dataset   text;

CREATE INDEX sales_source_reference_idx ON sales (source_reference);

COMMIT;
