import { 
  useGetDashboardSummary, 
  getGetDashboardSummaryQueryKey,
  useListReadings,
  getListReadingsQueryKey
} from "@workspace/api-client-react";
import { SensorCard } from "@/components/shared/SensorCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Thermometer, Droplets, Wind, Droplet, AlertTriangle, Wind as WindIcon, Activity, TrendingUp, TrendingDown, Minus, ShieldAlert, Info } from "lucide-react";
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

function RiskScoreBadge({ score }: { score: number }) {
  const tone =
    score >= 70
      ? "bg-red-100 text-red-800 border-red-200"
      : score >= 40
      ? "bg-amber-100 text-amber-800 border-amber-200"
      : "bg-emerald-100 text-emerald-800 border-emerald-200";
  return (
    <Badge variant="outline" className={`text-base px-4 py-1.5 border ${tone}`}>
      {score.toFixed(0)} / 100
    </Badge>
  );
}

function TrendRow({ label, value, unit }: { label: string; value: number; unit: string }) {
  const Icon = value > 0.05 ? TrendingUp : value < -0.05 ? TrendingDown : Minus;
  const color =
    value > 0.05 ? "text-red-600" : value < -0.05 ? "text-emerald-600" : "text-muted-foreground";
  const sign = value > 0 ? "+" : "";
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={`flex items-center gap-1.5 font-semibold ${color}`}>
        <Icon className="w-4 h-4" />
        <span dir="ltr">{sign}{value.toFixed(2)}</span>
        <span className="text-xs text-muted-foreground font-normal">{unit}</span>
      </span>
    </div>
  );
}

