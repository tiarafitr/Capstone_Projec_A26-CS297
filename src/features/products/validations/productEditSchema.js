import Joi from 'joi';

/**
 * Schema validasi Joi untuk form EDIT produk.
 * Identik dengan productSchema KECUALI field initialStock yang tidak ada.
 *
 * // initialStock TIDAK ADA — business rule: stok tidak dapat diubah melalui form edit.
 * // Penambahan stok hanya melalui fitur Barang Masuk.
 * // Pengurangan stok hanya melalui Transaksi penjualan yang dikonfirmasi backend.
 *
 * Digunakan oleh ProductForm.jsx dalam mode ubah (product !== null).
 *
 * Validasi dipanggil dengan opsi { abortEarly: false } agar semua error
 * ditampilkan sekaligus.
 *
 * Joi secara default menggunakan convert: true — konversi string dari
 * input HTML type="number" ke number ditangani secara otomatis.
 */
const productEditSchema = Joi.object({
  name: Joi.string()
    .trim()
    .min(1)
    .max(100)
    .required()
    .messages({
      'string.base': 'Nama produk harus berupa teks',
      'string.empty': 'Nama produk tidak boleh kosong',
      'string.min': 'Nama produk tidak boleh kosong',
      'string.max': 'Nama produk maksimum 100 karakter',
      'any.required': 'Nama produk tidak boleh kosong',
    }),

  categoryId: Joi.string()
    .min(1)
    .required()
    .messages({
      'string.base': 'Kategori harus dipilih',
      'string.empty': 'Kategori harus dipilih',
      'string.min': 'Kategori harus dipilih',
      'any.required': 'Kategori harus dipilih',
    }),

  unit: Joi.string()
    .trim()
    .min(1)
    .max(20)
    .required()
    .messages({
      'string.base': 'Satuan harus berupa teks',
      'string.empty': 'Satuan tidak boleh kosong',
      'string.min': 'Satuan tidak boleh kosong',
      'string.max': 'Satuan maksimum 20 karakter',
      'any.required': 'Satuan tidak boleh kosong',
    }),

  buyPrice: Joi.number()
    .integer()
    .min(0)
    .required()
    .messages({
      'number.base': 'Harga beli harus berupa angka',
      'number.integer': 'Harga beli harus berupa angka bulat',
      'number.min': 'Harga beli tidak boleh negatif',
      'any.required': 'Harga beli tidak boleh kosong',
    }),

  sellPrice: Joi.number()
    .integer()
    .min(1)
    .required()
    .messages({
      'number.base': 'Harga jual harus berupa angka',
      'number.integer': 'Harga jual harus berupa angka bulat',
      'number.min': 'Harga jual harus lebih besar dari 0',
      'any.required': 'Harga jual tidak boleh kosong',
    }),

  minStock: Joi.number()
    .integer()
    .min(0)
    .required()
    .messages({
      'number.base': 'Batas minimum stok harus berupa angka',
      'number.integer': 'Batas minimum stok harus berupa angka bulat',
      'number.min': 'Batas minimum stok tidak boleh negatif',
      'any.required': 'Batas minimum stok tidak boleh kosong',
    }),
});

export default productEditSchema;
