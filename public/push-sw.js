self.addEventListener('push', (event) => {
  if (!event.data) return;
  try {
    const payload = event.data.json();
    const title = payload?.title || payload?.notification?.title || 'Binary Messenger';
    const body = payload?.body || payload?.notification?.body || 'You have a new message';
    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        data: payload?.data || {},
      }),
    );
  } catch {
    const text = event.data.text();
    event.waitUntil(
      self.registration.showNotification('Binary Messenger', {
        body: text || 'You have a new message',
        icon: '/pwa-192x192.png',
      }),
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/';
  event.waitUntil(clients.openWindow(targetUrl));
});
