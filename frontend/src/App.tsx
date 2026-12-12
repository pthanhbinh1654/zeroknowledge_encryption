import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { LanguageProvider } from './contexts/LanguageContext';
import ProtectedRoute from './components/ProtectedRoute';
import PublicRoute from './components/PublicRoute';
import StudioLayout from './components/Studio/StudioLayout';
import LoadingSpinner from './components/UI/LoadingSpinner';

// Code-split routes for fast initial load
const SendDropPage = lazy(() => import('./pages/SendDropPage'));
const OpenDropPage = lazy(() => import('./pages/OpenDropPage'));
const RequestDropzonePage = lazy(() => import('./pages/RequestDropzonePage'));
const SubmitDropzonePage = lazy(() => import('./pages/SubmitDropzonePage'));
const OfflineVaultPage = lazy(() => import('./pages/OfflineVaultPage'));
const CryptoLabPage = lazy(() => import('./pages/CryptoLabPage'));

const StudioEncryptPage = lazy(() => import('./pages/StudioEncryptPage'));
const StudioDecryptPage = lazy(() => import('./pages/StudioDecryptPage'));
const StudioKeysBenchmarkPage = lazy(() => import('./pages/StudioKeysBenchmarkPage'));
const VaultPortalPage = lazy(() => import('./pages/VaultPortalPage'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));

const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const EmailVerificationPage = lazy(() => import('./pages/EmailVerificationPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const VerifyOTPPage = lazy(() => import('./pages/VerifyOTPPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

if (!sessionStorage.getItem('appStartTime')) {
  sessionStorage.setItem('appStartTime', Date.now().toString());
}

const PageLoader: React.FC = () => (
  <div className="min-h-[40vh] flex items-center justify-center">
    <LoadingSpinner size="large" />
  </div>
);

const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <LanguageProvider>
          <Router basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>
            <AuthProvider>
              <Toaster
                position="top-right"
                containerStyle={{ top: 68 }}
                toastOptions={{ duration: 4000 }}
              />
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  {/* Public Authentication Routes (optional Self-Hosted Vault) */}
                  <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
                  <Route path="/register" element={<PublicRoute><RegisterPage /></PublicRoute>} />
                  <Route path="/verify-email" element={<PublicRoute><EmailVerificationPage /></PublicRoute>} />
                  <Route path="/verify-otp" element={<PublicRoute><VerifyOTPPage /></PublicRoute>} />
                  <Route path="/forgot-password" element={<PublicRoute><ForgotPasswordPage /></PublicRoute>} />
                  <Route path="/reset-password" element={<PublicRoute><ResetPasswordPage /></PublicRoute>} />

                  {/* Zero-Knowledge Secure Handoff & Crypto Lab (No login required!) */}
                  <Route path="/" element={<StudioLayout />}>
                    <Route index element={<SendDropPage />} />
                    <Route path="send" element={<SendDropPage />} />
                    <Route path="s/:dropId" element={<OpenDropPage />} />
                    <Route path="request" element={<RequestDropzonePage />} />
                    <Route path="r/:requestId" element={<SubmitDropzonePage />} />
                    <Route path="offline" element={<OfflineVaultPage />} />
                    <Route path="lab" element={<CryptoLabPage />} />

                    {/* Power-User Crypto Lab direct routes */}
                    <Route path="encrypt" element={<StudioEncryptPage />} />
                    <Route path="advanced" element={<Navigate to="/encrypt" replace />} />
                    <Route path="decrypt" element={<StudioDecryptPage />} />
                    <Route path="keys" element={<StudioKeysBenchmarkPage />} />
                    <Route path="signatures" element={<StudioKeysBenchmarkPage />} />
                    <Route path="hybrid" element={<StudioKeysBenchmarkPage />} />
                    <Route path="benchmark" element={<StudioKeysBenchmarkPage />} />
                    <Route path="vault" element={<VaultPortalPage />} />
                    <Route path="files" element={<VaultPortalPage />} />

                    {/* Protected Self-Hosted Account Views */}
                    <Route path="dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                    <Route path="profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
                    <Route path="settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
                    <Route path="security" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
                  </Route>

                  {/* 404 Fallback */}
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </AuthProvider>
          </Router>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

export default App;
