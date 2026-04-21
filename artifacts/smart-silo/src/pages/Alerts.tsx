import { useListAlerts, getListAlertsQueryKey, AlertSeverity } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle, AlertTriangle, Info, BellRing, Activity } from "lucide-react";
import { format } from "date-fns";
import { ar } from "date-fns/locale";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export default function Alerts() {
  const { data: alerts, isLoading } = useListAlerts(
    { limit: 50 },
    {
      query: {
        queryKey: getListAlertsQueryKey({ limit: 50 }),
        refetchInterval: 30000
      }
    }
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-10 w-32" />
        </div>
        <div className="space-y-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (!alerts || alerts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-4">
        <div className="bg-primary/10 p-4 rounded-full">
          <BellRing className="w-12 h-12 text-primary opacity-80" />
        </div>
        <h2 className="text-2xl font-bold text-foreground">لا توجد تنبيهات</h2>
        <p className="text-muted-foreground max-w-md">
          حالة الصومعة مستقرة ولا توجد أي تحذيرات أو توصيات في الوقت الحالي.
        </p>
      </div>
    );
  }

  const getAlertStyle = (severity: AlertSeverity) => {
    switch (severity) {
      case "info":
        return {
          icon: Info,
          cardClass: "border-blue-200 bg-blue-50/30",
          iconClass: "text-blue-600 bg-blue-100",
          titleClass: "text-blue-900"
        };
      case "warning":
        return {
          icon: AlertTriangle,
          cardClass: "border-yellow-200 bg-yellow-50/30",
          iconClass: "text-yellow-600 bg-yellow-100",
          titleClass: "text-yellow-900"
        };
      case "critical":
        return {
          icon: AlertCircle,
          cardClass: "border-red-200 bg-red-50/30",
          iconClass: "text-red-600 bg-red-100",
          titleClass: "text-red-900"
        };
      default:
        return {
          icon: Activity,
          cardClass: "border-gray-200 bg-gray-50/30",
          iconClass: "text-gray-600 bg-gray-100",
          titleClass: "text-gray-900"
        };
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">سجل التنبيهات</h1>
          <p className="text-muted-foreground">أحدث التحذيرات والتوصيات الخاصة بالصومعة</p>
        </div>
        <div className="bg-primary/10 text-primary px-3 py-1 rounded-full text-sm font-medium">
          {alerts.length} تنبيه
        </div>
      </div>

      <div className="space-y-4">
        {alerts.map((alert, index) => {
          const style = getAlertStyle(alert.severity);
          const Icon = style.icon;
          
          return (
            <motion.div
              key={alert.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.05 }}
            >
              <Card className={cn("overflow-hidden border transition-colors hover:bg-muted/30", style.cardClass)}>
                <CardContent className="p-4 sm:p-6 flex gap-4">
                  <div className={cn("p-3 rounded-full h-fit shrink-0", style.iconClass)}>
                    <Icon className="w-6 h-6" />
                  </div>
                  
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h3 className={cn("font-semibold text-lg leading-tight", style.titleClass)}>
                        {alert.title_ar}
                      </h3>
                      <span className="text-xs font-medium text-muted-foreground whitespace-nowrap bg-background/50 px-2 py-1 rounded-md border" dir="ltr">
                        {format(new Date(alert.created_at), "PPpp", { locale: ar })}
                      </span>
                    </div>
                    
                    <p className="text-muted-foreground leading-relaxed text-sm sm:text-base">
                      {alert.message_ar}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
