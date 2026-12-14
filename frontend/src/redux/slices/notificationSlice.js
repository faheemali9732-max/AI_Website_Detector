import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

export const fetchNotifications = createAsyncThunk(
  'notifications/fetch',
  async (_, { rejectWithValue }) => {
    try {
      const res = await apiClient.get('/notifications');
      return res.data.data;
    } catch (err) {
      return rejectWithValue(extractErrorMessage(err, 'Failed to fetch notifications'));
    }
  },
  {
    condition: (_, { getState }) => !getState()?.notifications?.loading,
  }
);

export const markAllRead = createAsyncThunk('notifications/markAllRead', async () => {
  await apiClient.patch('/notifications/read-all');
  return true;
});

const notificationSlice = createSlice({
  name: 'notifications',
  initialState: {
    items: [],
    unreadCount: 0,
    loading: false,
  },
  reducers: {
    pushNotification(state, action) {
      const incoming = action.payload;
      if (!incoming) return;
      if (incoming._id && state.items.some((item) => item._id === incoming._id)) {
        return;
      }
      state.items.unshift(incoming);
      state.unreadCount += 1;
    },
    markOneReadLocal(state, action) {
      const target = state.items.find((n) => n._id === action.payload);
      if (target && !target.isRead) {
        target.isRead = true;
        state.unreadCount = Math.max(0, state.unreadCount - 1);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotifications.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        state.loading = false;
        state.items = action.payload.items || [];
        state.unreadCount = action.payload.unreadCount || 0;
      })
      .addCase(fetchNotifications.rejected, (state) => {
        state.loading = false;
      })
      .addCase(markAllRead.fulfilled, (state) => {
        state.items = state.items.map((n) => ({ ...n, isRead: true }));
        state.unreadCount = 0;
      });
  },
});

export const { pushNotification, markOneReadLocal } = notificationSlice.actions;
export default notificationSlice.reducer;
