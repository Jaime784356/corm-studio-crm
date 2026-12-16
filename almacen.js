/*
  Almacén local de Corm Studio CRM.
  Guarda cada colección en el localStorage de este navegador y ofrece a la página
  la misma interfaz que usa para leer, escribir y descargar archivos.
*/
(() => {
  const PREFIX = 'corm-crm:';
  const listeners = {};

  const fail = (code, message) => Object.assign(new Error(message), { code });

  function read(collection) {
    const raw = localStorage.getItem(PREFIX + collection);
    if (!raw) return {};
    const docs = JSON.parse(raw);
    if (!docs || typeof docs !== 'object' || Array.isArray(docs)) throw fail('corrupt', 'Datos no válidos');
    return docs;
  }

  function notify(collection) {
    const docs = read(collection);
    const snapshot = {
      docs: Object.entries(docs).map(([id, doc]) => ({ id, data: () => doc })),
      metadata: { fromCache: false, hasPendingWrites: false },
    };
    (listeners[collection] || []).forEach((listener) => listener(snapshot));
  }

  // Se vuelve a leer antes de escribir para no pisar cambios hechos en otra pestaña.
  function change(collection, edit) {
    const docs = read(collection);
    edit(docs);
    try {
      localStorage.setItem(PREFIX + collection, JSON.stringify(docs));
    } catch {
      throw fail('quota_exceeded', 'El almacenamiento del navegador está lleno');
    }
    notify(collection);
  }

  const db = {
    collection: (name) => ({
      onSnapshot(next, error) {
        (listeners[name] = listeners[name] || []).push(next);
        queueMicrotask(() => {
          try {
            notify(name);
          } catch (e) {
            error?.(e);
          }
        });
      },
    }),
    doc(path) {
      const [collection, id] = path.split('/');
      return {
        set: async (doc) => change(collection, (docs) => (docs[id] = doc)),
        delete: async () => change(collection, (docs) => delete docs[id]),
      };
    },
  };

  const downloads = {
    async save({ filename, data }) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(data);
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    },
  };

  // Cambios hechos en otra pestaña del mismo navegador.
  window.addEventListener('storage', (e) => {
    if (e.key?.startsWith(PREFIX)) notify(e.key.slice(PREFIX.length));
  });

  function available() {
    try {
      localStorage.setItem('corm-prueba', '1');
      localStorage.removeItem('corm-prueba');
      return true;
    } catch {
      return false;
    }
  }

  // Pide al navegador que no borre estos datos si le falta espacio.
  navigator.storage?.persist?.().catch(() => {});

  const services = { db: available() ? db : null, downloads };
  window.claude = { use: async (name) => services[name] ?? null };
})();
