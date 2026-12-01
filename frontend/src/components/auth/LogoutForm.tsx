"use client";

import type { ReactNode } from "react";
import { logout } from "@/features/auth/actions";

function clearDemoModalFlag() {
  try {
    sessionStorage.removeItem("whatsapp_demo_modal_visto");
  } catch (error) {
    console.error("[LogoutForm] No se pudo limpiar el estado de la demo:", error);
  }
}

export default function LogoutForm({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <form
      action={logout}
      className={className}
      onSubmit={clearDemoModalFlag}
    >
      {children}
    </form>
  );
}
