import { useEffect, useState, type CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({
  theme: themeProp,
  position = "top-right",
  richColors = true,
  closeButton = true,
  toastOptions,
  style,
  ...props
}: ToasterProps) => {
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const sync = () => {
      setResolvedTheme(document.documentElement.classList.contains("light") ? "light" : "dark");
    };
    sync();
    window.addEventListener("ie-theme-change", sync);
    return () => window.removeEventListener("ie-theme-change", sync);
  }, []);

  return (
    <Sonner
      theme={themeProp ?? resolvedTheme}
      position={position}
      richColors={richColors}
      closeButton={closeButton}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--color-bg-surface)",
          "--normal-border": "var(--color-border-subtle)",
          "--normal-text": "var(--color-text-primary)",
          "--success-bg": "color-mix(in srgb, var(--color-success) 14%, var(--color-bg-surface))",
          "--success-border":
            "color-mix(in srgb, var(--color-success) 40%, var(--color-border-subtle))",
          "--success-text": "var(--color-success)",
          "--error-bg": "color-mix(in srgb, var(--color-error) 14%, var(--color-bg-surface))",
          "--error-border":
            "color-mix(in srgb, var(--color-error) 40%, var(--color-border-subtle))",
          "--error-text": "var(--color-error)",
          "--warning-bg": "color-mix(in srgb, var(--color-gold) 14%, var(--color-bg-surface))",
          "--warning-border":
            "color-mix(in srgb, var(--color-gold) 40%, var(--color-border-subtle))",
          "--warning-text": "var(--color-gold)",
          "--info-bg": "color-mix(in srgb, var(--color-cyan) 14%, var(--color-bg-surface))",
          "--info-border": "color-mix(in srgb, var(--color-cyan) 40%, var(--color-border-subtle))",
          "--info-text": "var(--color-cyan)",
          ...style,
        } as CSSProperties
      }
      toastOptions={{
        ...toastOptions,
        classNames: {
          toast:
            "group toast theme-transition font-sans rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-primary)] shadow-xl backdrop-blur-md",
          title: "font-medium text-sm text-[var(--color-text-primary)]",
          description: "text-xs text-[var(--color-text-secondary)]",
          actionButton:
            "bg-[var(--color-gold)] text-[#0f1117] hover:bg-[var(--color-gold-hover)] font-medium rounded px-2.5 py-1 text-xs",
          cancelButton:
            "bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] border border-[var(--color-border-subtle)] hover:text-[var(--color-text-primary)] rounded px-2.5 py-1 text-xs",
          closeButton:
            "bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] border border-[var(--color-border-subtle)] hover:text-[var(--color-text-primary)]",
          ...toastOptions?.classNames,
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
