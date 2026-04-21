import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Terminal, Code, Server, Network } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { motion } from "framer-motion";

interface EndpointDocProps {
  method: "GET" | "POST";
  path: string;
  title: string;
  description: string;
  exampleRequest?: string;
  exampleResponse: string;
}

function EndpointDoc({ method, path, title, description, exampleRequest, exampleResponse }: EndpointDocProps) {
  const isPost = method === "POST";
  
  return (
    <Card className="overflow-hidden border-muted shadow-sm">
      <div className={`flex flex-col sm:flex-row border-b px-6 py-4 items-start sm:items-center gap-4 ${isPost ? "bg-blue-50/30" : "bg-green-50/30"}`}>
        <div className="flex items-center gap-3">
          <Badge variant={isPost ? "default" : "secondary"} className={isPost ? "bg-blue-600 hover:bg-blue-700" : "bg-green-600 text-white hover:bg-green-700"}>
            {method}
          </Badge>
          <code className="text-sm font-bold font-mono text-foreground" dir="ltr">{path}</code>
        </div>
        <div className="sm:mr-auto">
          <h3 className="font-semibold text-base">{title}</h3>
        </div>
      </div>
      
      <CardContent className="p-0">
        <div className="p-6 border-b border-muted bg-card">
          <p className="text-muted-foreground">{description}</p>
        </div>
        
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse border-muted bg-slate-950 text-slate-50">
          {exampleRequest && (
            <div className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-slate-400 text-sm font-medium">
                <Network className="w-4 h-4" />
                <span>الطلب (Request Payload)</span>
              </div>
              <ScrollArea className="h-48 w-full rounded-md border border-slate-800 bg-slate-900/50 p-4">
                <pre className="text-sm font-mono leading-relaxed" dir="ltr">
                  <code className="text-green-400">{exampleRequest}</code>
                </pre>
              </ScrollArea>
            </div>
          )}
          
          <div className={`p-6 space-y-3 ${!exampleRequest ? "lg:col-span-2" : ""}`}>
            <div className="flex items-center gap-2 text-slate-400 text-sm font-medium">
              <Server className="w-4 h-4" />
              <span>الرد (Response JSON)</span>
            </div>
            <ScrollArea className="h-48 w-full rounded-md border border-slate-800 bg-slate-900/50 p-4">
              <pre className="text-sm font-mono leading-relaxed" dir="ltr">
                <code className="text-blue-400">{exampleResponse}</code>
              </pre>
            </ScrollArea>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function ApiDocs() {
  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1
      }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.4 }
    }
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <div className="space-y-4 bg-primary/5 p-8 rounded-2xl border border-primary/10">
        <div className="flex items-center gap-4">
          <div className="bg-primary p-3 rounded-xl text-primary-foreground">
            <Terminal className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-primary">توثيق واجهة برمجة التطبيقات (API)</h1>
            <p className="text-muted-foreground mt-1 text-lg">دليل ربط أجهزة ESP32 ومستشعرات الصومعة مع المنصة</p>
          </div>
        </div>
        <p className="text-foreground leading-relaxed mt-4">
          توفر هذه الواجهة نقاط اتصال (Endpoints) لاستقبال قراءات المستشعرات من أجهزة إنترنت الأشياء (IoT) 
          وكذلك جلب البيانات والتنبؤات والتوصيات لعرضها في تطبيقات أخرى.
          جميع الردود تأتي بصيغة <code>application/json</code>.
        </p>
      </div>

      <motion.div 
        className="space-y-6"
        variants={containerVariants}
        initial="hidden"
        animate="visible"
      >
        <motion.div variants={itemVariants}>
          <h2 className="text-2xl font-bold flex items-center gap-2 border-b pb-2 mb-6">
            <Code className="w-6 h-6 text-primary" />
            إرسال القراءات (Ingestion)
          </h2>
          <EndpointDoc 
            method="POST"
            path="/api/data"
            title="استقبال قراءة من ESP32"
            description="نقطة الاتصال الرئيسية المخصصة لأجهزة ESP32 لإرسال القراءات الحالية للمستشعرات. يمكن إرسالها بشكل دوري (مثلاً كل 10 دقائق)."
            exampleRequest={`{
  "temperature_inside": 28.5,
  "humidity_inside": 62.0,
  "co2": 550,
  "grain_moisture": 13.5,
  "temperature_outside": 32.1,
  "humidity_outside": 45.0
}`}
            exampleResponse={`{
  "stored": true,
  "status": "healthy",
  "status_label_ar": "سليمة",
  "prediction": "الظروف مستقرة ولا يتوقع حدوث مشاكل.",
  "ventilation_recommended": false
}`}
          />
        </motion.div>

        <motion.div variants={itemVariants} className="pt-8">
          <h2 className="text-2xl font-bold flex items-center gap-2 border-b pb-2 mb-6">
            <Code className="w-6 h-6 text-primary" />
            جلب البيانات (Retrieval)
          </h2>
          <div className="space-y-6">
            <EndpointDoc 
              method="GET"
              path="/api/dashboard/summary"
              title="ملخص لوحة التحكم"
              description="يجلب ملخصاً شاملاً للوحة التحكم يتضمن أحدث قراءة، حالة الصومعة، توصية التهوية، وعدد التنبيهات."
              exampleResponse={`{
  "latest": {
    "id": 105,
    "timestamp": "2024-05-15T14:30:00Z",
    "temperature_inside": 28.5,
    "humidity_inside": 62.0,
    ...
  },
  "status": { ... },
  "ventilation": { ... },
  "totals": { "readings_count": 105, ... },
  "recent_alerts": []
}`}
            />
            
            <EndpointDoc 
              method="GET"
              path="/api/data?hours=24"
              title="سجل القراءات"
              description="يجلب قائمة القراءات التاريخية. يمكن تمرير بارامتر `hours` لتحديد النطاق الزمني."
              exampleResponse={`[
  {
    "id": 105,
    "timestamp": "2024-05-15T14:30:00Z",
    "temperature_inside": 28.5,
    "humidity_inside": 62.0,
    "co2": 550,
    "grain_moisture": 13.5,
    "temperature_outside": 32.1,
    "humidity_outside": 45.0
  },
  {
    "id": 104,
    ...
  }
]`}
            />

            <EndpointDoc 
              method="GET"
              path="/api/status"
              title="حالة الصومعة"
              description="يجلب الحالة الحالية للحبوب (سليمة، نشاط حشري، عفن) مع احتمالات نماذج التعلم الآلي."
              exampleResponse={`{
  "status": "healthy",
  "status_label_ar": "سليمة",
  "probabilities": {
    "healthy": 0.85,
    "insect_activity": 0.10,
    "mold": 0.05
  },
  "reading": { ... },
  "ventilation_recommended": false,
  "prediction_message": "الظروف مستقرة."
}`}
            />

            <EndpointDoc 
              method="GET"
              path="/api/predict"
              title="تنبؤات المستقبل"
              description="يعيد التوقعات للمتغيرات البيئية لـ 24 ساعة قادمة ومستوى الخطر المتوقع."
              exampleResponse={`{
  "generated_at": "2024-05-15T14:30:00Z",
  "horizon_hours": 24,
  "predicted_status": "healthy",
  "risk_message_ar": "من المتوقع استقرار الظروف البيئية.",
  "points": [
    {
      "timestamp": "2024-05-15T15:00:00Z",
      "temperature_inside": 28.6,
      "humidity_inside": 62.1,
      "co2": 555,
      "grain_moisture": 13.5
    },
    ...
  ]
}`}
            />

            <EndpointDoc 
              method="GET"
              path="/api/ventilation"
              title="توصيات التهوية"
              description="يحلل القراءات الداخلية والخارجية لتحديد ما إذا كان تشغيل المراوح مفيداً."
              exampleResponse={`{
  "recommended": true,
  "reason_ar": "درجة الحرارة الخارجية أقل، مما يساعد على تبريد الحبوب دون زيادة الرطوبة.",
  "temperature_inside": 30.5,
  "temperature_outside": 25.0,
  "humidity_inside": 65.0,
  "humidity_outside": 50.0
}`}
            />

            <EndpointDoc 
              method="GET"
              path="/api/alerts"
              title="سجل التنبيهات"
              description="يجلب قائمة بأحدث التحذيرات والتوصيات التي أصدرها النظام."
              exampleResponse={`[
  {
    "id": 1,
    "created_at": "2024-05-14T10:15:00Z",
    "severity": "warning",
    "status": "insect_activity",
    "title_ar": "ارتفاع مستويات CO2",
    "message_ar": "تم رصد ارتفاع غير طبيعي في مستويات ثاني أكسيد الكربون، قد يدل على نشاط حشري."
  }
]`}
            />
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}
