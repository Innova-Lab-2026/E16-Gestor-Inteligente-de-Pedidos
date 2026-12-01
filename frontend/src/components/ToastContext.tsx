"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type Toast = {
  id: number;
  message: string;
  type: "success" | "error";
  exiting: boolean;
};

type ToastContextValue = {
  toasts: Toast[];
  success: (message: string) => void;
  error: (message: string) => void;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const timers = useRef(
    new Map<
      number,
      {
        autoDismiss?: ReturnType<typeof setTimeout>;
        remove?: ReturnType<typeof setTimeout>;
      }
    >(),
  );

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer?.autoDismiss) clearTimeout(timer.autoDismiss);

    setToasts((current) =>
      current.map((toast) =>
        toast.id === id ? { ...toast, exiting: true } : toast,
      ),
    );

    if (timer?.remove) clearTimeout(timer.remove);
    const remove = setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
      timers.current.delete(id);
    }, 200);
    timers.current.set(id, { ...timer, remove });
  }, []);

  const addToast = useCallback(
    (message: string, type: Toast["type"]) => {
      const id = ++nextId.current;
      setToasts((current) => [...current, { id, message, type, exiting: false }]);
      const autoDismiss = setTimeout(() => dismiss(id), 3500);
      timers.current.set(id, { autoDismiss });
    },
    [dismiss],
  );

  const success = useCallback(
    (message: string) => addToast(message, "success"),
    [addToast],
  );
  const error = useCallback(
    (message: string) => addToast(message, "error"),
    [addToast],
  );

  useEffect(
    () => () => {
      timers.current.forEach(({ autoDismiss, remove }) => {
        if (autoDismiss) clearTimeout(autoDismiss);
        if (remove) clearTimeout(remove);
      });
    },
    [],
  );

  return (
    <ToastContext.Provider value={{ toasts, success, error, dismiss }}>
      {children}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast debe usarse dentro de ToastProvider.");
  }
  return context;
}
