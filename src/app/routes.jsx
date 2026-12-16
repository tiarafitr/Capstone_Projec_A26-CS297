import { createBrowserRouter, Navigate } from 'react-router-dom';
import LoginPage from '../features/auth/components/LoginPage.jsx';
import ProtectedRoute from '../features/auth/components/ProtectedRoute.jsx';
import AppLayout from '../components/layout/AppLayout.jsx';
import ManajemenBarangPage from '../features/products/components/ManajemenBarangPage.jsx';
import PlaceholderPage from './PlaceholderPage.jsx';

const router = createBrowserRouter([
  // Redirect root ke /login
  {
    path: '/',
    element: <Navigate to="/login" replace />,
  },
  // Public route — tanpa AppLayout, tanpa route handle
  {
    path: '/login',
    element: <LoginPage />,
  },
  // Protected routes — semua di bawah ProtectedRoute + AppLayout
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          // route handle mendefinisikan title dan breadcrumb untuk Topbar (via useMatches)
          {
            path: '/dashboard',
            handle: { title: 'Dashboard', breadcrumb: 'Beranda' },
            element: <PlaceholderPage />,
          },
          {
            path: '/transaksi',
            handle: { title: 'Transaksi', breadcrumb: 'Transaksi' },
            element: <PlaceholderPage />,
          },
          {
            path: '/barang',
            handle: { title: 'Manajemen Barang', breadcrumb: 'Manajemen Barang' },
            element: <ManajemenBarangPage />,
          },
          {
            path: '/barang-masuk',
            handle: { title: 'Barang Masuk', breadcrumb: 'Barang Masuk' },
            element: <PlaceholderPage />,
          },
          {
            path: '/laporan',
            handle: { title: 'Laporan Penjualan', breadcrumb: 'Laporan Penjualan' },
            element: <PlaceholderPage />,
          },
          {
            path: '/pengaturan',
            handle: { title: 'Pengaturan', breadcrumb: 'Pengaturan' },
            element: <PlaceholderPage />,
          },
        ],
      },
    ],
  },
]);

export default router;
