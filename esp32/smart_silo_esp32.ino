/*
 * الصومعة الذكية - كود ESP32 الحقيقي (مع حساس MG811)
 * --------------------------------------------------
 * يقرأ من حساسات حقيقية ويستنتج رطوبة الحبوب
 * عبر معادلة Modified Henderson (ASAE D245.6)
 * ثم يرسلها إلى الموقع ويعرض الرد على Serial Monitor.
 *
 * الحساسات:
 *  - DHT22 داخل الصومعة  -> GPIO 4
 *  - DHT22 خارج الصومعة  -> GPIO 5
 *  - MG811 لقياس CO2      -> Analog Out -> GPIO 34 (ADC1_CH6)
 *
 * المكتبات المطلوبة (ثبّتها من Library Manager):
 *  - DHT sensor library  (by Adafruit)
 *  - Adafruit Unified Sensor
 *  - ArduinoJson         (by Benoit Blanchon)
 *
 * ملاحظة هامة عن MG811:
 *  - يعمل بـ 6V (مدخل VH للسخّان). يمكن استخدام 5V لكن أداؤه يضعف.
 *  - يحتاج تسخين 1-3 دقائق قبل الاستقرار.
 *  - الإشارة تماثلية وعكسية: كلما زاد CO2 انخفضت الفولتية.
 *  - يحتاج معايرة بنقطتين (400ppm في هواء نقي + قيمة معروفة ثانية).
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <math.h>

// ============= إعدادات قابلة للتعديل =============
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

const char* SERVER_URL    = "https://db65208c-145c-495c-aee8-50cbe4bdc1e0-00-zbsms1fibu3z.janeway.replit.dev/api/data";

const unsigned long SEND_INTERVAL_MS = 30000;  // كل 30 ثانية
const unsigned long WARMUP_MS        = 120000; // تسخين MG811 لمدة دقيقتين

// أرقام الأطراف (Pins)
#define DHT_INSIDE_PIN   4
#define DHT_OUTSIDE_PIN  5
#define DHT_TYPE         DHT22
#define MG811_PIN        34   // ADC1_CH6 (input only)

// ثوابت معادلة Modified Henderson للقمح (ASAE D245.6)
const float HENDERSON_A = 2.3007e-5f;
const float HENDERSON_B = 2.2857f;
const float HENDERSON_C = 55.815f;
const float GRAIN_EMA_ALPHA = 0.05f;

// ----------- معايرة MG811 -----------
// يجب معايرة هذه القيم لحساسك بالتحديد:
//   1) ضع الحساس في هواء نقي خارجي ~30 دقيقة، اقرأ الفولتية -> V400
//   2) ضع الحساس قرب نَفَس إنسان (يحتوي ~40000 ppm) أو
//      في غرفة مغلقة لساعات -> ستحصل على V عند ppm معروف.
//   كقيم بدائية تقريبية (Datasheet) عند 6V heater:
const float MG811_V400  = 0.450f;   // فولتية الخرج عند 400 ppm
const float MG811_V1000 = 0.350f;   // فولتية الخرج عند 1000 ppm

// ESP32 ADC: 12-bit (0..4095) -> 0..3.3V (مع تخفيف ATTEN_DB_11)
const float ADC_VREF       = 3.3f;
const int   ADC_RESOLUTION = 4095;
const int   ADC_SAMPLES    = 32;     // متوسط 32 عيّنة لتقليل الضوضاء

// تنعيم لقراءات CO2 (الحساس المتذبذب يستفيد من EMA)
const float CO2_EMA_ALPHA = 0.20f;
// =================================================

DHT dhtInside(DHT_INSIDE_PIN, DHT_TYPE);
DHT dhtOutside(DHT_OUTSIDE_PIN, DHT_TYPE);

// المتغيرات العامة
float g_temperature_inside  = 0;
float g_humidity_inside     = 0;
float g_co2                 = 400.0f;   // قيمة بدائية معقولة
float g_grain_moisture      = 12.0f;
float g_temperature_outside = 0;
float g_humidity_outside    = 0;

bool          g_grain_initialized = false;
bool          g_co2_initialized   = false;
unsigned long lastSendMs = 0;
unsigned long bootMs     = 0;

// -------------------------------------------------
// خوارزمية MG811: تحويل فولتية -> CO2 ppm
// -------------------------------------------------
// منحنى MG811 لوغاريتمي: V يتناقص مع log(ppm).
// نستخدم نقطتي معايرة ونحسب الميل في الفضاء (V vs log10(ppm)):
//     V = m * log10(ppm) + b
//     m = (V1000 - V400) / (log10(1000) - log10(400))
//     b = V400 - m * log10(400)
// عكسياً:
//     log10(ppm) = (V - b) / m
//     ppm = 10 ^ ((V - b) / m)
float voltageToCO2(float voltage) {
  float logP1 = log10f(400.0f);
  float logP2 = log10f(1000.0f);
  float m = (MG811_V1000 - MG811_V400) / (logP2 - logP1);
  if (fabsf(m) < 1e-6f) return -1.0f;   // ميل غير صالح
  float b = MG811_V400 - m * logP1;
  float logPpm = (voltage - b) / m;
  float ppm = powf(10.0f, logPpm);
  // نطاق منطقي
  if (ppm < 350.0f)   ppm = 350.0f;
  if (ppm > 5000.0f)  ppm = 5000.0f;
  return ppm;
}

// قراءة ADC مع متوسّط لتقليل الضوضاء
float readMG811Voltage() {
  long sum = 0;
  for (int i = 0; i < ADC_SAMPLES; i++) {
    sum += analogRead(MG811_PIN);
    delay(2);
  }
  float avg = (float)sum / (float)ADC_SAMPLES;
  return (avg / (float)ADC_RESOLUTION) * ADC_VREF;
}

void readCO2() {
  float v   = readMG811Voltage();
  float ppm = voltageToCO2(v);
  if (ppm <= 0) {
    Serial.println("تحذير: قراءة MG811 غير صالحة");
    return;
  }

  // خلال فترة التسخين، اقرأ لكن لا تعتمد عليها
  if (millis() - bootMs < WARMUP_MS) {
    Serial.printf("[تسخين MG811] V=%.3f -> %.0f ppm (تجاهل)\n", v, ppm);
    g_co2 = ppm;
    return;
  }

  if (!g_co2_initialized) {
    g_co2 = ppm;
    g_co2_initialized = true;
  } else {
    g_co2 = (1.0f - CO2_EMA_ALPHA) * g_co2 + CO2_EMA_ALPHA * ppm;
  }
}

// -------------------------------------------------
// خوارزمية رطوبة الحبوب (Modified Henderson EMC)
// -------------------------------------------------
float computeEMC(float tempC, float rhPercent) {
  if (rhPercent < 1.0f)   rhPercent = 1.0f;
  if (rhPercent > 99.0f)  rhPercent = 99.0f;
  if (tempC    < -20.0f)  tempC    = -20.0f;
  if (tempC    >  60.0f)  tempC    =  60.0f;

  float numerator   = -logf(1.0f - rhPercent / 100.0f);
  float denominator = HENDERSON_A * (tempC + HENDERSON_C);
  if (denominator <= 0) return g_grain_moisture;

  float M_db_decimal = powf(numerator / denominator, 1.0f / HENDERSON_B);
  float M_db_percent = M_db_decimal * 100.0f;
  float M_wb_percent = (M_db_percent / (1.0f + M_db_decimal));

  if (M_wb_percent < 8.0f)  M_wb_percent = 8.0f;
  if (M_wb_percent > 22.0f) M_wb_percent = 22.0f;
  return M_wb_percent;
}

void updateGrainMoisture(float tempC, float rhPercent) {
  float emc = computeEMC(tempC, rhPercent);
  if (!g_grain_initialized) {
    g_grain_moisture = emc;
    g_grain_initialized = true;
  } else {
    g_grain_moisture = (1.0f - GRAIN_EMA_ALPHA) * g_grain_moisture
                     + GRAIN_EMA_ALPHA * emc;
  }
}

// -------------------------------------------------
// قراءة جميع الحساسات
// -------------------------------------------------
bool readSensors() {
  float ti = dhtInside.readTemperature();
  float hi = dhtInside.readHumidity();
  if (isnan(ti) || isnan(hi)) {
    Serial.println("خطأ: فشل قراءة DHT22 الداخلي");
    return false;
  }
  g_temperature_inside = ti;
  g_humidity_inside    = hi;

  float to = dhtOutside.readTemperature();
  float ho = dhtOutside.readHumidity();
  if (isnan(to) || isnan(ho)) {
    Serial.println("تحذير: فشل قراءة DHT22 الخارجي - استخدام آخر قيمة");
  } else {
    g_temperature_outside = to;
    g_humidity_outside    = ho;
  }

  readCO2();
  updateGrainMoisture(g_temperature_inside, g_humidity_inside);
  return true;
}

// -------------------------------------------------
void connectWiFi() {
  Serial.print("الاتصال بشبكة WiFi: ");
  Serial.println(WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 30000) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("تم الاتصال. IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("فشل الاتصال بالـ WiFi.");
  }
}

void sendReading() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("لا يوجد اتصال WiFi، إعادة المحاولة...");
    connectWiFi();
    if (WiFi.status() != WL_CONNECTED) return;
  }

  StaticJsonDocument<384> doc;
  doc["temperature_inside"]  = g_temperature_inside;
  doc["humidity_inside"]     = g_humidity_inside;
  doc["co2"]                 = g_co2;
  doc["grain_moisture"]      = g_grain_moisture;
  doc["temperature_outside"] = g_temperature_outside;
  doc["humidity_outside"]    = g_humidity_outside;

  String body;
  serializeJson(doc, body);

  Serial.println("---------------------------------------");
  Serial.println("القراءة الحالية:");
  Serial.printf("  حرارة داخلية : %.1f °C\n", g_temperature_inside);
  Serial.printf("  رطوبة داخلية : %.1f %%\n", g_humidity_inside);
  Serial.printf("  CO2 (MG811)  : %.0f ppm\n", g_co2);
  Serial.printf("  رطوبة الحبوب : %.2f %% (مُستنتجة)\n", g_grain_moisture);
  Serial.printf("  حرارة خارجية : %.1f °C\n", g_temperature_outside);
  Serial.printf("  رطوبة خارجية : %.1f %%\n", g_humidity_outside);

  HTTPClient http;
  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(15000);

  int code = http.POST(body);
  if (code > 0) {
    String resp = http.getString();
    Serial.printf("HTTP %d\n", code);

    StaticJsonDocument<1024> respDoc;
    DeserializationError err = deserializeJson(respDoc, resp);
    if (!err) {
      const char* status   = respDoc["status"]              | "?";
      const char* labelAr  = respDoc["status_label_ar"]     | "?";
      const char* predict  = respDoc["prediction"]          | "?";
      bool ventilation     = respDoc["ventilation_recommended"] | false;
      const char* urgency  = respDoc["ventilation_urgency"] | "none";
      float risk           = respDoc["risk_score"]          | 0.0f;

      Serial.println(">> رد الخادم:");
      Serial.printf("   الحالة     : %s (%s)\n", status, labelAr);
      Serial.printf("   درجة الخطر : %.0f / 100\n", risk);
      Serial.printf("   التنبؤ     : %s\n", predict);
      Serial.printf("   التهوية    : %s (%s)\n",
                    ventilation ? "نعم" : "لا", urgency);
    } else {
      Serial.println("تعذّر تحليل رد JSON");
      Serial.println(resp);
    }
  } else {
    Serial.printf("فشل الإرسال: %s\n", http.errorToString(code).c_str());
  }
  http.end();
}

// -------------------------------------------------
void setup() {
  Serial.begin(115200);
  delay(500);
  bootMs = millis();
  Serial.println("\n=== الصومعة الذكية - ESP32 (DHT22 + MG811) ===");

  dhtInside.begin();
  dhtOutside.begin();

  // إعداد ADC للمدى الكامل 0..3.3V
  analogReadResolution(12);
  analogSetPinAttenuation(MG811_PIN, ADC_11db);

  Serial.println("بدء تسخين MG811 (~دقيقتان)...");
  connectWiFi();

  delay(2500);
  readSensors();
}

void loop() {
  unsigned long now = millis();
  if (lastSendMs == 0 || now - lastSendMs >= SEND_INTERVAL_MS) {
    lastSendMs = now;
    if (readSensors()) {
      sendReading();
    }
  }
  delay(100);
}
