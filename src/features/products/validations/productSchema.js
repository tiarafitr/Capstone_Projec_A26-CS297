import Joi from 'joi';

/**
 * Schema validasi Joi untuk form TAMBAH produk.
 * Menyertakan field initialStock yang hanya ada saat produk pertama kali dibuat.
 *
 * Digunakan oleh ProductForm.jsx dalam mode tambah (product === null).
 *
 * Validasi dipanggil dengan opsi { abortEarly: false } agar semua error
 * ditampilkan sekaligus.
 *
 * Joi secara default menggunakan convert: true, yang menangani konversi nilai
 * string dari input HTML type="number" ke number secara otomatis.
 * Contoh: '1000' (string) → 1000 (number).
 */
const productSchema = Joi.object({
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

  initialStock: Joi.number()
    .integer()
    .min(0)
    .required()
    .messages({
      'number.base': 'Stok awal harus berupa angka',
      'number.integer': 'Stok awal harus berupa angka bulat',
      'number.min': 'Stok awal tidak boleh negatif',
      'any.required': 'Stok awal tidak boleh kosong',
    }),
});

export default productSchema;
