import type { ReactNode } from "react";

import {
  ArrowRight,
  LoaderCircle,
} from "lucide-react";

interface SubmitButtonProps {
  children: ReactNode;
  loading?: boolean;
  loadingText?: string;
  disabled?: boolean;
}

export default function SubmitButton({
  children,
  loading = false,
  loadingText = "Please wait...",
  disabled = false,
}: SubmitButtonProps) {
  return (
    <button
      type="submit"
      disabled={loading || disabled}
      aria-busy={loading}
      className="button-primary w-full gap-3 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {loading ? (
        <>
          <LoaderCircle
            size={19}
            className="animate-spin"
          />

          {loadingText}
        </>
      ) : (
        <>
          {children}
          <ArrowRight size={18} />
        </>
      )}
    </button>
  );
}