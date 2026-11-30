import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import apiClient, { extractErrorMessage, setCsrfToken } from '../../services/apiClient';
import { disconnectSocket } from '../../services/socketClient';

export const fetchCurrentUser = createAsyncThunk('auth/fetchCurrentUser', async (_, { rejectWithValue }) => {
  try {
    const res = await apiClient.get('/auth/me');
    if (res.data?.data?.csrfToken) setCsrfToken(res.data.data.csrfToken);
    return res.data.data;
  } catch (err) {
    return rejectWithValue(extractErrorMessage(err, 'Not authenticated'));
  }
});

export const loginUser = createAsyncThunk('auth/loginUser', async (credentials, { rejectWithValue }) => {
  try {
    const res = await apiClient.post('/auth/login', credentials);
    if (res.data?.data?.csrfToken) setCsrfToken(res.data.data.csrfToken);
    return res.data.data;
  } catch (err) {
    return rejectWithValue({
      message: extractErrorMessage(err, 'Login failed'),
      code: err?.response?.data?.error?.code,
      details: err?.response?.data?.error?.details,
    });
  }
});

export const logoutUser = createAsyncThunk('auth/logoutUser', async (_, { rejectWithValue }) => {
  try {
    await apiClient.post('/auth/logout');
    disconnectSocket();
    return true;
  } catch (err) {
    disconnectSocket();
    return rejectWithValue(extractErrorMessage(err, 'Logout failed'));
  }
});

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    user: null,
    isAuthenticated: false,
    initialized: false,
    loading: false,
    error: null,
    requiresCaptcha: false,
  },
  reducers: {
    clearAuthError(state) {
      state.error = null;
    },
    setUserProfile(state, action) {
      state.user = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCurrentUser.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchCurrentUser.fulfilled, (state, action) => {
        state.loading = false;
        state.initialized = true;
        state.user = action.payload.user;
        state.isAuthenticated = true;
        state.error = null;
      })
      .addCase(fetchCurrentUser.rejected, (state) => {
        state.loading = false;
        state.initialized = true;
        state.user = null;
        state.isAuthenticated = false;
      })
      .addCase(loginUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.loading = false;
        state.initialized = true;
        state.user = action.payload.user;
        state.isAuthenticated = true;
        state.requiresCaptcha = false;
        state.error = null;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload?.message || 'Login failed';
        if (action.payload?.details?.requiresCaptcha || action.payload?.code === 'CAPTCHA_REQUIRED') {
          state.requiresCaptcha = true;
        }
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.user = null;
        state.isAuthenticated = false;
        state.error = null;
      })
      .addCase(logoutUser.rejected, (state) => {
        state.user = null;
        state.isAuthenticated = false;
      });
  },
});

export const { clearAuthError, setUserProfile } = authSlice.actions;
export default authSlice.reducer;
