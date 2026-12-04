export type ToastVariant = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  durationMs: number;
}

type ToastListener = (toasts: ToastItem[]) => void;

let items: ToastItem[] = [];
const listeners = new Set<ToastListener>();

function emit() {
  const snapshot = [...items];
  listeners.forEach((fn) => fn(snapshot));
}

export function subscribeToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  listener([...items]);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissToast(id: string): void {
  items = items.filter((t) => t.id !== id);
  emit();
}

function pushToast(
  variant: ToastVariant,
  title: string,
  description?: string,
  durationMs = 3400
): string {
  const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const next: ToastItem = { id, variant, title, description, durationMs };
  items = [...items.slice(-3), next];
  emit();
  return id;
}

export const toast = {
  success: (title: string, description?: string, durationMs?: number) =>
    pushToast('success', title, description, durationMs),
  info: (title: string, description?: string, durationMs?: number) =>
    pushToast('info', title, description, durationMs),
  warning: (title: string, description?: string, durationMs?: number) =>
    pushToast('warning', title, description, durationMs),
  error: (title: string, description?: string, durationMs?: number) =>
    pushToast('error', title, description, durationMs),
  dismiss: dismissToast,
};
