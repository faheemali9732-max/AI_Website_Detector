import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import store from '../src/redux/store';
import WebsiteMonitoringPage from '../src/pages/dashboard/WebsiteMonitoringPage';
import GeoLocationPage from '../src/pages/scanners/GeoLocationPage';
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

describe('Approved New Capabilities & IP Geo-Location Frontend Modules', () => {
  it('renders WebsiteMonitoringPage with explicit consent requirement and interval controls', () => {
    renderWithProviders(<WebsiteMonitoringPage />);
    expect(screen.getByText(/Automatic Website Monitoring/i)).toBeInTheDocument();
    expect(screen.getByText(/Explicit Consent Required/i)).toBeInTheDocument();
    expect(screen.getByText(/Vercel Hobby cron executes once per day/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enable Website Monitoring/i })).toBeInTheDocument();
  });

  it('renders GeoLocationPage with privacy guarantee and claimed country input', () => {
    renderWithProviders(<GeoLocationPage />);
    expect(screen.getByText(/Website IP & Geo-Location Intelligence/i)).toBeInTheDocument();
    expect(screen.getByText(/Never requests browser GPS\/device location/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/example\.com or 1\.1\.1\.1/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Inspect Server Location/i })).toBeInTheDocument();
  });

  it('renders Redirect Chain, Passive HTML Security Summary, and Historical Intelligence button on Website scans', () => {
    renderWithProviders(
      <ScanResultPanel
        scan={{ _id: 'web-hist-1', scanType: 'website', target: 'https://short.example/go', createdAt: new Date().toISOString() }}
        result={{
          overallRiskScore: 52,
          riskCategory: 'Suspicious',
          confidence: 0.952,
          riskFactors: [],
          limitations: [],
          recommendedActions: [],
          providerStatuses: { virustotal: 'not_found' },
          rawDetails: {
            domain: 'short.example',
            mlMaliciousProbability: 0.048,
            verdictSummary: {
              verdict: 'Suspicious Website',
              scoreExplanation: 'Score 52/100 reflects credential harvesting and cloned assets.',
              potentialHarms: 'Risk of credential theft.',
              conclusion: 'Avoid entering credentials on this page.',
            },
            websiteProfile: {
              websiteCategory: { value: 'Login Portal / Web App', status: 'Probable' },
              apparentPurpose: { status: 'Probable', summary: 'Appears to mimic a login portal.' },
              cmsOrBuilder: { status: 'Not Detected', detected: [] },
              frontendTech: { status: 'Confirmed', detected: ['React'] },
              backendIndicators: { status: 'Unable to Verify', detected: [] },
              cdnAndHosting: { status: 'Probable', detected: ['Cloudflare'] },
            },
            redirectChain: [
              { from: 'https://short.example/go', status: 302, to: 'https://landing.example/login' },
            ],
            htmlAnalysis: {
              inspected: true,
              credentialInputCount: 1,
              hiddenIframeCount: 1,
              suspiciousScriptPatterns: 2,
              clonedBrandAssets: [{ brand: 'PayPal', officialDomain: 'paypal.com' }],
            },
            visualComparison: {
              available: true,
              comparedAgainst: { brand: 'PayPal' },
              verdict: 'Strong Visual Clone Indicator (Domain Mismatch)',
              metrics: {
                overallSimilarity: 0.912,
                layoutSimilarity: 0.94,
                logoRegionSimilarity: 0.89,
                paletteSimilarity: 0.95,
                phashSimilarity: 0.9,
                dhashSimilarity: 0.88,
              },
              nonFraudDisclaimer: 'Visual layout or color similarity alone is never proof of fraud without domain mismatch or malicious indicators.',
            },
          },
        }}
      />
    );

    expect(screen.getByText(/Model Certainty: 95\.2%/i)).toBeInTheDocument();
    expect(screen.getByText(/ML Threat Prob: 4\.8%/i)).toBeInTheDocument();
    expect(screen.getByText(/Plain-English Security Verdict & Conclusion/i)).toBeInTheDocument();
    expect(screen.getByText(/Website Purpose & Public Technology Profile/i)).toBeInTheDocument();
    expect(screen.getByText(/virustotal: not listed/i)).toBeInTheDocument();
    expect(screen.getByText(/Web Infrastructure, Redirects & Historical Intelligence/i)).toBeInTheDocument();
    expect(screen.getByText(/Visual Clone & Layout Similarity/i)).toBeInTheDocument();
    expect(screen.getByText(/Strong Visual Clone Indicator/i)).toBeInTheDocument();
    expect(screen.getByText(/91\.2%/i)).toBeInTheDocument();
    expect(screen.getByText(/Redirect Chain \(1 hop\(s\)\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Load Domain History/i })).toBeInTheDocument();

    const inspectBtn = screen.getByRole('button', { name: /Inspect Technical Evidence & Metadata/i });
    fireEvent.click(inspectBtn);
    expect(screen.getAllByText(/short\.example/i).length).toBeGreaterThanOrEqual(2);
  });
});
