import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Bell, CheckCheck } from 'lucide-react';
import apiClient from '../../services/apiClient';
import { fetchNotifications, markAllRead, markOneReadLocal } from '../../redux/slices/notificationSlice';

export default function NotificationsPage() {
  const dispatch = useDispatch();
  const { items, unreadCount } = useSelector((s) => s.notifications);

  const handleMarkOne = async (id) => {
    await apiClient.patch(`/notifications/${id}/read`);
    dispatch(markOneReadLocal(id));
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Bell className="w-6 h-6 text-cyan-400" /> Real-Time Notifications ({unreadCount} Unread)
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            Authenticated Socket.IO alerts for scan completion, high-risk detections, security events, and announcements.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => dispatch(fetchNotifications())}
            className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => dispatch(markAllRead())}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" /> Mark All Read
          </button>
        </div>
      </div>

      <div className="surface-card divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
        {items.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
            No notifications yet.
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n._id}
              onClick={() => !n.isRead && handleMarkOne(n._id)}
              className={`p-4 flex items-start justify-between gap-4 cursor-pointer transition ${!n.isRead ? 'bg-blue-600/10' : ''}`}
            >
              <div>
                <div className="flex items-center gap-2">
                  {!n.isRead && <span className="w-2 h-2 rounded-full bg-cyan-400" />}
                  <span className="font-semibold text-sm">{n.title}</span>
                </div>
                <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>{n.message}</p>
                <div className="text-[11px] mt-1 font-mono" style={{ color: 'var(--text-secondary)' }}>
                  {new Date(n.createdAt).toLocaleString()}
                </div>
              </div>
              <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-slate-700/40">{n.type}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
