import { createBrowserRouter, Navigate } from 'react-router-dom';
import LoginPage from '../features/auth/components/LoginPage.jsx';
import ProtectedRoute from '../features/auth/components/ProtectedRoute.jsx';
import AppLayout from '../components/layout/AppLayout.jsx';
import ManajemenBarangPage from '../features/products/components/ManajemenBarangPage.jsx';
import DashboardPage from '../features/dashboard/components/DashboardPage.jsx';
import TransactionPage from '../features/transactions/components/TransactionPage.jsx';
import StockInPage from '../features/purchases/components/StockInPage.jsx';
import ReportsPage from '../features/reports/components/ReportsPage.jsx';
import SettingsPage from '../features/settings/components/SettingsPage.jsx';

const router = createBrowserRouter([
  {
    path: '/',
    element: <Navigate to="/login" replace />,
  },
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            path: '/dashboard',
            handle: { title: 'Dashboard', breadcrumb: 'Beranda' },
            element: <DashboardPage />,
          },
          {
            path: '/transaksi',
            handle: { title: 'Transaksi', breadcrumb: 'Transaksi' },
            element: <TransactionPage />,
          },
          {
            path: '/sales/new',
            handle: { title: 'Transaksi', breadcrumb: 'Transaksi' },
            element: <TransactionPage />,
          },
          {
            path: '/barang',
            handle: { title: 'Manajemen Barang', breadcrumb: 'Manajemen Barang' },
            element: <ManajemenBarangPage />,
          },
          {
            path: '/barang-masuk',
            handle: { title: 'Barang Masuk', breadcrumb: 'Barang Masuk' },
            element: <StockInPage />,
          },
          {
            path: '/laporan',
            handle: { title: 'Laporan Penjualan', breadcrumb: 'Laporan Penjualan' },
            element: <ReportsPage />,
          },
          {
            path: '/pengaturan',
            handle: { title: 'Pengaturan', breadcrumb: 'Pengaturan' },
            element: <SettingsPage />,
          },
        ],
      },
    ],
  },
]);

export default router;
