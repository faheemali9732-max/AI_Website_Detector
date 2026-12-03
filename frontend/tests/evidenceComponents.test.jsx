import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import store from '../src/redux/store';
import { lookupProductByCode } from '../src/redux/slices/scannerSlice';
import { parseQuickEntities } from '../src/utils/ocrProcessor';
import * as codeDecoder from '../src/utils/codeDecoder';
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
          getVideoTracks: () => [{ stop: stopTrackMock, applyConstraints: vi.fn().mockResolvedValue(undefined), getCapabilities: () => ({ torch: false }) }],
        }),
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Start Camera/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Capture Photo/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Stop Camera/i })).toBeInTheDocument();
      expect(screen.getByLabelText(/Select camera resolution/i)).toBeInTheDocument();
    });

    const diagBtn = screen.getByRole('button', { name: /Real-Time Developer Diagnostics/i });
    fireEvent.click(diagBtn);
    expect(screen.getByText(/Active Decoder:/i)).toBeInTheDocument();
    expect(screen.getByText(/Frames Processed:/i)).toBeInTheDocument();
    expect(screen.getByText(/Last Decoder Error:/i)).toBeInTheDocument();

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

  it('auto-detects QR/barcode directly from live video stream without clicking Capture Photo and supports Scan Again', async () => {
    const onDetected = vi.fn();
    const stopTrackMock = vi.fn();
    const origMediaDevices = navigator.mediaDevices;
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(160 * 90 * 4).fill(180) })),
    }));
    const decodeSpy = vi
      .spyOn(codeDecoder, 'decodeCanvasFrame')
      .mockResolvedValue({ ok: true, text: '4006381333931', format: 'EAN_13', engine: 'mock_stream' });

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([{ deviceId: 'cam-auto', kind: 'videoinput', label: 'Simulated Retail Cam' }]),
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock }],
          getVideoTracks: () => [{ stop: stopTrackMock, applyConstraints: vi.fn().mockResolvedValue(undefined), getCapabilities: () => ({ torch: false }) }],
        }),
      },
    });

    renderWithProviders(
      <BarcodeQrScannerModal isOpen onClose={vi.fn()} onDetected={onDetected} continuousMode />
    );

    fireEvent.click(screen.getByRole('button', { name: /Start Camera/i }));
    await waitFor(() => {
      const videoEl = document.querySelector('video');
      expect(videoEl).toBeTruthy();
      Object.defineProperty(videoEl, 'readyState', { value: 4, configurable: true });
      Object.defineProperty(videoEl, 'videoWidth', { value: 640, configurable: true });
      Object.defineProperty(videoEl, 'videoHeight', { value: 480, configurable: true });
    });

    await waitFor(
      () => {
        expect(onDetected).toHaveBeenCalledWith(
          expect.objectContaining({ text: '4006381333931', format: 'EAN_13' })
        );
      },
      { timeout: 2500 }
    );

    const scanAgainBtn = screen.getByRole('button', { name: /Scan Again/i });
    fireEvent.click(scanAgainBtn);
    fireEvent.click(screen.getByRole('button', { name: /Stop Camera/i }));
    expect(stopTrackMock).toHaveBeenCalled();

    decodeSpy.mockRestore();
    HTMLCanvasElement.prototype.getContext = origGetContext;
    HTMLMediaElement.prototype.play = origPlay;
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: origMediaDevices });
  });

  it('extracts Pakistan utility bill entities via OCR parser, renders Incomplete Verification + Utility Bill + deterministic Gemini fallback cards cleanly', () => {
    const billParsed = parseQuickEntities(
      'GEPCO Electricity Bill\nReference No: 12142310456789\nConsumer ID: 0987654\nMeter No: M12345\nBilling Month: Oct 2026\nUnits Consumed: 245\nDue Date: 25 Oct 2026\nPayable Within Due Date: Rs 8500\nPayable After Due Date: Rs 9200'
    );
    expect(billParsed.isUtilityBillText).toBe(true);
    expect(billParsed.utilityBill.providerKey).toBe('GEPCO');
    expect(billParsed.utilityBill.referenceNumber).toBe('12142310456789');

    renderWithProviders(
      <ScanResultPanel
        scan={{ _id: 'scan-bill-1', scanType: 'universal', target: 'Barcode: 12345670', createdAt: new Date().toISOString() }}
        result={{
          overallRiskScore: null,
          riskCategory: 'Inconclusive',
          classification: { label: 'Utility Bill (Electricity / Gas / Water)' },
          authenticityAssessment: {
            classification: 'INCONCLUSIVE',
            verificationStatus: 'Insufficient evidence',
            badgeColor: 'yellow',
            reason: 'Verification Incomplete — insufficient catalog proof.',
          },
          verificationBreakdown: {
            identifierValidity: 'Valid (EAN-8)',
            itemIdentification: 'Identified (GEPCO utility bill)',
            sourceVerification: 'Unverified — no authoritative source match',
            authenticityAssessment: 'Insufficient evidence',
            observedRisk: 'Verification Incomplete (Inconclusive)',
            evidenceCompleteness: 'Insufficient',
            evidenceCompletenessPercent: 25,
          },
          utilityBillDetails: {
            providerName: 'Gujranwala Electric Power Company (GEPCO)',
            providerKey: 'GEPCO',
            utilityType: 'Electricity Bill',
            referenceNumber: '12142310456789',
            consumerNumber: '0987654',
            meterNumber: 'M12345',
            billingMonth: 'Oct 2026',
            unitsConsumed: '245',
            dueDate: '25 Oct 2026',
            payableWithinDueDate: 'PKR 8,500',
            payableAfterDueDate: 'PKR 9,200',
            officialPortal: 'https://www.gepco.com.pk/',
            verificationSummary: 'Fields extracted from uploaded bill text.',
          },
          aiInsights: {
            available: false,
            isAiGenerated: false,
            provider: 'gemini_unavailable_fallback',
            status: 'unavailable',
            reason: 'Gemini API returned HTTP 503 after retries.',
          },
          riskFactors: [],
          recommendedActions: ['Verify on official GEPCO portal'],
          limitations: ['EAN-8 barcode alone cannot uniquely retrieve utility billing data.'],
        }}
      />
    );

    expect(screen.getAllByText(/Verification Incomplete/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/^0\/100$/)).toBeNull();
    expect(screen.getByText(/Utility Bill Verification & Field Extraction/i)).toBeInTheDocument();
    expect(screen.getByText(/Deterministic Rule-Based Assessment Only/i)).toBeInTheDocument();
    expect(screen.getByText(/Identifier Validity/i)).toBeInTheDocument();
  });

  it('ProofPhotoUpload suppresses duplicate attached image files', () => {
    const onChange = vi.fn();
    const firstFile = new File(['samebytes'], 'duplicate.png', { type: 'image/png', lastModified: 1700000000000 });
    const existingItem = {
      id: 'existing-1',
      file: firstFile,
      fileSig: `${firstFile.name}:${firstFile.size}:${firstFile.lastModified}`,
      previewUrl: 'blob:existing',
      category: 'Product photo',
      sizeLabel: '9 B',
    };

    const { container } = renderWithProviders(
      <ProofPhotoUpload files={[existingItem]} onChange={onChange} allowedCategories={['Product photo']} />
    );

    const fileInput = container.querySelector('input[type="file"]');
    fireEvent.change(fileInput, { target: { files: [firstFile] } });
    expect(onChange).not.toHaveBeenCalled();
  });
});
