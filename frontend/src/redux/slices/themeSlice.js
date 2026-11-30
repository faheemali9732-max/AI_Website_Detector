import { createSlice } from '@reduxjs/toolkit';

const canUseStorage =
  typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function';
const savedTheme = canUseStorage ? window.localStorage.getItem('awd_theme') || 'dark' : 'dark';
if (typeof document !== 'undefined') {
  document.documentElement.setAttribute('data-theme', savedTheme);
}

const themeSlice = createSlice({
  name: 'theme',
  initialState: {
    mode: savedTheme,
    sidebarCollapsed: false,
  },
  reducers: {
    toggleTheme(state) {
      state.mode = state.mode === 'dark' ? 'light' : 'dark';
      if (canUseStorage) window.localStorage.setItem('awd_theme', state.mode);
      if (typeof document !== 'undefined') document.documentElement.setAttribute('data-theme', state.mode);
    },
    setTheme(state, action) {
      state.mode = action.payload === 'light' ? 'light' : 'dark';
      if (canUseStorage) window.localStorage.setItem('awd_theme', state.mode);
      if (typeof document !== 'undefined') document.documentElement.setAttribute('data-theme', state.mode);
    },
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
  },
});

export const { toggleTheme, setTheme, toggleSidebar } = themeSlice.actions;
export default themeSlice.reducer;
