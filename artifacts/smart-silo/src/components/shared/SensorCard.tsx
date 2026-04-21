import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ReactNode } from "react";

interface SensorCardProps {
  title: string;
  value: number | string | undefined;
  unit: string;
  icon: ReactNode;
  trend?: "up" | "down" | "stable";
  className?: string;
  alert?: boolean;
}

export function SensorCard({ title, value, unit, icon, className, alert }: SensorCardProps) {
  return (
    <Card className={cn("overflow-hidden transition-all", alert && "border-destructive/50 shadow-sm shadow-destructive/10", className)}>
      <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className={cn("p-2 rounded-full", alert ? "bg-destructive/10 text-destructive" : "bg-primary/5 text-primary")}>
          {icon}
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-baseline gap-1">
          <div className="text-2xl font-bold tracking-tight">
            {value !== undefined ? value : "—"}
          </div>
          {value !== undefined && <span className="text-sm font-medium text-muted-foreground">{unit}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
