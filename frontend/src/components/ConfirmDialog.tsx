"use client";

import { useEffect, useRef } from "react";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Volver",
  tone = "primary",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const isDanger = tone === "danger";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#102a39]/60 px-5"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-description"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-[390px] rounded-3xl bg-white p-6 text-[#102a39] shadow-2xl"
      >
        <div
          aria-hidden="true"
          className={`grid h-12 w-12 place-items-center rounded-full ${
            isDanger ? "bg-red-50 text-red-600" : "bg-[#7622ed]/10 text-[#7622ed]"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-6 w-6"
          >
            <path d="M12 9v4M12 17h.01" />
            <path d="M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          </svg>
        </div>

        <h2 id="confirm-title" className="mt-4 text-xl font-bold">
          {title}
        </h2>
        <p
          id="confirm-description"
          className="mt-2 text-sm leading-6 text-[#586574]"
        >
          {description}
        </p>

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`h-12 w-full rounded-full text-sm font-bold text-white transition disabled:opacity-50 ${
              isDanger
                ? "bg-red-600 hover:bg-red-700"
                : "bg-[#056184] hover:bg-[#044d69]"
            }`}
          >
            {loading ? "Procesando..." : confirmLabel}
          </button>
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="h-11 w-full rounded-full border border-[#e2e8f0] text-sm font-semibold text-[#586574] transition hover:bg-slate-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
        </div>
      </section>
    </div>
  );
}