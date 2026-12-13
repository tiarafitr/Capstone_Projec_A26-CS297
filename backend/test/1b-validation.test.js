import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { validateTransactionRow, readErrorCsv } from './helpers/fixtures.js';

// 1b-I: test_scenario_error.csv harus DITOLAK dengan kode error yang tepat.
// File tersebut dibaca apa adanya dari db/datasets (bukan dikarang).

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ERROR_CSV = path.resolve(__dirname, '../../db/datasets/test_scenario_error.csv');

describe('1b-I · validasi baris (test_scenario_error.csv)', () => {
  const rows = readErrorCsv(ERROR_CSV);
  const knownProductCodes = new Set([
    'BRG-001','BRG-002','BRG-003','BRG-004','BRG-007','BRG-008','BRG-009','BRG-010',
    'BRG-011','BRG-012','BRG-013','BRG-014','BRG-015','BRG-016','BRG-017','BRG-018','BRG-019',
  ]);

  it('CSV memuat 5 baris seperti dokumen', () => {
    expect(rows).toHaveLength(5);
  });

  it('Quantity -3 ditolak INVALID_QUANTITY', () => {
    const r = validateTransactionRow(rows[0], { knownProductCodes });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('INVALID_QUANTITY');
  });

  it('Quantity 0 ditolak INVALID_QUANTITY', () => {
    const r = validateTransactionRow(rows[1], { knownProductCodes });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('INVALID_QUANTITY');
  });

  it('Transaction_ID duplikat (baris ke-3) ditolak DUPLICATE_TRANSACTION_ID', () => {
    const seen = new Set();
    const r1 = validateTransactionRow(rows[1], { knownProductCodes, seenTransactionIds: seen });
    expect(r1.ok).toBe(false); // baris 2 sendiri sudah invalid (qty 0)
    seen.add(String(rows[1].Transaction_ID).trim());
    const r3 = validateTransactionRow(rows[2], { knownProductCodes, seenTransactionIds: seen });
    expect(r3.ok).toBe(false);
    expect(r3.error.code).toBe('DUPLICATE_TRANSACTION_ID');
  });

  it('Unit_Price kosong ditolak INVALID_PRICE', () => {
    const r = validateTransactionRow(rows[3], { knownProductCodes });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('INVALID_PRICE');
  });

  it('Unit_Price float 17500.0 ditolak INVALID_PRICE (bukan dibulatkan)', () => {
    const r = validateTransactionRow(rows[0], { knownProductCodes });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('INVALID_QUANTITY'); // baris 0 gagal di qty lebih dulu
    // Uji float secara terisolasi:
    const floatRow = { ...rows[2], Quantity: '3', Unit_Price: '17500.0' };
    const rf = validateTransactionRow(floatRow, { knownProductCodes });
    expect(rf.ok).toBe(false);
    expect(rf.error.code).toBe('INVALID_PRICE');
  });

  it('baris ke-5 ditolak (cacat ganda: harga float & metode bayar asing)', () => {
    // Baris ini membawa Unit_Price=17500.0 DAN Payment_Method asing.
    // Validator menolak; alasan pertama yang ditemukan adalah INVALID_PRICE.
    const r = validateTransactionRow(rows[4], { knownProductCodes });
    expect(r.ok).toBe(false);
    expect(['INVALID_PRICE', 'INVALID_PAYMENT_METHOD']).toContain(r.error.code);
  });

  it('Payment_Method Transfer_Bank_Tidak_Terdaftar ditolak INVALID_PAYMENT_METHOD (terisolasi)', () => {
    const row = { ...rows[4], Quantity: '5', Unit_Price: '17500' };
    const r = validateTransactionRow(row, { knownProductCodes });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('INVALID_PAYMENT_METHOD');
  });

  it('baris valid dengan Tunai/QRIS/DANA diterima & dipetakan ke enum', () => {
    const base = { Transaction_ID: 'X1', Product_Code: 'BRG-003', Quantity: '2', Unit_Price: '17500' };
    expect(validateTransactionRow({ ...base, Payment_Method: 'Tunai' }).value.paymentMethod).toBe('cash');
    expect(validateTransactionRow({ ...base, Payment_Method: 'QRIS' }).value.paymentMethod).toBe('qris');
    expect(validateTransactionRow({ ...base, Payment_Method: 'DANA' }).value.paymentMethod).toBe('dana');
  });
});
