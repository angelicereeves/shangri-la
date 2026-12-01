import { getInitials } from "@/lib/utils/profile";

interface AvatarProps {
  name: string;

  size?: "sm" | "md" | "lg" | "xl";

  variant?: "default" | "light" | "gradient";

  className?: string;
}

const sizeClasses = {
  sm: "size-8 rounded-lg text-xs",

  md: "size-10 rounded-xl text-sm",

  lg: "size-12 rounded-xl text-lg",

  xl: "size-16 rounded-2xl text-2xl",
};

const variantClasses = {
  default:
    "border border-primary/15 bg-primary-light text-primary-dark",

  light:
    "border border-white/20 bg-white/15 text-white",

  gradient:
    "theme-gradient text-white",
};

export default function Avatar({
  name,
  size = "md",
  variant = "default",
  className = "",
}: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={`
        inline-flex shrink-0 items-center
        justify-center font-heading
        font-semibold select-none

        ${sizeClasses[size]}

        ${variantClasses[variant]}

        ${className}
      `}
    >
      {getInitials(name)}
    </span>
  );
}