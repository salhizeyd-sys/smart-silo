/*
 * الصومعة الذكية - كود ESP32 الحقيقي
 * --------------------------------------------------
 * يقرأ من حساسات حقيقية ويستنتج رطوبة الحبوب
 * عبر معادلة Modified Henderson (ASAE D245.6)
 * ثم يرسلها إلى الموقع ويعرض الرد على Serial Monitor.
 *
 * الحساسات:
 *  - DHT22 داخل الصومعة  -> GPIO 4
 *  - DHT22 خارج الصومعة  -> GPIO 5
 *  - MH-Z19B (CO2 NDIR)  -> UART2:  TX=GPIO17 , RX=GPIO16
 *
 * المكتبات المطلوبة (ثبّتها من Library Manager):
 *  - DHT sensor library  (by Adafruit)
 *  - Adafruit Unified Sensor
 *  - MH-Z19              (by Jonathan Dempsey)
 *  - ArduinoJson         (by Benoit Blanchon)
 *
 * خطوات الاستخدام:
 *  1) عدّل WIFI_SSID و WIFI_PASSWORD.
 *  2) عدّل SERVER_URL (رابط /api/data للموقع).
 *  3) ارفع الكود وافتح Serial Monitor (115200).
 *  4) سيرسل قراءة كل 30 ثانية.
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <MHZ19.h>
#include <HardwareSerial.h>
#include <math.h>

// ============= إعدادات قابلة للتعديل =============
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

const char* SERVER_URL    = "https://db65208c-145c-495c-aee8-50cbe4bdc1e0-00-zbsms1fibu3z.janeway.replit.dev/api/data";

const unsigned long SEND_INTERVAL_MS = 30000;  // كل 30 ثانية

// أرقام الأطراف (Pins)
#define DHT_INSIDE_PIN   4
#define DHT_OUTSIDE_PIN  5
#define DHT_TYPE         DHT22
#define MHZ_RX_PIN       16   // ESP32 يستقبل من TX الحساس
#define MHZ_TX_PIN       17   // ESP32 يرسل إلى RX الحساس

// ثوابت معادلة Modified Henderson للقمح (ASAE D245.6)
// إن كانت الحبوب نوع آخر، عدّل الثوابت من جدول ASAE.
const float HENDERSON_A = 2.3007e-5f;
const float HENDERSON_B = 2.2857f;
const float HENDERSON_C = 55.815f;

// معامل التنعيم: 0..1 — كلما زاد، تباطأ تأثير القراءة الجديدة.
// 0.05 = الحبوب "تستجيب" لجو الصومعة ببطء (محاكاة واقعية للتوازن).
const float GRAIN_EMA_ALPHA = 0.05f;
// =================================================

DHT dhtInside(DHT_INSIDE_PIN, DHT_TYPE);
DHT dhtOutside(DHT_OUTSIDE_PIN, DHT_TYPE);

HardwareSerial mhzSerial(2);   // UART2
MHZ19 mhz19;

// المتغيرات العامة (متغيرات بدلاً من struct لتجنّب مشكلة Arduino auto-prototypes).
float g_temperature_inside  = 0;
float g_humidity_inside     = 0;
float g_co2                 = 0;
float g_grain_moisture      = 12.0f;   // قيمة بدائية معقولة
float g_temperature_outside = 0;
float g_humidity_outside    = 0;

bool  g_grain_initialized   = false;
unsigned long lastSendMs    = 0;

// -------------------------------------------------
// خوارزمية رطوبة الحبوب (Modified Henderson EMC)
// -------------------------------------------------
// ترجع نسبة الرطوبة الموزونة على الأساس الجاف (% wet basis)
float computeEMC(float tempC, float rhPercent) {
  // حماية من قيم خارج النطاق
  if (rhPercent < 1.0f)   rhPercent = 1.0f;
  if (rhPercent > 99.0f)  rhPercent = 99.0f;
  if (tempC    < -20.0f)  tempC    = -20.0f;
  if (tempC    >  60.0f)  tempC    =  60.0f;

  // M_db (decimal, dry basis) = ( -ln(1 - RH/100) / (A * (T + C)) )^(1/B)
  float numerator   = -logf(1.0f - rhPercent / 100.0f);
  float denominator = HENDERSON_A * (tempC + HENDERSON_C);
  if (denominator <= 0) return g_grain_moisture;   // أمان

  float M_db_decimal = powf(numerator / denominator, 1.0f / HENDERSON_B);

  // تحويل من decimal -> %  (مثلاً 0.135 -> 13.5%)
  float M_db_percent = M_db_decimal * 100.0f;

  // تحويل أساس جاف -> أساس رطب  (طريقة العرض الشائعة في تجارة الحبوب)
  // M_wb = M_db / (1 + M_db)
  float M_wb_percent = (M_db_percent / (1.0f + M_db_decimal));

  // نطاق منطقي للقمح: 8% - 22%
  if (M_wb_percent < 8.0f)  M_wb_percent = 8.0f;
  if (M_wb_percent > 22.0f) M_wb_percent = 22.0f;
  return M_wb_percent;
}

// تنعيم EMA لمحاكاة بطء توازن الحبوب مع جو الصومعة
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
// قراءة الحساسات
// -------------------------------------------------
bool readSensors() {
  // DHT داخلي
  float ti = dhtInside.readTemperature();
  float hi = dhtInside.readHumidity();
  if (isnan(ti) || isnan(hi)) {
    Serial.println("خطأ: فشل قراءة DHT22 الداخلي");
    return false;
  }
  g_temperature_inside = ti;
  g_humidity_inside    = hi;

  // DHT خارجي
  float to = dhtOutside.readTemperature();
  float ho = dhtOutside.readHumidity();
  if (isnan(to) || isnan(ho)) {
    Serial.println("تحذير: فشل قراءة DHT22 الخارجي - استخدام آخر قيمة");
    // نُبقي القيم السابقة بدلاً من الفشل الكامل
  } else {
    g_temperature_outside = to;
    g_humidity_outside    = ho;
  }

  // MH-Z19B
  int co2ppm = mhz19.getCO2();
  if (co2ppm > 300 && co2ppm < 5000) {
    g_co2 = (float)co2ppm;
  } else {
    Serial.printf("تحذير: قراءة CO2 شاذة (%d ppm) - تجاهلها\n", co2ppm);
  }

  // استنتاج رطوبة الحبوب من حرارة ورطوبة جو الصومعة
  updateGrainMoisture(g_temperature_inside, g_humidity_inside);

  return true;
}

// -------------------------------------------------
// الاتصال بالشبكة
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

// -------------------------------------------------
// إرسال البيانات إلى الخادم
// -------------------------------------------------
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
  Serial.printf("  CO2          : %.0f ppm\n", g_co2);
  Serial.printf("  رطوبة الحبوب : %.2f %% (مُستنتجة)\n", g_grain_moisture);
  Serial.printf("  حرارة خارجية : %.1f °C\n", g_temperature_outside);
  Serial.printf("  رطوبة خارجية : %.1f %%\n", g_humidity_outside);
  Serial.println("إرسال JSON:");
  Serial.println(body);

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

      // مثال: تشغيل/إيقاف مروحة عبر relay متصل بـ GPIO معيّن
      // digitalWrite(FAN_PIN, ventilation ? HIGH : LOW);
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
  Serial.println("\n=== الصومعة الذكية - ESP32 (حساسات حقيقية) ===");

  dhtInside.begin();
  dhtOutside.begin();

  mhzSerial.begin(9600, SERIAL_8N1, MHZ_RX_PIN, MHZ_TX_PIN);
  mhz19.begin(mhzSerial);
  mhz19.autoCalibration(true);   // معايرة تلقائية يومية في الهواء النقي

  connectWiFi();

  // قراءة أولى لتهيئة قيم EMA
  delay(2500);    // DHT22 يحتاج وقتاً للاستقرار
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
