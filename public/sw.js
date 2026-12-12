self.addEventListener('push', (event) => {
  if (!event.data) return;
  try {
    const payload = event.data.json();
    const title = payload?.title || payload?.notification?.title || 'Relay';
    const body = payload?.body || payload?.notification?.body || 'You have a new message';
    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: '/assets/aistudio/icon_432f4494.png',
        data: payload?.data || {},
      }),
    );
  } catch {
    const text = event.data.text();
    event.waitUntil(
      self.registration.showNotification('Relay', {
        body: text || 'You have a new message',
        icon: '/assets/aistudio/icon_432f4494.png',
      }),
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/';
  event.waitUntil(clients.openWindow(targetUrl));
});
