/*
 * الصومعة الذكية - كود اختبار ESP32
 * --------------------------------------------------
 * يولّد قيم حساسات عشوائية واقعية ويرسلها إلى الموقع
 * ثم يستقبل الرد (الحالة + التنبؤ + توصية التهوية)
 * ويطبعه على الـ Serial Monitor.
 *
 * المكتبات المطلوبة (مدمجة مع ESP32 Core):
 *  - WiFi.h
 *  - HTTPClient.h
 *  - ArduinoJson  (ثبّتها من Library Manager - by Benoit Blanchon)
 *
 * خطوات الاستخدام:
 *  1) عدّل WIFI_SSID و WIFI_PASSWORD.
 *  2) عدّل SERVER_URL إلى رابط موقعك المنشور
 *     (مثال: https://your-app-name.replit.app/api/data).
 *  3) ارفع الكود على ESP32 وافتح Serial Monitor (115200).
 *  4) سيرسل قراءة كل 30 ثانية.
 *
 * أوضاع المحاكاة (SCENARIO):
 *   0 = حالة سليمة فقط
 *   1 = نشاط حشري (CO2 وحرارة مرتفعة)
 *   2 = احتمال عفن (رطوبة ورطوبة حبوب مرتفعة)
 *   3 = دوران تلقائي بين الحالات الثلاث (الأفضل لاختبار الموقع)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// ============= إعدادات قابلة للتعديل =============
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// رابط الـ API: ضع هنا رابط موقعك المنشور + /api/data
const char* SERVER_URL    = "https://db65208c-145c-495c-aee8-50cbe4bdc1e0-00-zbsms1fibu3z.janeway.replit.dev/api/data";

const unsigned long SEND_INTERVAL_MS = 30000;  // كل 30 ثانية
const int SCENARIO = 3;  // 0/1/2/3 (انظر الأعلى)
// =================================================

// متغيرات القراءة الحالية (متغيرات عامة بدلاً من struct لتجنّب
// مشكلة auto-prototypes في Arduino IDE).
float g_temperature_inside  = 0;
float g_humidity_inside     = 0;
float g_co2                 = 0;
float g_grain_moisture      = 0;
float g_temperature_outside = 0;
float g_humidity_outside    = 0;

unsigned long lastSendMs = 0;
int cycleCounter = 0;

float randf(float minVal, float maxVal) {
  return minVal + ((float)random(0, 10001) / 10000.0f) * (maxVal - minVal);
}

void generateReading(int scenario) {
  // قيم خارجية واقعية (طقس عام)
  g_temperature_outside = randf(12.0, 22.0);
  g_humidity_outside    = randf(35.0, 55.0);

  int s = scenario;
  if (s == 3) {
    // دوران تلقائي: كل 4 قراءات يتغيّر المشهد
    s = (cycleCounter / 4) % 3;
  }

  switch (s) {
    case 0: // سليمة
      g_temperature_inside = randf(20.0, 25.0);
      g_humidity_inside    = randf(45.0, 60.0);
      g_co2                = randf(400.0, 600.0);
      g_grain_moisture     = randf(11.0, 12.5);
      break;

    case 1: // نشاط حشري: CO2 وحرارة مرتفعة
      g_temperature_inside = randf(26.0, 30.0);
      g_humidity_inside    = randf(55.0, 65.0);
      g_co2                = randf(800.0, 1100.0);
      g_grain_moisture     = randf(11.5, 13.0);
      break;

    case 2: // عفن: رطوبة ورطوبة حبوب مرتفعة + CO2
      g_temperature_inside = randf(23.0, 27.0);
      g_humidity_inside    = randf(72.0, 85.0);
      g_co2                = randf(700.0, 1000.0);
      g_grain_moisture     = randf(14.5, 17.0);
      break;

    default:
      g_temperature_inside = randf(20.0, 25.0);
      g_humidity_inside    = randf(45.0, 60.0);
      g_co2                = randf(400.0, 600.0);
      g_grain_moisture     = randf(11.0, 12.5);
      break;
  }
}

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
  Serial.println("إرسال القراءة:");
  Serial.println(body);

  HTTPClient http;
  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(15000);

  int code = http.POST(body);
  if (code > 0) {
    String resp = http.getString();
    Serial.printf("HTTP %d\n", code);
    Serial.println("رد الخادم:");
    Serial.println(resp);

    StaticJsonDocument<1024> respDoc;
    DeserializationError err = deserializeJson(respDoc, resp);
    if (!err) {
      const char* status   = respDoc["status"]            | "?";
      const char* labelAr  = respDoc["status_label_ar"]   | "?";
      const char* predict  = respDoc["prediction"]        | "?";
      bool ventilation     = respDoc["ventilation_recommended"] | false;
      const char* urgency  = respDoc["ventilation_urgency"] | "none";
      float risk           = respDoc["risk_score"]        | 0.0f;

      Serial.println(">> ملخص:");
      Serial.printf("   الحالة     : %s (%s)\n", status, labelAr);
      Serial.printf("   درجة الخطر : %.0f / 100\n", risk);
      Serial.printf("   التنبؤ     : %s\n", predict);
      Serial.printf("   التهوية    : %s (%s)\n",
                    ventilation ? "نعم" : "لا", urgency);

      // هنا يمكنك تشغيل/إيقاف مروحة التهوية مثلاً:
      // digitalWrite(FAN_PIN, ventilation ? HIGH : LOW);
    }
  } else {
    Serial.printf("فشل الإرسال: %s\n", http.errorToString(code).c_str());
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(500);
  randomSeed(esp_random());
  Serial.println("\n=== الصومعة الذكية - ESP32 Tester ===");
  connectWiFi();
}

void loop() {
  unsigned long now = millis();
  if (lastSendMs == 0 || now - lastSendMs >= SEND_INTERVAL_MS) {
    lastSendMs = now;
    generateReading(SCENARIO);
    sendReading();
    cycleCounter++;
  }
  delay(100);
}
