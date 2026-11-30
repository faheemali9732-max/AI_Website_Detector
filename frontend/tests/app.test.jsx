import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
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
  it('renders Landing Page with exact official identity and Login/Register buttons', () => {
    renderWithProviders(<LandingPage />);
    expect(screen.getAllByText('AI Website Detector').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Detect. Verify. Protect.').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /Login/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Register/i }).length).toBeGreaterThan(0);
  });

  it('renders Login form with browser password-manager autofill attributes', () => {
    renderWithProviders(<LoginPage />);
    const usernameInput = screen.getByLabelText(/Email or Phone Number/i);
    const passwordInput = screen.getByLabelText(/^Password$/i);
    expect(usernameInput).toHaveAttribute('autocomplete', 'username');
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');
  });

  it('renders Registration form with new-password and username autofill attributes', () => {
    renderWithProviders(<RegisterPage />);
    const identifierInput = screen.getByLabelText(/Email Address/i);
    const pwInput = screen.getByLabelText(/^Password \*/i);
    const confirmInput = screen.getByLabelText(/Confirm Password \*/i);
    expect(identifierInput).toHaveAttribute('autocomplete', 'username');
    expect(pwInput).toHaveAttribute('autocomplete', 'new-password');
    expect(confirmInput).toHaveAttribute('autocomplete', 'new-password');
  });

  it('dispatches Redux theme toggle action and renders explainable ScanResultPanel', () => {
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
  });
});
