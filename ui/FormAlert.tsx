import {
  CircleAlert,
  CheckCircle2,
  Info,
} from "lucide-react";

interface FormAlertProps {
  message: string;
  type?: "error" | "success" | "info";
}

export default function FormAlert({
  message,
  type = "error",
}: FormAlertProps) {
  const styles = {
    error: {
      icon: CircleAlert,
      className:
        "border-danger/20 bg-danger/5 text-danger",
    },

    success: {
      icon: CheckCircle2,
      className:
        "border-success/20 bg-success/5 text-success",
    },

    info: {
      icon: Info,
      className:
        "border-info/20 bg-info/5 text-info",
    },
  };

  const style = styles[type];

  const Icon = style.icon;

  return (
    <div
      role={type === "error" ? "alert" : "status"}
      className={`
        flex items-start gap-3 rounded-xl
        border p-4 text-sm leading-6
        ${style.className}
      `}
    >
      <Icon
        size={19}
        className="mt-0.5 shrink-0"
      />

      <p>{message}</p>
    </div>
  );
}