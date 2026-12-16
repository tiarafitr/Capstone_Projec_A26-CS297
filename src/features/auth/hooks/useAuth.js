import { useContext } from 'react';
import { AuthContext } from '../../../context/AuthContext.jsx';

/**
 * Custom hook untuk mengakses AuthContext.
 *
 * Harus digunakan di dalam komponen yang dibungkus oleh AuthProvider.
 * Melempar error deskriptif jika digunakan di luar AuthProvider.
 *
 * @returns {{ isAuthenticated: boolean, user: object|null, token: string|null, isLoading: boolean, login: function, logout: function }}
 */
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error(
      'useAuth harus digunakan di dalam AuthProvider. ' +
      'Pastikan komponen ini berada di dalam pohon komponen yang dibungkus <AuthProvider>.'
    );
  }
  return context;
}
