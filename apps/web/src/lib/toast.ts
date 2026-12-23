import { useSyncExternalStore } from 'react';

export interface ToastData { id: number; message: string; undo?: () => Promise<void>; label?: string }
let current: ToastData | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const publish = (value: ToastData | null) => { current = value; for (const l of listeners) l(); };

export const showToast = (message: string, undo?: () => Promise<void>) =>
  publish({ id: nextId++, message, ...(undo ? { undo } : {}) });
/** Se queda hasta que la persona decida. */
export const showOffer = (message: string, label: string, action: () => Promise<void>) =>
  publish({ id: nextId++, message, label, undo: action });
export const hideToast = (id: number) => { if (current?.id === id) publish(null); };
export const useToast = () => useSyncExternalStore(
  (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => current);
