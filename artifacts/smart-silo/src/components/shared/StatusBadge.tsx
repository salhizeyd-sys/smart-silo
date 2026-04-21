import { GrainStatus } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { ShieldCheck, Bug, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatusBadgeProps {
  status: GrainStatus;
  label: string;
  className?: string;
  size?: "sm" | "default" | "lg";
}

export function StatusBadge({ status, label, className, size = "default" }: StatusBadgeProps) {
  const getProps = () => {
    switch (status) {
      case "healthy":
        return {
          icon: ShieldCheck,
          className: "bg-green-100 text-green-800 border-green-200 hover:bg-green-100",
        };
      case "insect_activity":
        return {
          icon: Bug,
          className: "bg-yellow-100 text-yellow-800 border-yellow-200 hover:bg-yellow-100",
        };
      case "mold":
        return {
          icon: AlertTriangle,
          className: "bg-red-100 text-red-800 border-red-200 hover:bg-red-100",
        };
      default:
        return {
          icon: ShieldCheck,
          className: "bg-gray-100 text-gray-800 border-gray-200 hover:bg-gray-100",
        };
    }
  };

  const props = getProps();
  const Icon = props.icon;

  return (
    <Badge 
      variant="outline" 
      className={cn(
        props.className,
        size === "sm" ? "px-2 py-0.5 text-xs" : size === "lg" ? "px-4 py-1.5 text-base" : "px-3 py-1 text-sm",
        "flex items-center gap-1.5 font-semibold",
        className
      )}
    >
      <Icon className={cn(
        size === "sm" ? "w-3 h-3" : size === "lg" ? "w-5 h-5" : "w-4 h-4"
      )} />
      {label}
    </Badge>
  );
}
