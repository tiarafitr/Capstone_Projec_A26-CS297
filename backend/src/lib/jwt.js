import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function signToken(payload) {
  if (!config.jwtSecret) {
    const err = new Error('JWT_SECRET belum diisi di environment.');
    err.code = 'JWT_SECRET_MISSING';
    throw err;
  }
  return jwt.sign(payload, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

export function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret);
}
