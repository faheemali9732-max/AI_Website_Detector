import { configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice';
import themeReducer from './slices/themeSlice';
import scannerReducer from './slices/scannerSlice';
import notificationReducer from './slices/notificationSlice';
import settingsReducer from './slices/settingsSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    theme: themeReducer,
    scanner: scannerReducer,
    notifications: notificationReducer,
    settings: settingsReducer,
  },
});

export default store;
