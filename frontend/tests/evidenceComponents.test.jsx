import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import store from '../src/redux/store';
import { executeScan } from '../src/redux/slices/scannerSlice';
import { parseQuickEntities } from '../src/utils/ocrProcessor';
import * as codeDecoder from '../src/utils/codeDecoder';
import ProofPhotoUpload from '../src/components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../src/components/evidence/BarcodeQrScannerModal';
import QrScannerPage from '../src/pages/scanners/QrScannerPage';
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
        allowedCategories={['Website screenshot', 'Checkout page']}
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
    expect(onChange.mock.calls[0][0][0].category).toBe('Website screenshot');

    // Editable OCR text area
    const ocrBox = screen.getByPlaceholderText(/Run 'Extract OCR'/i);
    fireEvent.change(ocrBox, { target: { value: 'Corrected Brand: Sony' } });
    expect(onOcrChange).toHaveBeenCalledWith('Corrected Brand: Sony');
  });

  it('QrScannerPage displays live camera trigger, QR image upload, and expected brand input', () => {
    renderWithProviders(<QrScannerPage />);
    expect(screen.getByRole('button', { name: /Live Camera QR Scan/i })).toBeInTheDocument();
    expect(screen.getByText(/Upload QR Image or Paste Screenshot/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/PayPal, Google, JazzCash, HBL/i)).toBeInTheDocument();
  });

  it('UniversalScannerPage accepts QR, website/link/email/message text, and screenshot evidence together', () => {
    renderWithProviders(<UniversalScannerPage />);
    expect(screen.getByPlaceholderText(/Paste website URL, shortened link, sender email/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Live QR Camera/i })).toBeInTheDocument();
    expect(screen.getByText(/Attach Website Screenshots, Brand Logos, or QR Images \(Optional\)/i)).toBeInTheDocument();
  });

  it('ScanResultPanel renders QR, Manufacturer, OCR, and Photographic Evidence cards accurately', () => {
    renderWithProviders(
      <ScanResultPanel
        scan={{ _id: 'scan-ev-1', scanType: 'qr', target: 'https://verify.sony.com/box', createdAt: new Date().toISOString(), isFavorite: false }}
        result={{
          overallRiskScore: 38,
          riskCategory: 'Moderate risk',
          detectionMethods: ['qr_brand_verification'],
          dataSources: ['local_qr_analyzer'],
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
    expect(screen.getByText(/Brand & Manufacturer Reference/i)).toBeInTheDocument();
    expect(screen.getByText(/OCR Extracted Entities/i)).toBeInTheDocument();
    expect(screen.getByText(/Submitted Photographic & File Evidence/i)).toBeInTheDocument();
    expect(screen.getAllByText(/sony\.com/i).length).toBeGreaterThanOrEqual(2);
  });

  it('AssistantPage safely renders Markdown bold formatting without raw asterisks', () => {
    const { container } = renderWithProviders(<AssistantPage />);
    const strongEl = container.querySelector('strong');
    expect(strongEl).toBeTruthy();
    expect(strongEl.textContent).toBe('AI Website Detector Security Assistant');
    expect(container.textContent).not.toContain('**AI Website Detector Security Assistant**');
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

  it('Redux scannerSlice updates loading and activeScan state on executeScan actions', () => {
    store.dispatch({ type: executeScan.pending.type, meta: { arg: { endpoint: '/scans/website' } } });
    expect(store.getState().scanner.loading).toBe(true);
    store.dispatch({
      type: executeScan.fulfilled.type,
      payload: { scan: { _id: 'scan-1', target: 'https://example.com' }, result: { overallRiskScore: 12 } },
    });
    expect(store.getState().scanner.loading).toBe(false);
    expect(store.getState().scanner.activeScan.target).toBe('https://example.com');
  });

  it('auto-detects QR code directly from live video stream without clicking Capture Photo and supports Scan Again', async () => {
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
      .mockResolvedValue({ ok: true, text: 'https://verify.sony.com/box', format: 'QR_CODE', engine: 'mock_stream' });

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([{ deviceId: 'cam-auto', kind: 'videoinput', label: 'Simulated Cam' }]),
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
          expect.objectContaining({ text: 'https://verify.sony.com/box', format: 'QR_CODE' })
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

  it('parses OCR URL entities via parseQuickEntities and renders deterministic Gemini fallback card cleanly', () => {
    const parsed = parseQuickEntities('Verify login at https://login-check.example/auth Brand: Sony Price: PKR 8500');
    expect(parsed.urls).toContain('https://login-check.example/auth');

    renderWithProviders(
      <ScanResultPanel
        scan={{ _id: 'scan-qr-1', scanType: 'qr', target: 'https://verify.sony.com/box', createdAt: new Date().toISOString() }}
        result={{
          overallRiskScore: null,
          riskCategory: 'Inconclusive',
          aiInsights: {
            available: false,
            isAiGenerated: false,
            provider: 'gemini_unavailable_fallback',
            status: 'unavailable',
            reason: 'Gemini API returned HTTP 503 after retries.',
          },
          riskFactors: [],
          recommendedActions: ['Verify URL domain before proceeding'],
          limitations: ['Passive inspection only.'],
        }}
      />
    );

    expect(screen.getByText(/Deterministic Rule-Based Assessment Only/i)).toBeInTheDocument();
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
