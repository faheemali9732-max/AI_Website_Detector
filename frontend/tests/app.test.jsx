import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import store from '../src/redux/store';
import { toggleTheme } from '../src/redux/slices/themeSlice';
import LandingPage from '../src/pages/LandingPage';
import LoginPage from '../src/pages/auth/LoginPage';
import RegisterPage from '../src/pages/auth/RegisterPage';
import ScanResultPanel from '../src/components/common/ScanResultPanel';

function renderWithProviders(ui) {
  const qc = new QueryClient();
  return render(
    <Provider store={store}>
      <QueryClientProvider client={qc}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
}

describe('AI Website Detector Frontend Suite', () => {
  it('renders Landing Page with exact official identity, Login/Register buttons, and current feature descriptions', () => {
    renderWithProviders(<LandingPage />);
    expect(screen.getAllByText('AI Website Detector').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Detect. Verify. Protect.').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /Login/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Register/i }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Product & Price Intelligence/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Product & Fake Discount Audit/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/GS1 barcodes/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Website Monitoring & Geo-Location/i)).toBeInTheDocument();
  });

  it('renders Login form with browser password-manager autofill attributes and Show/Hide toggle', () => {
    renderWithProviders(<LoginPage />);
    const usernameInput = screen.getByLabelText(/Email Address/i);
    const passwordInput = screen.getByLabelText(/^Password$/i);
    expect(usernameInput).toHaveAttribute('autocomplete', 'username');
    expect(usernameInput).toHaveAttribute('name', 'username');
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');
  });

  it('renders Registration form with new-password and username autofill attributes and Show/Hide toggles', () => {
    renderWithProviders(<RegisterPage />);
    const firstInput = screen.getByLabelText(/First Name \*/i);
    const identifierInput = screen.getByLabelText(/Email Address/i);
    const pwInput = screen.getByLabelText(/^Password \*/i);
    const confirmInput = screen.getByLabelText(/Confirm Password \*/i);
    expect(firstInput).toHaveAttribute('autocomplete', 'given-name');
    expect(identifierInput).toHaveAttribute('autocomplete', 'username');
    expect(pwInput).toHaveAttribute('autocomplete', 'new-password');
    expect(confirmInput).toHaveAttribute('autocomplete', 'new-password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(pwInput).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Show confirm password' }));
    expect(confirmInput).toHaveAttribute('type', 'text');
  });

  it('dispatches Redux theme toggle action and renders explainable ScanResultPanel', async () => {
    const initial = store.getState().theme.mode;
    store.dispatch(toggleTheme());
    expect(store.getState().theme.mode).not.toBe(initial);

    renderWithProviders(
      <ScanResultPanel
        scan={{ _id: '123', scanType: 'website', target: 'https://example.com', createdAt: new Date().toISOString(), isFavorite: false }}
        result={{
          overallRiskScore: 15,
          riskCategory: 'Low observed risk',
          detectionMethods: ['url_structural_analysis'],
          dataSources: ['local_url_analyzer'],
          riskFactors: [{ code: 'HTTPS_PRESENT', title: 'HTTPS Enabled', severity: 'info', weight: 0, evidence: 'TLS active', source: 'url' }],
          recommendedActions: ['Verify domain spelling'],
          limitations: ['Passive check only'],
        }}
      />
    );
    expect(screen.getAllByText(/15\/100/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/HTTPS Enabled/i)).toBeInTheDocument();

    // English-only enforcement in settingsSlice and i18n
    const i18n = (await import('../src/locales/i18n')).default;
    const { setLanguageLocal } = await import('../src/redux/slices/settingsSlice');
    store.dispatch(setLanguageLocal('ur'));
    expect(store.getState().settings.language).toBe('en');
    expect(i18n.language).toBe('en');
  });

  it('does not trigger redundant /auth/refresh for confirmed guest 401 on /auth/me, while still restoring authenticated sessions', async () => {
    const { default: apiClient, hasSessionHint, setSessionHint } = await import('../src/services/apiClient');
    const axios = (await import('axios')).default;
    const origAdapter = apiClient.defaults.adapter;
    const origAxiosPost = axios.post;
    const calls = [];
    setSessionHint(false);

    axios.post = async (url) => {
      calls.push(url);
      return { status: 200, data: { data: { csrfToken: 'csrf-refreshed' } } };
    };
    apiClient.defaults.adapter = async (cfg) => {
      calls.push(cfg.url);
      if (hasSessionHint() && cfg._retry) {
        return { status: 200, data: { data: { user: { id: 'u1' } } }, headers: {}, config: cfg };
      }
      const err = new Error('Unauthorized');
      err.config = cfg;
      err.response = { status: 401, data: { error: { code: 'UNAUTHORIZED' } } };
      throw err;
    };

    try {
      await expect(apiClient.get('/auth/me')).rejects.toBeTruthy();
      expect(calls).toEqual(['/auth/me']);

      calls.length = 0;
      setSessionHint(true);
      const restored = await apiClient.get('/auth/me');
      expect(restored.status).toBe(200);
      expect(calls.some((u) => String(u).includes('/auth/refresh'))).toBe(true);
    } finally {
      apiClient.defaults.adapter = origAdapter;
      axios.post = origAxiosPost;
      setSessionHint(false);
    }
  });

  it('skips serverless /socket.io/ polling in production when VITE_SOCKET_URL is unset and deduplicates notifications', async () => {
    const { isSocketSupported, connectSocket, disconnectSocket } = await import('../src/services/socketClient');
    const { pushNotification } = await import('../src/redux/slices/notificationSlice');

    expect(isSocketSupported({ PROD: true })).toBe(false);
    expect(connectSocket({ PROD: true })).toBeNull();
    expect(isSocketSupported({ PROD: true, VITE_SOCKET_URL: 'https://socket.example.com' })).toBe(true);
    expect(isSocketSupported({ PROD: false })).toBe(true);
    disconnectSocket();

    const item = { _id: 'notif-1', title: 'Alert', message: 'Test', isRead: false };
    store.dispatch(pushNotification(item));
    const countAfterFirst = store.getState().notifications.unreadCount;
    store.dispatch(pushNotification(item));
    expect(store.getState().notifications.unreadCount).toBe(countAfterFirst);
  });
});
