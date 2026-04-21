import { useGetPrediction, getGetPredictionQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertTriangle, ShieldCheck, Bug, Activity } from "lucide-react";
import { format } from "date-fns";
import { ar } from "date-fns/locale";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from "recharts";
import { motion } from "framer-motion";

export default function Predict() {
  const { data: prediction, isLoading } = useGetPrediction({
    query: {
      queryKey: getGetPredictionQueryKey(),
      refetchInterval: 60000
    }
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-[400px] w-full" />
      </div>
    );
  }

  if (!prediction || prediction.points.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-4">
        <div className="bg-primary/10 p-4 rounded-full">
          <Activity className="w-12 h-12 text-primary opacity-80" />
        </div>
        <h2 className="text-2xl font-bold text-foreground">لا توجد تنبؤات متاحة</h2>
        <p className="text-muted-foreground max-w-md">
          يحتاج النظام إلى مزيد من البيانات لإنشاء تنبؤات دقيقة.
        </p>
      </div>
    );
  }

  const chartData = prediction.points.map(p => ({
    time: format(new Date(p.timestamp), "HH:mm", { locale: ar }),
    temperature_inside: p.temperature_inside,
    humidity_inside: p.humidity_inside,
    co2: p.co2,
    grain_moisture: p.grain_moisture
  }));

  const getAlertProps = () => {
    switch (prediction.predicted_status) {
      case "healthy":
        return {
          icon: ShieldCheck,
          className: "bg-green-50 border-green-200",
          titleClass: "text-green-800",
          descClass: "text-green-700"
        };
      case "insect_activity":
        return {
          icon: Bug,
          className: "bg-yellow-50 border-yellow-200",
          titleClass: "text-yellow-800",
          descClass: "text-yellow-700"
        };
      case "mold":
        return {
          icon: AlertTriangle,
          className: "bg-red-50 border-red-200",
          titleClass: "text-red-800",
          descClass: "text-red-700"
        };
      default:
        return {
          icon: Activity,
          className: "bg-gray-50 border-gray-200",
          titleClass: "text-gray-800",
          descClass: "text-gray-700"
        };
    }
  };

  const alertProps = getAlertProps();
  const AlertIcon = alertProps.icon;

  return (
    <div className="space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <Alert className={alertProps.className}>
          <AlertIcon className={`h-5 w-5 ${alertProps.titleClass}`} />
          <AlertTitle className={`font-semibold text-lg ${alertProps.titleClass}`}>
            توقعات الـ {prediction.horizon_hours} ساعة القادمة
          </AlertTitle>
          <AlertDescription className={`mt-2 ${alertProps.descClass}`}>
            {prediction.risk_message_ar}
            <div className="mt-2 text-xs opacity-70">
              تم الإنشاء: <span dir="ltr">{format(new Date(prediction.generated_at), "PPpp", { locale: ar })}</span>
            </div>
          </AlertDescription>
        </Alert>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
      >
        <Card>
          <CardHeader>
            <CardTitle>المنحنيات المتوقعة</CardTitle>
            <CardDescription>مسار المتغيرات البيئية داخل الصومعة</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[400px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} vertical={false} />
                  <XAxis 
                    dataKey="time" 
                    tick={{ fontSize: 12 }} 
                    tickLine={false}
                    axisLine={false}
                    minTickGap={30}
                  />
                  <YAxis 
                    yAxisId="left" 
                    tick={{ fontSize: 12 }} 
                    tickLine={false}
                    axisLine={false}
                    width={40}
                  />
                  <YAxis 
                    yAxisId="right" 
                    orientation="right" 
                    tick={{ fontSize: 12 }} 
                    tickLine={false}
                    axisLine={false}
                    width={40}
                  />
                  <Tooltip 
                    contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                    labelStyle={{ fontWeight: 'bold', marginBottom: '4px' }}
                  />
                  <Legend wrapperStyle={{ paddingTop: '20px' }} />
                  <Line yAxisId="left" type="monotone" dataKey="temperature_inside" name="الحرارة المتوقعة (°C)" stroke="hsl(var(--chart-3))" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                  <Line yAxisId="left" type="monotone" dataKey="humidity_inside" name="الرطوبة المتوقعة (%)" stroke="hsl(var(--chart-4))" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                  <Line yAxisId="right" type="monotone" dataKey="co2" name="CO2 المتوقع (ppm)" stroke="hsl(var(--chart-1))" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                  <Line yAxisId="left" type="monotone" dataKey="grain_moisture" name="رطوبة الحبوب (%)" stroke="hsl(var(--chart-2))" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
