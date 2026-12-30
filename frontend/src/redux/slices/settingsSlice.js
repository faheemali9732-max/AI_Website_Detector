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
    language: 'en',
    currency: 'USD',
    notifications: {
      emailAlerts: true,
      realTimeAlerts: true,
      highRiskAlerts: true,
      securityAnnouncements: true,
    },
    privacy: {
      saveScanHistory: true,
      allowExternalAiAnalysis: true,
    },
    saving: false,
  },
  reducers: {
    hydrateSettings(state, action) {
      if (!action.payload) return;
      Object.assign(state, action.payload, { language: 'en' });
      i18n.changeLanguage('en');
      if (canUseStorage) window.localStorage.setItem('awd_lang', 'en');
    },
    setLanguageLocal(state) {
      state.language = 'en';
      i18n.changeLanguage('en');
      if (canUseStorage) window.localStorage.setItem('awd_lang', 'en');
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(saveUserSettings.pending, (state) => {
        state.saving = true;
      })
      .addCase(saveUserSettings.fulfilled, (state, action) => {
        state.saving = false;
        Object.assign(state, action.payload, { language: 'en' });
      })
      .addCase(saveUserSettings.rejected, (state) => {
        state.saving = false;
      });
  },
});

export const { hydrateSettings, setLanguageLocal } = settingsSlice.actions;
export default settingsSlice.reducer;
