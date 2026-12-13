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

const scannerSlice = createSlice({
  name: 'scanner',
  initialState: {
    loading: false,
    activeScan: null,
    activeResult: null,
    bulkResults: null,
    error: null,
    lastEndpoint: null,
  },
  reducers: {
    clearScanState(state) {
      state.activeScan = null;
      state.activeResult = null;
      state.bulkResults = null;
      state.error = null;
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
      });
  },
});

export const { clearScanState, setLoadedScan } = scannerSlice.actions;
export default scannerSlice.reducer;
