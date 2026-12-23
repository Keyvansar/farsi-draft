import { useEffect, useRef } from "react";
import type { Locale } from "../i18n/messages";

export interface StudioDialogProps {
  open: boolean;
  className: string;
  dir: "rtl" | "ltr";
  lang: Locale;
  ariaLabelledBy: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function StudioDialog({
  open,
  className,
  dir,
  lang,
  ariaLabelledBy,
  onClose,
  children,
}: StudioDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!openerRef.current && document.activeElement instanceof HTMLElement) {
        openerRef.current = document.activeElement;
      }
      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      if (dialog.open) {
        dialog.close();
      }
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && opener.isConnected) {
        opener.focus();
      }
    }
  }, [open]);

  useEffect(() => {
    return () => {
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && opener.isConnected) {
        opener.focus();
      }
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={className}
      dir={dir}
      lang={lang}
      aria-labelledby={ariaLabelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
