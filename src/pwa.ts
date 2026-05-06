import { registerSW } from 'virtual:pwa-register';

const requestPersistentStorage = async () => {
  if (!('storage' in navigator) || !navigator.storage.persist) return;

  try {
    const alreadyPersistent = await navigator.storage.persisted?.();
    if (alreadyPersistent) return;
    await navigator.storage.persist();
  } catch (error) {
    console.warn('Persistent storage request failed:', error);
  }
};

export const initializePwaRuntime = () => {
  if (!('serviceWorker' in navigator)) return;

  requestPersistentStorage();

  const updateServiceWorker = registerSW({
    onNeedRefresh() {
      const shouldUpdate = window.confirm('Hay una nueva version disponible. Actualizar ahora?');
      if (shouldUpdate) {
        updateServiceWorker(true);
      }
    },
    onOfflineReady() {
      console.info('Todo Mobile listo para uso offline.');
    },
    onRegisterError(error) {
      console.error('Service worker registration failed:', error);
    },
  });
};
