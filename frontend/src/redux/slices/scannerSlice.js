import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

export const executeScan = createAsyncThunk(
  'scanner/executeScan',
  async ({ endpoint, payload, isFormData = false }, { rejectWithValue }) => {
    try {
      const res = await apiClient.post(endpoint, payload, {
        headers: isFormData ? { 'Content-Type': 'multipart/form-data' } : undefined,
        timeout: 45000,
      });
      return res.data.data;
    } catch (err) {
      return rejectWithValue(extractErrorMessage(err, 'Scan execution failed.'));
    }
  }
);

export const lookupProductByCode = createAsyncThunk(
  'scanner/lookupProductByCode',
  async ({ code = '', formatHint = '', claimedBrand = '', claimedModel = '', kind = 'auto', ocrText = '', preferredCategory = '' }, { rejectWithValue }) => {
    try {
      const res = await apiClient.post(
        '/scans/lookup-product',
        { code, formatHint, claimedBrand, claimedModel, kind, ocrText, preferredCategory },
        { timeout: 15000 }
      );
      return res.data.data;
    } catch (err) {
      return rejectWithValue(extractErrorMessage(err, 'Product database lookup failed.'));
    }
  }
);

const scannerSlice = createSlice({
  name: 'scanner',
  initialState: {
    loading: false,
    activeScan: null,
    activeResult: null,
    bulkResults: null,
    error: null,
    lastEndpoint: null,
    lookupLoading: false,
    lookupResult: null,
    lookupError: null,
  },
  reducers: {
    clearScanState(state) {
      state.activeScan = null;
      state.activeResult = null;
      state.bulkResults = null;
      state.error = null;
      state.lookupLoading = false;
      state.lookupResult = null;
      state.lookupError = null;
    },
    clearLookupState(state) {
      state.lookupLoading = false;
      state.lookupResult = null;
      state.lookupError = null;
    },
    setLookupResult(state, action) {
      state.lookupResult = action.payload || null;
      state.lookupError = null;
    },
    setLoadedScan(state, action) {
      state.activeScan = action.payload.scan;
      state.activeResult = action.payload.result;
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(executeScan.pending, (state, action) => {
        state.loading = true;
        state.error = null;
        state.lastEndpoint = action.meta.arg.endpoint;
      })
      .addCase(executeScan.fulfilled, (state, action) => {
        state.loading = false;
        state.activeScan = action.payload.scan || null;
        state.activeResult = action.payload.result || null;
        state.bulkResults = action.payload.bulkResults || null;
      })
      .addCase(executeScan.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || 'Scan failed';
      })
      .addCase(lookupProductByCode.pending, (state) => {
        state.lookupLoading = true;
        state.lookupError = null;
      })
      .addCase(lookupProductByCode.fulfilled, (state, action) => {
        state.lookupLoading = false;
        state.lookupResult = action.payload || null;
      })
      .addCase(lookupProductByCode.rejected, (state, action) => {
        state.lookupLoading = false;
        state.lookupError = action.payload || 'Product lookup unavailable';
      });
  },
});

export const { clearScanState, clearLookupState, setLookupResult, setLoadedScan } = scannerSlice.actions;
export default scannerSlice.reducer;
