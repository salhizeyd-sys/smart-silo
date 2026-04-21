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
const char* SERVER_URL    = "https://your-app-name.replit.app/api/data";

const unsigned long SEND_INTERVAL_MS = 30000;  // كل 30 ثانية
const int SCENARIO = 3;  // 0/1/2/3 (انظر الأعلى)
// =================================================

unsigned long lastSendMs = 0;
int cycleCounter = 0;

float randf(float minVal, float maxVal) {
  return minVal + ((float)random(0, 10001) / 10000.0f) * (maxVal - minVal);
}

struct Reading {
  float temperature_inside;
  float humidity_inside;
  float co2;
  float grain_moisture;
  float temperature_outside;
  float humidity_outside;
};

Reading generateReading(int scenario) {
  Reading r;

  // قيم خارجية واقعية (طقس عام)
  r.temperature_outside = randf(12.0, 22.0);
  r.humidity_outside    = randf(35.0, 55.0);

  switch (scenario) {
    case 0: // سليمة
      r.temperature_inside = randf(20.0, 25.0);
      r.humidity_inside    = randf(45.0, 60.0);
      r.co2                = randf(400.0, 600.0);
      r.grain_moisture     = randf(11.0, 12.5);
      break;

    case 1: // نشاط حشري: CO2 وحرارة مرتفعة
      r.temperature_inside = randf(26.0, 30.0);
      r.humidity_inside    = randf(55.0, 65.0);
      r.co2                = randf(800.0, 1100.0);
      r.grain_moisture     = randf(11.5, 13.0);
      break;

    case 2: // عفن: رطوبة ورطوبة حبوب مرتفعة + CO2
      r.temperature_inside = randf(23.0, 27.0);
      r.humidity_inside    = randf(72.0, 85.0);
      r.co2                = randf(700.0, 1000.0);
      r.grain_moisture     = randf(14.5, 17.0);
      break;

    default: // 3: دوران تلقائي
    {
      int phase = (cycleCounter / 4) % 3; // كل 4 قراءات يتغير المشهد
      return generateReading(phase);
    }
  }
  return r;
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

void sendReading(const Reading& r) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("لا يوجد اتصال WiFi، إعادة المحاولة...");
    connectWiFi();
    if (WiFi.status() != WL_CONNECTED) return;
  }

  StaticJsonDocument<384> doc;
  doc["temperature_inside"]  = r.temperature_inside;
  doc["humidity_inside"]     = r.humidity_inside;
  doc["co2"]                 = r.co2;
  doc["grain_moisture"]      = r.grain_moisture;
  doc["temperature_outside"] = r.temperature_outside;
  doc["humidity_outside"]    = r.humidity_outside;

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

    StaticJsonDocument<512> respDoc;
    DeserializationError err = deserializeJson(respDoc, resp);
    if (!err) {
      const char* status   = respDoc["status"]            | "?";
      const char* labelAr  = respDoc["status_label_ar"]   | "?";
      const char* predict  = respDoc["prediction"]        | "?";
      bool ventilation     = respDoc["ventilation_recommended"] | false;

      Serial.println(">> ملخص:");
      Serial.printf("   الحالة     : %s (%s)\n", status, labelAr);
      Serial.printf("   التنبؤ     : %s\n", predict);
      Serial.printf("   تهوية موصى : %s\n", ventilation ? "نعم" : "لا");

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
    Reading r = generateReading(SCENARIO);
    sendReading(r);
    cycleCounter++;
  }
  delay(100);
}
