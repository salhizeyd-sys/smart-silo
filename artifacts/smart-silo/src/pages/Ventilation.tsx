import { useGetVentilation, getGetVentilationQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Thermometer, Droplets, Wind, Fan, AlertCircle, CheckCircle2 } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export default function Ventilation() {
  const { data: ventilation, isLoading } = useGetVentilation({
    query: {
      queryKey: getGetVentilationQueryKey(),
      refetchInterval: 15000
    }
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!ventilation) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-4">
        <div className="bg-primary/10 p-4 rounded-full">
          <Fan className="w-12 h-12 text-primary opacity-80" />
        </div>
        <h2 className="text-2xl font-bold text-foreground">بيانات التهوية غير متاحة</h2>
        <p className="text-muted-foreground max-w-md">
          تعذر جلب توصيات التهوية في الوقت الحالي. يرجى التأكد من عمل مستشعرات الحرارة والرطوبة الداخلية والخارجية.
        </p>
      </div>
    );
  }

  const { recommended, reason_ar, temperature_inside, temperature_outside, humidity_inside, humidity_outside } = ventilation;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <Card className={cn(
          "overflow-hidden border-2 transition-all",
          recommended ? "border-blue-500/50 shadow-md shadow-blue-500/10 bg-blue-50/30" : "border-muted shadow-sm"
        )}>
          <CardContent className="p-8 flex flex-col md:flex-row items-center gap-8 text-center md:text-right">
            <div className={cn(
              "p-6 rounded-full",
              recommended ? "bg-blue-100 text-blue-600" : "bg-muted text-muted-foreground"
            )}>
              <Fan className={cn("w-16 h-16", recommended && "animate-spin duration-3000")} />
            </div>
            
            <div className="space-y-4 flex-1">
              <div className="space-y-2">
                <h2 className={cn(
                  "text-3xl font-bold tracking-tight",
                  recommended ? "text-blue-900" : "text-foreground"
                )}>
                  {recommended ? "ينصح بتشغيل التهوية" : "التهوية غير منصوح بها حالياً"}
                </h2>
                <div className="flex items-center justify-center md:justify-start gap-2 text-lg text-muted-foreground">
                  {recommended ? <CheckCircle2 className="w-5 h-5 text-blue-500" /> : <AlertCircle className="w-5 h-5" />}
                  <span>السبب: {reason_ar}</span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
      >
        <Card>
          <CardHeader>
            <CardTitle>مقارنة الظروف البيئية</CardTitle>
            <CardDescription>مقارنة بين الداخل والخارج لتحديد جدوى التهوية</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Inside */}
              <div className="space-y-4 p-6 bg-primary/5 rounded-xl border border-primary/10">
                <div className="flex items-center gap-3 border-b border-primary/10 pb-4">
                  <div className="bg-primary/10 p-2 rounded-lg">
                    <Wind className="w-6 h-6 text-primary" />
                  </div>
                  <h3 className="text-xl font-semibold text-primary-foreground text-primary">البيئة الداخلية</h3>
                </div>
                
                <div className="space-y-4 pt-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Thermometer className="w-5 h-5" />
                      <span>درجة الحرارة</span>
                    </div>
                    <span className="text-2xl font-bold font-mono" dir="ltr">{temperature_inside.toFixed(1)} °C</span>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Droplets className="w-5 h-5" />
                      <span>الرطوبة النسبية</span>
                    </div>
                    <span className="text-2xl font-bold font-mono" dir="ltr">{humidity_inside.toFixed(1)} %</span>
                  </div>
                </div>
              </div>
              
              {/* Outside */}
              <div className="space-y-4 p-6 bg-muted/30 rounded-xl border">
                <div className="flex items-center gap-3 border-b pb-4">
                  <div className="bg-muted p-2 rounded-lg">
                    <Wind className="w-6 h-6 text-muted-foreground" />
                  </div>
                  <h3 className="text-xl font-semibold">البيئة الخارجية</h3>
                </div>
                
                <div className="space-y-4 pt-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Thermometer className="w-5 h-5" />
                      <span>درجة الحرارة</span>
                    </div>
                    <span className="text-2xl font-bold font-mono" dir="ltr">{temperature_outside.toFixed(1)} °C</span>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Droplets className="w-5 h-5" />
                      <span>الرطوبة النسبية</span>
                    </div>
                    <span className="text-2xl font-bold font-mono" dir="ltr">{humidity_outside.toFixed(1)} %</span>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="mt-8 p-4 bg-muted/50 rounded-lg text-sm text-muted-foreground">
              <p className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>
                  <strong>مبدأ عمل التهوية:</strong> يتم النصح بالتهوية عندما تكون حرارة الهواء الخارجي أقل من الحرارة الداخلية، بشرط ألا تؤدي رطوبة الهواء الخارجي إلى زيادة رطوبة الحبوب، أو إذا كان من الضروري خفض مستويات ثاني أكسيد الكربون.
                </span>
              </p>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