export default function Dashboard() {
  const { data: summary, isLoading: isLoadingSummary } = useGetDashboardSummary({
    query: {
      queryKey: getGetDashboardSummaryQueryKey(),
      refetchInterval: 15000
    }
  });

  const { data: readings, isLoading: isLoadingReadings } = useListReadings(
    { hours: 24 },
    {
      query: {
        queryKey: getListReadingsQueryKey({ hours: 24 }),
        refetchInterval: 60000
      }
    }
  );

  if (isLoadingSummary) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-32 w-full" />
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!summary || !summary.latest) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-4">
        <div className="bg-primary/10 p-4 rounded-full">
          <Activity className="w-12 h-12 text-primary opacity-80" />
        </div>
        <h2 className="text-2xl font-bold text-foreground">لا توجد بيانات بعد</h2>
        <p className="text-muted-foreground max-w-md">
          ابدأ بإرسال قراءات من جهاز ESP32 لتبدأ المنصة بعرض وتحليل البيانات.
        </p>
      </div>
    );
  }

  const { status, ventilation, latest } = summary;

  // Format chart data
  const chartData = readings?.slice().reverse().map(r => ({
    time: format(new Date(r.timestamp), "HH:mm", { locale: ar }),
    temperature_inside: r.temperature_inside,
    humidity_inside: r.humidity_inside,
    co2: r.co2,
    grain_moisture: r.grain_moisture
  })) || [];

  return (
    <div className="space-y-6">
      {/* Hero Status Section */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <Card className="overflow-hidden border-none shadow-md bg-gradient-to-br from-card to-muted/30">
          <CardContent className="p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2">
              <h2 className="text-3xl font-bold tracking-tight">الحالة الحالية للصومعة</h2>
              <div className="flex items-center gap-2 text-muted-foreground">
                <span dir="ltr">
                  {format(new Date(latest.timestamp), "PPpp", { locale: ar })}
                </span>
                <span>•</span>
                <span>آخر تحديث</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="flex flex-col gap-1 items-start sm:items-end">
                <span className="text-sm font-medium text-muted-foreground">التصنيف</span>
                <StatusBadge 
                  status={status.status} 
                  label={status.status_label_ar} 
                  size="lg"
                />
              </div>
              
              {ventilation.recommended && (
                <div className="flex flex-col gap-1 items-start sm:items-end">
                  <span className="text-sm font-medium text-muted-foreground">توصية</span>
                  <Badge variant="default" className={`text-base px-4 py-1.5 flex items-center gap-1.5 border ${
                    ventilation.urgency === "urgent"
                      ? "bg-red-100 text-red-800 hover:bg-red-200 border-red-200"
                      : "bg-blue-100 text-blue-800 hover:bg-blue-200 border-blue-200"
                  }`}>
                    <WindIcon className="w-5 h-5" />
                    {ventilation.urgency === "urgent" ? "تهوية فورية مطلوبة" : "ينصح بالتهوية"}
                  </Badge>
                </div>
              )}

              <div className="flex flex-col gap-1 items-start sm:items-end">
                <span className="text-sm font-medium text-muted-foreground">درجة الخطر</span>
                <RiskScoreBadge score={status.risk_score} />
              </div>
            </div>
          </CardContent>
          
          <div className="bg-muted/50 px-6 py-3 border-t flex flex-wrap gap-4 md:gap-8">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">احتمالية صحية:</span>
              <span className="font-semibold text-green-700">{(status.probabilities.healthy * 100).toFixed(1)}%</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">نشاط حشري:</span>
              <span className="font-semibold text-yellow-700">{(status.probabilities.insect_activity * 100).toFixed(1)}%</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">احتمال عفن:</span>
              <span className="font-semibold text-red-700">{(status.probabilities.mold * 100).toFixed(1)}%</span>
            </div>
          </div>
        </Card>
      </motion.div>

      {status.prediction_message && (
        <Alert className="bg-primary/5 border-primary/20">
          <AlertTriangle className="h-4 w-4 text-primary" />
          <AlertTitle className="text-primary font-semibold">تنبؤ النظام</AlertTitle>
          <AlertDescription className="text-primary/80">
            {status.prediction_message}
          </AlertDescription>
        </Alert>
      )}

      {/* Reasons + Trends row */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.05 }}
        className="grid grid-cols-1 lg:grid-cols-3 gap-4"
      >
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-primary" />
              أسباب القرار
            </CardTitle>
            <CardDescription>
              توضيح للعوامل التي أدّت إلى التصنيف ودرجة الخطر الحالية
            </CardDescription>
          </CardHeader>
          <CardContent>
            {status.reasons && status.reasons.length > 0 ? (
              <ul className="space-y-2">
                {status.reasons.map((r: string, i: number) => (
                  <li key={i} className="flex items-start gap-2 text-sm leading-relaxed">
                    <Info className="w-4 h-4 mt-0.5 text-primary shrink-0" />
                    <span className="text-foreground/90">{r}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">لا توجد ملاحظات.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-primary" />
              اتجاهات (آخر {status.trends.window_hours.toFixed(0)} ساعة)
            </CardTitle>
            <CardDescription>معدّل التغيّر في القراءات الأساسية</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <TrendRow
              label="الحرارة الداخلية"
              value={status.trends.temperature_inside_per_hour}
              unit="°م/ساعة"
            />
            <TrendRow
              label="الرطوبة الداخلية"
              value={status.trends.humidity_inside_per_hour}
              unit="%/ساعة"
            />
            <TrendRow
              label="ثاني أكسيد الكربون"
              value={status.trends.co2_per_hour}
              unit="ppm/ساعة"
            />
            <TrendRow
              label="رطوبة الحبوب"
              value={status.trends.grain_moisture_per_day}
              unit="%/يوم"
            />
          </CardContent>
        </Card>
      </motion.div>

      {ventilation.recommended && (
        <Alert className={
          ventilation.urgency === "urgent"
            ? "bg-red-50 border-red-200"
            : "bg-blue-50 border-blue-200"
        }>
          <WindIcon className={`h-4 w-4 ${ventilation.urgency === "urgent" ? "text-red-700" : "text-blue-700"}`} />
          <AlertTitle className={ventilation.urgency === "urgent" ? "text-red-800" : "text-blue-800"}>
            {ventilation.urgency === "urgent" ? "تهوية فورية مطلوبة" : "تهوية موصى بها"}
          </AlertTitle>
          <AlertDescription className={ventilation.urgency === "urgent" ? "text-red-900/80" : "text-blue-900/80"}>
            {ventilation.reason_ar}
          </AlertDescription>
        </Alert>
      )}

      {/* Sensor Grid */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
        className="grid grid-cols-2 lg:grid-cols-3 gap-4"
      >
        <SensorCard 
          title="حرارة داخلية" 
          value={latest.temperature_inside.toFixed(1)} 
          unit="°C" 
          icon={<Thermometer className="w-5 h-5" />} 
          alert={latest.temperature_inside > 30}
        />
        <SensorCard 
          title="رطوبة داخلية" 
          value={latest.humidity_inside.toFixed(1)} 
          unit="%" 
          icon={<Droplets className="w-5 h-5" />} 
          alert={latest.humidity_inside > 65}
        />
        <SensorCard 
          title="رطوبة الحبوب" 
          value={latest.grain_moisture.toFixed(1)} 
          unit="%" 
          icon={<Droplet className="w-5 h-5" />} 
          alert={latest.grain_moisture > 14}
        />
        <SensorCard 
          title="مستوى CO2" 
          value={latest.co2.toFixed(0)} 
          unit="ppm" 
          icon={<Wind className="w-5 h-5" />} 
          alert={latest.co2 > 800}
        />
        <SensorCard 
          title="حرارة خارجية" 
          value={latest.temperature_outside.toFixed(1)} 
          unit="°C" 
          icon={<Thermometer className="w-5 h-5" />} 
        />
        <SensorCard 
          title="رطوبة خارجية" 
          value={latest.humidity_outside.toFixed(1)} 
          unit="%" 
          icon={<Droplets className="w-5 h-5" />} 
        />
      </motion.div>

      {/* Charts */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.2 }}
      >
        <Card>
          <CardHeader>
            <CardTitle>اتجاهات القراءات (24 ساعة)</CardTitle>
            <CardDescription>تطور الحرارة، الرطوبة، ومستوى ثاني أكسيد الكربون داخل الصومعة</CardDescription>
          </CardHeader>
          <CardContent>
            {!isLoadingReadings && chartData.length > 0 ? (
              <div className="h-[350px] w-full" dir="ltr">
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
                    <Line yAxisId="left" type="monotone" dataKey="temperature_inside" name="الحرارة (°C)" stroke="hsl(var(--chart-3))" strokeWidth={2} dot={false} activeDot={{ r: 6 }} />
                    <Line yAxisId="left" type="monotone" dataKey="humidity_inside" name="الرطوبة (%)" stroke="hsl(var(--chart-4))" strokeWidth={2} dot={false} activeDot={{ r: 6 }} />
                    <Line yAxisId="right" type="monotone" dataKey="co2" name="CO2 (ppm)" stroke="hsl(var(--chart-1))" strokeWidth={2} dot={false} activeDot={{ r: 6 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[350px] flex items-center justify-center">
                <Skeleton className="w-full h-full" />
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
