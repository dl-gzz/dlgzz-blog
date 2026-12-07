'use client';

import { useEffect } from 'react';

export default function ServiceWorkerRegistration() {
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        // Registration enables offline use; neither install nor update may
        // navigate an open board, whose latest edits may still be in memory.
        navigator.serviceWorker.register('/sw.js').catch((err) => {
            console.error('[PWA] Service Worker registration failed:', err);
        });
    }, []);

    return null;
}
