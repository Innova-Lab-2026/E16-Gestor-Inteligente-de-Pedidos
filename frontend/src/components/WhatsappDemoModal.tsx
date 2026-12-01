"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Session } from "@/features/auth/types";

const DEMO_EMAIL = "prueba.emprendete@gmail.com";
const STORAGE_KEY = "whatsapp_demo_modal_visto";
const DISPLAY_PHONE = "+54 9 11 7741-4313";
const COPY_PHONE = "+5491177414313";

export default function WhatsappDemoModal({
  session,
}: {
  session: Session | null;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const email = session?.email;
    if (
      !email ||
      email.trim().toLowerCase() !== DEMO_EMAIL ||
      sessionStorage.getItem(STORAGE_KEY) !== null
    ) {
      return;
    }

    let active = true;
    queueMicrotask(() => {
      if (active) setIsOpen(true);
    });
    return () => {
      active = false;
    };
  }, [session]);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  function closeModal() {
    sessionStorage.setItem(STORAGE_KEY, "true");
    setIsOpen(false);
  }

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(COPY_PHONE);
      setCopied(true);
      setCopyError(false);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => {
        setCopied(false);
        copyTimer.current = null;
      }, 2000);
    } catch {
      setCopyError(true);
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#102a39]/60 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="whatsapp-demo-title"
        aria-describedby="whatsapp-demo-description"
        className="relative max-h-[calc(100dvh-2rem)] w-full max-w-[430px] overflow-y-auto rounded-3xl border border-[#e2e8f0] bg-white p-6 text-[#102a39] shadow-2xl sm:p-8"
      >
        <button
          type="button"
          onClick={closeModal}
          aria-label="Cerrar"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-[#586574] transition hover:bg-slate-100 hover:text-[#102a39]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="h-5 w-5"
          >
            <path d="m18 6-12 12M6 6l12 12" />
          </svg>
        </button>

        <p className="inline-flex rounded-full bg-[#7622ed]/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-[#7622ed]">
          Demo en vivo • Integración WhatsApp
        </p>

        <h2
          id="whatsapp-demo-title"
          className="mt-5 pr-5 text-2xl font-extrabold leading-tight text-[#102a39]"
        >
          ¡Probá el bot de pedidos por WhatsApp!
        </h2>
        <p
          id="whatsapp-demo-description"
          className="mt-3 text-sm leading-6 text-[#586574]"
        >
          Probá el flujo real: enviá <em>“Quiero hacer un pedido”</em> desde tu celular al número
          de prueba del comercio y mirá cómo el pedido ingresa automáticamente
          en esta pantalla.
        </p>

        <div className="mt-4 rounded-2xl bg-[#f8fafc] p-3">
          <p className="text-xs font-bold text-[#102a39]">
            Ejemplo de pedido con variante
          </p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-[11px] leading-5 text-[#586574]">
{`PEDIDO
Items:
- Producto: Red Velvet | Variante: Sabor: Frosting Clásico de vainilla | Cantidad: 1
Entrega: Envío
Dirección: Calle Falsa 444
Nombre: Ana`}
          </pre>
        </div>

        <div className="mt-6 rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] p-4 text-center">
          <p className="text-xs font-semibold text-[#586574]">
            Número de prueba
          </p>
          <p className="mt-1 text-xl font-extrabold tracking-wide text-[#102a39]">
            {DISPLAY_PHONE}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={copyNumber}
              className="h-11 flex-1 rounded-full border border-[#7622ed] px-4 text-sm font-bold text-[#7622ed] transition hover:bg-[#7622ed]/5"
            >
              {copied ? "¡Copiado!" : "Copiar número"}
            </button>
            <a
              href="https://wa.me/5491177414313?text=Hola"
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 flex-1 items-center justify-center rounded-full bg-[#25d366] px-4 text-sm font-bold text-white transition hover:bg-[#20bd5a]"
            >
              Abrir WhatsApp
            </a>
          </div>
          {copyError && (
            <p role="alert" className="mt-2 text-xs font-medium text-red-600">
              No se pudo copiar. Seleccioná el número para copiarlo manualmente.
            </p>
          )}
        </div>

        <Link
          href="/pedidos"
          onClick={closeModal}
          className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-[#7622ed] px-5 text-center text-sm font-bold text-white transition hover:bg-[#641bd0]"
        >
          Entendido, ir a mis pedidos
        </Link>
      </section>
    </div>
  );
}
