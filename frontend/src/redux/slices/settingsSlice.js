import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import apiClient, { extractErrorMessage } from '../../services/apiClient';
import i18n from '../../locales/i18n';

const canUseStorage =
  typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function';

export const saveUserSettings = createAsyncThunk('settings/save', async (patch, { rejectWithValue }) => {
  try {
    const res = await apiClient.patch('/users/settings', patch);
    return res.data.data.settings;
  } catch (err) {
    return rejectWithValue(extractErrorMessage(err, 'Failed to save settings'));
  }
});

const settingsSlice = createSlice({
  name: 'settings',
  initialState: {
    language: canUseStorage ? window.localStorage.getItem('awd_lang') || 'en' : 'en',
    currency: 'USD',
    notifications: {
      emailAlerts: true,
      realTimeAlerts: true,
      highRiskAlerts: true,
      priceDropAlerts: true,
      securityAnnouncements: true,
    },
    privacy: {
      saveScanHistory: true,
      allowExternalFileLookupWithConsent: false,
      allowExternalAiAnalysis: true,
    },
    saving: false,
  },
  reducers: {
    hydrateSettings(state, action) {
      if (!action.payload) return;
      Object.assign(state, action.payload);
      if (action.payload.language) {
        i18n.changeLanguage(action.payload.language);
        if (canUseStorage) window.localStorage.setItem('awd_lang', action.payload.language);
      }
    },
    setLanguageLocal(state, action) {
      state.language = action.payload;
      i18n.changeLanguage(action.payload);
      if (canUseStorage) window.localStorage.setItem('awd_lang', action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(saveUserSettings.pending, (state) => {
        state.saving = true;
      })
      .addCase(saveUserSettings.fulfilled, (state, action) => {
        state.saving = false;
        Object.assign(state, action.payload);
      })
      .addCase(saveUserSettings.rejected, (state) => {
        state.saving = false;
      });
  },
});

export const { hydrateSettings, setLanguageLocal } = settingsSlice.actions;
export default settingsSlice.reducer;
