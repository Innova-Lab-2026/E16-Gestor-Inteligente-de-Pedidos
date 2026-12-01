"use client";

import { useToast } from "./ToastContext";

export default function ToastContainer() {
  const { toasts, dismiss } = useToast();

  return (
    <div className="fixed top-4 inset-x-4 z-50 flex flex-col gap-2 sm:left-auto sm:right-6 sm:w-96">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`toast-notification flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-[#102a39] shadow-lg ${
            toast.exiting ? "toast-exit" : "toast-enter"
          }`}
        >
          {toast.type === "success" ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5 shrink-0 text-emerald-600"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="m8 12 2.5 2.5L16 9" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5 shrink-0 text-red-600"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4m0 4h.01" />
            </svg>
          )}
          <p className="min-w-0 flex-1 font-medium">{toast.message}</p>
          <button
            type="button"
            aria-label="Cerrar notificación"
            onClick={() => dismiss(toast.id)}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-lg leading-none text-slate-500 transition hover:bg-slate-100 hover:text-[#102a39]"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
