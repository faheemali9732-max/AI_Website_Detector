import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import ErrorBoundary from './components/common/ErrorBoundary';
import ProtectedRoute from './routes/ProtectedRoute';
import { fetchCurrentUser } from './redux/slices/authSlice';
import { hydrateSettings } from './redux/slices/settingsSlice';

const LandingPage = lazy(() => import('./pages/LandingPage'));
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const SharedReportPage = lazy(() => import('./pages/SharedReportPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

const DashboardLayout = lazy(() => import('./layouts/DashboardLayout'));
const DashboardOverviewPage = lazy(() => import('./pages/dashboard/DashboardOverviewPage'));
const UniversalScannerPage = lazy(() => import('./pages/scanners/UniversalScannerPage'));
const ConfigScannerPage = lazy(() => import('./pages/scanners/ConfigScannerPage'));
const ProductVerificationPage = lazy(() => import('./pages/scanners/ProductVerificationPage'));
const PriceIntelligencePage = lazy(() => import('./pages/scanners/PriceIntelligencePage'));
const QrScannerPage = lazy(() => import('./pages/scanners/QrScannerPage'));
const BarcodeScannerPage = lazy(() => import('./pages/scanners/BarcodeScannerPage'));
const MediaFileScannerPage = lazy(() => import('./pages/scanners/MediaFileScannerPage'));
const AssistantPage = lazy(() => import('./pages/scanners/AssistantPage'));
const ScanHistoryPage = lazy(() => import('./pages/scanners/ScanHistoryPage'));
const ScanDetailPage = lazy(() => import('./pages/scanners/ScanDetailPage'));
const WatchlistPage = lazy(() => import('./pages/dashboard/WatchlistPage'));
const CommunityReportsPage = lazy(() => import('./pages/dashboard/CommunityReportsPage'));
const NotificationsPage = lazy(() => import('./pages/dashboard/NotificationsPage'));
const SettingsPage = lazy(() => import('./pages/dashboard/SettingsPage'));
const HelpCenterPage = lazy(() => import('./pages/dashboard/HelpCenterPage'));
const AdminPanelPage = lazy(() => import('./pages/admin/AdminPanelPage'));

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center text-sm" style={{ color: 'var(--text-secondary)' }}>
      Loading AI Website Detector module...
    </div>
  );
}

export default function App() {
  const dispatch = useDispatch();

  useEffect(() => {
    dispatch(fetchCurrentUser()).then((action) => {
      if (fetchCurrentUser.fulfilled.match(action) && action.payload?.settings) {
        dispatch(hydrateSettings(action.payload.settings));
      }
    });
  }, [dispatch]);

  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/shared/:token" element={<SharedReportPage />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardOverviewPage />} />
            <Route path="universal" element={<UniversalScannerPage />} />
            <Route path="website" element={<ConfigScannerPage scannerKey="website" />} />
            <Route path="link" element={<ConfigScannerPage scannerKey="link" />} />
            <Route path="domain" element={<ConfigScannerPage scannerKey="domain" />} />
            <Route path="brand" element={<ConfigScannerPage scannerKey="brand" />} />
            <Route path="screenshot" element={<ConfigScannerPage scannerKey="screenshot" />} />
            <Route path="payment" element={<ConfigScannerPage scannerKey="payment" />} />
            <Route path="product" element={<ProductVerificationPage />} />
            <Route path="price" element={<PriceIntelligencePage />} />
            <Route path="shopping" element={<ConfigScannerPage scannerKey="shopping" />} />
            <Route path="reviews" element={<ConfigScannerPage scannerKey="reviews" />} />
            <Route path="phone" element={<ConfigScannerPage scannerKey="phone" />} />
            <Route path="email" element={<ConfigScannerPage scannerKey="email" />} />
            <Route path="message" element={<ConfigScannerPage scannerKey="message" />} />
            <Route path="conversation" element={<ConfigScannerPage scannerKey="conversation" />} />
            <Route path="breach" element={<ConfigScannerPage scannerKey="breach" />} />
            <Route path="password" element={<ConfigScannerPage scannerKey="password" />} />
            <Route path="qr" element={<QrScannerPage />} />
            <Route path="barcode" element={<BarcodeScannerPage />} />
            <Route path="file" element={<MediaFileScannerPage mode="file" />} />
            <Route path="image" element={<MediaFileScannerPage mode="image" />} />
            <Route path="deepfake" element={<MediaFileScannerPage mode="deepfake" />} />
            <Route path="document" element={<MediaFileScannerPage mode="document" />} />
            <Route path="social" element={<ConfigScannerPage scannerKey="social" />} />
            <Route path="fakenews" element={<ConfigScannerPage scannerKey="fakenews" />} />
            <Route path="job" element={<ConfigScannerPage scannerKey="job" />} />
            <Route path="investment" element={<ConfigScannerPage scannerKey="investment" />} />
            <Route path="assistant" element={<AssistantPage />} />
            <Route path="community" element={<CommunityReportsPage />} />
            <Route path="watchlist" element={<WatchlistPage />} />
            <Route path="history" element={<ScanHistoryPage />} />
            <Route path="history/:id" element={<ScanDetailPage />} />
            <Route path="reports" element={<ScanHistoryPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="help" element={<HelpCenterPage />} />
            <Route
              path="admin"
              element={
                <ProtectedRoute allowedRoles={['admin', 'moderator']}>
                  <AdminPanelPage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
