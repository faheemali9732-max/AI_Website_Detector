import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import store from '../src/redux/store';
import { lookupProductByCode } from '../src/redux/slices/scannerSlice';
import ProofPhotoUpload from '../src/components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../src/components/evidence/BarcodeQrScannerModal';
import ProductVerificationPage from '../src/pages/scanners/ProductVerificationPage';
import QrScannerPage from '../src/pages/scanners/QrScannerPage';
import BarcodeScannerPage from '../src/pages/scanners/BarcodeScannerPage';
import UniversalScannerPage from '../src/pages/scanners/UniversalScannerPage';
import AssistantPage from '../src/pages/scanners/AssistantPage';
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

beforeEach(() => {
  if (!global.URL.createObjectURL) {
    global.URL.createObjectURL = vi.fn(() => 'blob:mock-preview-url');
  }
  if (!global.URL.revokeObjectURL) {
    global.URL.revokeObjectURL = vi.fn();
  }
});

describe('Evidence-Based Frontend Components & Scanner Pages', () => {
  it('ProofPhotoUpload rejects disallowed MIME types, oversized files, and supports OCR review editing', () => {
    const onChange = vi.fn();
    const onOcrChange = vi.fn();

    const { container } = renderWithProviders(
      <ProofPhotoUpload
        files={[]}
        onChange={onChange}
        allowedCategories={['Product photo', 'Serial number label']}
        maxSizeMb={1}
        enableOcr
        ocrText="Initial Label"
        onOcrTextChange={onOcrChange}
      />
    );

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).toBeTruthy();

    // Disallowed MIME (.exe)
    const badFile = new File(['MZ'], 'malware.exe', { type: 'application/x-msdownload' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Unsupported format/i);
    expect(onChange).not.toHaveBeenCalled();

    // Oversized image (> 1 MB)
    const bigBytes = new Uint8Array(1.5 * 1024 * 1024);
    const bigImg = new File([bigBytes], 'huge.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [bigImg] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/exceeds maximum size/i);

    // Valid PNG upload
    const goodImg = new File(['pngbytes'], 'proof.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [goodImg] } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0][0].category).toBe('Product photo');

    // Editable OCR text area
    const ocrBox = screen.getByPlaceholderText(/Run 'Extract OCR'/i);
    fireEvent.change(ocrBox, { target: { value: 'Corrected Brand: Sony' } });
    expect(onOcrChange).toHaveBeenCalledWith('Corrected Brand: Sony');
  });

  it('ProductVerificationPage makes URL optional and displays category, serial, batch, QR/Barcode, and ProofPhotoUpload', () => {
    renderWithProviders(<ProductVerificationPage />);
    expect(screen.getByText(/Product Category/i)).toBeInTheDocument();
    expect(screen.getByText(/Serial Number \(Optional\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Batch Number \(Optional\)/i)).toBeInTheDocument();
    const urlInput = screen.getByPlaceholderText('https://...');
    expect(urlInput).not.toHaveAttribute('required');
    expect(screen.getByText(/Product Photographic & Label Evidence/i)).toBeInTheDocument();
  });

  it('QrScannerPage displays live camera trigger, evidence upload, and brand/product context inputs', () => {
    renderWithProviders(<QrScannerPage />);
    expect(screen.getByRole('button', { name: /Live Camera QR Scan/i })).toBeInTheDocument();
    expect(screen.getByText(/Upload QR Image, Photograph, or Paste Screenshot/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Nike, Samsung, Apple/i)).toBeInTheDocument();
  });

  it('UniversalScannerPage accepts QR/barcode, text/URL, and proof photo evidence together', () => {
    renderWithProviders(<UniversalScannerPage />);
    expect(screen.getByPlaceholderText(/Paste URL, shortened link, phone number, email, barcode/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Camera QR\/Barcode/i })).toBeInTheDocument();
    expect(screen.getByText(/Attach Proof Photos, Screenshots, QR Codes, Barcodes, or Documents \(Optional\)/i)).toBeInTheDocument();
  });

  it('ScanResultPanel renders QR, Barcode, Manufacturer, OCR, and Photographic Evidence cards accurately', () => {
    renderWithProviders(
      <ScanResultPanel
        scan={{ _id: 'scan-ev-1', scanType: 'product', target: 'Sony Headphones', createdAt: new Date().toISOString(), isFavorite: false }}
        result={{
          overallRiskScore: 38,
          riskCategory: 'Moderate risk',
          detectionMethods: ['barcode_intelligence', 'qr_brand_verification'],
          dataSources: ['local_barcode_validator'],
          riskFactors: [],
          recommendedActions: ['Verify with Sony support'],
          limitations: ['No live manufacturer serial lookup available'],
          qrVerification: {
            qrContentType: 'url',
            decodedPayload: 'https://verify.sony.com/box',
            destinationDomain: 'verify.sony.com',
            officialDomainMatch: 'matched_official_domain',
            clonedRiskSignal: 'reusable_qr_not_flagged_as_cloned',
          },
          barcodeVerification: {
            validation: { format: 'UPC-A', valid: true, normalizedCode: '036000291452' },
            registryReason: 'No OpenFoodFacts match',
          },
          manufacturerVerification: {
            claimedBrand: 'Sony',
            officialDomains: ['sony.com'],
          },
          ocrExtracted: {
            hasText: true,
            brandsDetected: ['Sony'],
            modelNumbers: ['WH-1000XM5'],
            serialNumbers: ['SN-991'],
            prices: ['PKR 85,000'],
            urls: ['https://sony.com'],
          },
          evidenceMetadata: [
            {
              category: 'Product photo',
              fileName: 'box.png',
              dimensions: { width: 800, height: 600 },
              phash: 'aabbcc11',
              elaMean: 2.4,
            },
          ],
        }}
      />
    );

    expect(screen.getByText(/QR Verification Details/i)).toBeInTheDocument();
    expect(screen.getByText(/Barcode Intelligence/i)).toBeInTheDocument();
    expect(screen.getByText(/Brand & Manufacturer Reference/i)).toBeInTheDocument();
    expect(screen.getByText(/OCR Extracted Entities/i)).toBeInTheDocument();
    expect(screen.getByText(/Submitted Photographic & File Evidence/i)).toBeInTheDocument();
    expect(screen.getByText(/036000291452/i)).toBeInTheDocument();
    expect(screen.getAllByText(/sony\.com/i).length).toBeGreaterThanOrEqual(3);
  });

  it('BarcodeScannerPage renders live camera scanner, upload decoder, manual entry, format hint, and product integration link', () => {
    renderWithProviders(<BarcodeScannerPage />);
    expect(screen.getByText(/Barcode & GTIN Intelligence Scanner/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Live Camera Barcode Scan/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Single Product Mode/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/036000291452/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Full Product Verification/i })).toHaveAttribute('href', '/dashboard/product');
  });

  it('AssistantPage safely renders Markdown bold formatting without raw asterisks', () => {
    const { container } = renderWithProviders(<AssistantPage />);
    const strongEl = container.querySelector('strong');
    expect(strongEl).toBeTruthy();
    expect(strongEl.textContent).toBe('AI Website Detector Security Assistant');
    expect(container.textContent).not.toContain('**AI Website Detector Security Assistant**');
  });

  it('ScanResultPanel renders complete retrieved product details and honest unavailable fallbacks', () => {
    renderWithProviders(
      <ScanResultPanel
        scan={{ _id: 'scan-prod-2', scanType: 'product', target: 'Barcode: 036000291452', createdAt: new Date().toISOString(), isFavorite: false }}
        result={{
          overallRiskScore: 10,
          riskCategory: 'Low observed risk',
          detectionMethods: ['barcode_format_and_checksum', 'product_database_lookup'],
          dataSources: ['open_food_facts'],
          riskFactors: [],
          recommendedActions: ['Verify seller'],
          limitations: ['Barcode entry alone does not prove originality'],
          productDetails: {
            found: true,
            statusLabel: 'Product Record Found',
            matchedProvider: 'upcitemdb_public',
            productName: 'Sony WH-1000XM5',
            brandName: 'Sony',
            manufacturerName: 'Sony Group Corporation',
            productCategory: 'Electronics',
            modelNumber: 'WH-1000XM5',
            description: 'Wireless Headphones',
            barcode: '036000291452',
            barcodeFormat: 'UPC-A',
            packageQuantity: '1 Unit',
            countryOfManufacture: 'Not available from source',
            officialWebsite: 'https://sony.com',
            pricing: { currency: 'USD', observedLowest: 329.99, observedHighest: 399.99, scope: 'Reference' },
            sourcesTried: [{ provider: 'upcitemdb_public', status: 'ok' }],
          },
        }}
      />
    );

    expect(screen.getByText(/Retrieved Product Catalog & Verification Record/i)).toBeInTheDocument();
    expect(screen.getByText(/Product Record Found/i)).toBeInTheDocument();
    expect(screen.getByText(/Sony WH-1000XM5/i)).toBeInTheDocument();
    expect(screen.getByText(/329\.99/i)).toBeInTheDocument();
    expect(screen.getByText(/upcitemdb_public:ok/i)).toBeInTheDocument();
  });

  it('BarcodeQrScannerModal handles permission denial gracefully and releases camera tracks on close/stop (simulated MediaDevices)', async () => {
    const stopTrackMock = vi.fn();
    const origMediaDevices = navigator.mediaDevices;

    // 1. Permission Denied handling
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([{ deviceId: 'cam-1', kind: 'videoinput', label: 'Simulated Webcam' }]),
        getUserMedia: vi.fn().mockRejectedValue(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })),
      },
    });

    const { rerender } = renderWithProviders(
      <BarcodeQrScannerModal isOpen onClose={vi.fn()} onDetected={vi.fn()} continuousMode onToggleContinuous={vi.fn()} />
    );

    fireEvent.click(screen.getByRole('button', { name: /Start Camera/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Camera permission denied/i);
    });

    // 2. Simulated stream start + stop releases tracks
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([{ deviceId: 'cam-1', kind: 'videoinput', label: 'Simulated Webcam' }]),
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock }],
          getVideoTracks: () => [{ stop: stopTrackMock, getCapabilities: () => ({ torch: false }) }],
        }),
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Start Camera/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Capture Photo/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Stop Camera/i })).toBeInTheDocument();
    });

    rerender(
      <Provider store={store}>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter>
            <BarcodeQrScannerModal isOpen={false} onClose={vi.fn()} onDetected={vi.fn()} />
          </MemoryRouter>
        </QueryClientProvider>
      </Provider>
    );
    expect(stopTrackMock).toHaveBeenCalled();

    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: origMediaDevices });
  });

  it('Redux scannerSlice updates lookupResult state properly on lookupProductByCode', () => {
    const samplePayload = { found: true, productDetails: { found: true, productName: 'Test Item' } };
    store.dispatch({ type: lookupProductByCode.pending.type });
    expect(store.getState().scanner.lookupLoading).toBe(true);
    store.dispatch({ type: lookupProductByCode.fulfilled.type, payload: samplePayload });
    expect(store.getState().scanner.lookupLoading).toBe(false);
    expect(store.getState().scanner.lookupResult.productDetails.productName).toBe('Test Item');
  });

  it('ScanResultPanel renders Product Image Unavailable, authenticity badge, and Gemini Benefits/Disadvantages cleanly', () => {
    renderWithProviders(
      <ScanResultPanel
        scan={{ scanType: 'product', target: 'Barcode: 123456789012', createdAt: new Date().toISOString() }}
        result={{
          overallRiskScore: 0,
          riskCategory: 'Low observed risk',
          riskFactors: [],
          limitations: [],
          recommendedActions: [],
          authenticityAssessment: {
            classification: 'PRODUCT RECORD FOUND',
            badgeColor: 'blue',
            reason: 'Catalog record matches retrieved entry.',
          },
          productDetails: {
            found: true,
            statusLabel: 'Product Record Found',
            productName: 'Sample Moisturizer',
            brandName: 'DemoBrand',
            manufacturerName: 'DemoLabs',
            imageUrl: null,
            ingredients: 'Aqua, Glycerin',
            allergens: ['fragrance'],
          },
          aiInsights: {
            available: true,
            isAiGenerated: true,
            model: 'gemini-3-flash-preview',
            summary: 'Hydrating formulation with fragrance allergen note.',
            productBenefitsAndDisadvantages: {
              benefits: ['Contains humectant glycerin for moisture retention'],
              disadvantages: ['Includes fragrance allergen'],
              intendedUsage: 'Topical skin hydration',
              usageLimitations: 'Patch test recommended',
            },
            attributionNote: 'AI explanation distinct from facts.',
          },
        }}
      />
    );

    expect(screen.getByText(/Product Image Unavailable/i)).toBeInTheDocument();
    expect(screen.getAllByText(/PRODUCT RECORD FOUND/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/gemini-3-flash-preview/i)).toBeInTheDocument();
    expect(screen.getByText(/Contains humectant glycerin/i)).toBeInTheDocument();
  });
});
