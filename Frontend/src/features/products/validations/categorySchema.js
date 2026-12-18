import Joi from 'joi';

/**
 * Schema validasi Joi untuk form tambah dan ubah kategori.
 *
 * Digunakan oleh CategoryForm.jsx.
 * Validasi dipanggil dengan opsi { abortEarly: false } agar semua error
 * ditampilkan sekaligus.
 */
const categorySchema = Joi.object({
  name: Joi.string()
    .trim()
    .min(1)
    .max(100)
    .required()
    .messages({
      'string.base': 'Nama kategori harus berupa teks',
      'string.empty': 'Nama kategori tidak boleh kosong',
      'string.min': 'Nama kategori tidak boleh kosong',
      'string.max': 'Nama kategori maksimum 100 karakter',
      'any.required': 'Nama kategori tidak boleh kosong',
    }),
});

export default categorySchema;
