import Joi from 'joi';

// PENDING: Jika field kredensial pertama adalah "Email" (bukan "Username"),
// ganti Joi.string() di bawah dengan Joi.string().email({ tlds: { allow: false } })
// dan sesuaikan pesan error setelah konfirmasi dari Figma frame 3:211 atau tim backend.
const loginSchema = Joi.object({
  username: Joi.string()
    .required()
    .messages({
      'string.base': 'Username harus berupa teks',
      'string.empty': 'Username tidak boleh kosong',
      'any.required': 'Username tidak boleh kosong',
    }),
  password: Joi.string()
    .required()
    .messages({
      'string.base': 'Password harus berupa teks',
      'string.empty': 'Password tidak boleh kosong',
      'any.required': 'Password tidak boleh kosong',
    }),
});

export default loginSchema;
