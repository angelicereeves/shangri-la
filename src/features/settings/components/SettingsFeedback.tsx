import {
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";

interface SettingsFeedbackProps {
  saving?: boolean;
  error?: string | null;
  success?: string | null;
}

export default function SettingsFeedback({
  saving = false,
  error,
  success,
}: SettingsFeedbackProps) {
  if (saving) {
    return (
      <div
        role="status"
        className="
          flex items-center gap-3
          rounded-xl border border-border
          bg-surface-secondary p-4
          text-sm text-muted
        "
      >
        <LoaderCircle
          size={18}
          className="animate-spin"
          aria-hidden="true"
        />
        Saving your changes...
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="
          flex items-start gap-3
          rounded-xl border border-danger/30
          bg-danger/10 p-4 text-sm text-danger
        "
      >
        <AlertCircle
          size={19}
          className="shrink-0"
          aria-hidden="true"
        />
        {error}
      </div>
    );
  }

  if (success) {
    return (
      <div
        role="status"
        className="
          flex items-start gap-3
          rounded-xl border border-success/20
          bg-success/10 p-4 text-sm text-success
        "
      >
        <CheckCircle2
          size={19}
          className="shrink-0"
          aria-hidden="true"
        />
        {success}
      </div>
    );
  }

  return null;
}
