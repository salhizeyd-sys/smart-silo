/*
 * الصومعة الذكية - كود ESP32 الحقيقي (مع شاشة LCD I2C)
 * --------------------------------------------------
 * يقرأ من حساسات حقيقية، يستنتج رطوبة الحبوب،
 * يرسلها للخادم، ويعرض كل شيء على شاشة LCD 20x4.
 *
 * الحساسات والشاشة:
 *  - DHT22 داخل الصومعة  -> GPIO 4
 *  - DHT22 خارج الصومعة  -> GPIO 5
 *  - MG811 لقياس CO2      -> GPIO 34 (ADC)
 *  - LCD 20x4 I2C         -> SDA=GPIO 21 , SCL=GPIO 22
 *
 * المكتبات المطلوبة (ثبّتها من Library Manager):
 *  - DHT sensor library      (by Adafruit)
 *  - Adafruit Unified Sensor
 *  - LiquidCrystal I2C       (by Frank de Brabander)
 *  - ArduinoJson             (by Benoit Blanchon)
 *
 * إن كانت شاشتك 16x2 بدلاً من 20x4، عدّل LCD_COLS و LCD_ROWS فقط.
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <math.h>

// ============= إعدادات قابلة للتعديل =============
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

const char* SERVER_URL    = "https://db65208c-145c-495c-aee8-50cbe4bdc1e0-00-zbsms1fibu3z.janeway.replit.dev/api/data";

const unsigned long SEND_INTERVAL_MS = 30000;
const unsigned long LCD_REFRESH_MS   = 1000;
const unsigned long WARMUP_MS        = 120000;

#define DHT_INSIDE_PIN   4
#define DHT_OUTSIDE_PIN  5
#define DHT_TYPE         DHT22
#define MG811_PIN        34

// شاشة LCD I2C (العنوان غالباً 0x27 وأحياناً 0x3F)
#define LCD_ADDR  0x27
#define LCD_COLS  20
#define LCD_ROWS  4

// ثوابت Modified Henderson للقمح
const float HENDERSON_A = 2.3007e-5f;
const float HENDERSON_B = 2.2857f;
const float HENDERSON_C = 55.815f;
const float GRAIN_EMA_ALPHA = 0.05f;

// معايرة MG811 (عدّل حسب حساسك بعد المعايرة)
const float MG811_V400  = 0.450f;
const float MG811_V1000 = 0.350f;

const float ADC_VREF       = 3.3f;
const int   ADC_RESOLUTION = 4095;
const int   ADC_SAMPLES    = 32;
const float CO2_EMA_ALPHA  = 0.20f;
// =================================================

DHT dhtInside(DHT_INSIDE_PIN, DHT_TYPE);
DHT dhtOutside(DHT_OUTSIDE_PIN, DHT_TYPE);
LiquidCrystal_I2C lcd(LCD_ADDR, LCD_COLS, LCD_ROWS);

// متغيّرات القراءة
float g_temperature_inside  = 0;
float g_humidity_inside     = 0;
float g_co2                 = 400.0f;
float g_grain_moisture      = 12.0f;
float g_temperature_outside = 0;
float g_humidity_outside    = 0;

// متغيّرات الحالة (لعرضها على LCD)
char  g_status[16]      = "Waiting";   // آخر تصنيف من الخادم
int   g_risk_score      = 0;
char  g_urgency[12]     = "none";
bool  g_server_ok       = false;
unsigned long g_last_server_ms = 0;

bool          g_grain_initialized = false;
bool          g_co2_initialized   = false;
unsigned long lastSendMs = 0;
unsigned long lastLcdMs  = 0;
unsigned long bootMs     = 0;
int           g_lcd_page = 0;     // للتدوير على 16x2

// -------------------------------------------------
// MG811: voltage -> ppm
// -------------------------------------------------
float voltageToCO2(float voltage) {
  float logP1 = log10f(400.0f);
  float logP2 = log10f(1000.0f);
  float m = (MG811_V1000 - MG811_V400) / (logP2 - logP1);
  if (fabsf(m) < 1e-6f) return -1.0f;
  float b = MG811_V400 - m * logP1;
  float logPpm = (voltage - b) / m;
  float ppm = powf(10.0f, logPpm);
  if (ppm < 350.0f)  ppm = 350.0f;
  if (ppm > 5000.0f) ppm = 5000.0f;
  return ppm;
}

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
  if (ppm <= 0) return;

  if (millis() - bootMs < WARMUP_MS) {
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
// Modified Henderson EMC (grain moisture)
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
  if (!isnan(to) && !isnan(ho)) {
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

// تحويل تصنيف الخادم إلى اختصار قصير للـ LCD (لا يدعم العربية)
void setStatusShort(const char* serverStatus) {
  if (strcmp(serverStatus, "healthy") == 0)         strcpy(g_status, "Healthy");
  else if (strcmp(serverStatus, "insect_activity") == 0) strcpy(g_status, "Insect Risk");
  else if (strcmp(serverStatus, "mold") == 0)       strcpy(g_status, "Mold Risk");
  else                                               strcpy(g_status, "Unknown");
}

void sendReading() {
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
    if (WiFi.status() != WL_CONNECTED) {
      g_server_ok = false;
      return;
    }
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
      const char* urgency  = respDoc["ventilation_urgency"] | "none";
      float risk           = respDoc["risk_score"]          | 0.0f;

      setStatusShort(status);
      strncpy(g_urgency, urgency, sizeof(g_urgency) - 1);
      g_urgency[sizeof(g_urgency) - 1] = '\0';
      g_risk_score = (int)(risk + 0.5f);

      g_server_ok = true;
      g_last_server_ms = millis();

      Serial.printf(">> Status=%s  Risk=%d  Vent=%s\n",
                    g_status, g_risk_score, g_urgency);
    }
  } else {
    g_server_ok = false;
    Serial.printf("فشل الإرسال: %s\n", http.errorToString(code).c_str());
  }
  http.end();
}

// -------------------------------------------------
// عرض LCD
// -------------------------------------------------
// يطبع نصاً إلى آخر العمود مع ملء الفراغات (يمسح بقايا السطر السابق)
void lcdPrintFixed(int col, int row, const char* text) {
  lcd.setCursor(col, row);
  int len = strlen(text);
  int remaining = LCD_COLS - col - len;
  lcd.print(text);
  for (int i = 0; i < remaining; i++) lcd.print(' ');
}

void renderLCD20x4() {
  char buf[24];

  // السطر 1: حالة WiFi والخادم
  bool wifiOk   = (WiFi.status() == WL_CONNECTED);
  bool serverOk = g_server_ok && (millis() - g_last_server_ms < 90000UL);
  snprintf(buf, sizeof(buf), "WiFi:%s Net:%s",
           wifiOk ? "OK " : "NO ",
           serverOk ? "OK" : "NO");
  lcdPrintFixed(0, 0, buf);

  // السطر 2: حرارة + رطوبة داخلية
  snprintf(buf, sizeof(buf), "T:%4.1fC  H:%4.1f%%",
           g_temperature_inside, g_humidity_inside);
  lcdPrintFixed(0, 1, buf);

  // السطر 3: CO2 + رطوبة الحبوب
  snprintf(buf, sizeof(buf), "CO2:%4.0fppm GM:%4.1f%%",
           g_co2, g_grain_moisture);
  lcdPrintFixed(0, 2, buf);

  // السطر 4: الحالة + درجة الخطر
  snprintf(buf, sizeof(buf), "%s R:%d", g_status, g_risk_score);
  lcdPrintFixed(0, 3, buf);
}

void renderLCD16x2() {
  char buf[24];
  // كل 3 ثوانٍ ينتقل لصفحة جديدة
  int page = (millis() / 3000) % 4;
  bool wifiOk   = (WiFi.status() == WL_CONNECTED);
  bool serverOk = g_server_ok && (millis() - g_last_server_ms < 90000UL);

  switch (page) {
    case 0:
      snprintf(buf, sizeof(buf), "WiFi:%s Net:%s",
               wifiOk ? "OK" : "NO", serverOk ? "OK" : "NO");
      lcdPrintFixed(0, 0, buf);
      snprintf(buf, sizeof(buf), "Status: %s", g_status);
      lcdPrintFixed(0, 1, buf);
      break;
    case 1:
      lcdPrintFixed(0, 0, "Temp / Humidity");
      snprintf(buf, sizeof(buf), "%4.1fC  %4.1f%%",
               g_temperature_inside, g_humidity_inside);
      lcdPrintFixed(0, 1, buf);
      break;
    case 2:
      lcdPrintFixed(0, 0, "CO2 / Grain");
      snprintf(buf, sizeof(buf), "%4.0fppm %4.1f%%",
               g_co2, g_grain_moisture);
      lcdPrintFixed(0, 1, buf);
      break;
    case 3:
      lcdPrintFixed(0, 0, "Risk Score");
      snprintf(buf, sizeof(buf), "%d / 100  %s",
               g_risk_score, g_urgency);
      lcdPrintFixed(0, 1, buf);
      break;
  }
}

void updateLCD() {
  if (LCD_ROWS >= 4) renderLCD20x4();
  else               renderLCD16x2();
}

// -------------------------------------------------
void setup() {
  Serial.begin(115200);
  delay(500);
  bootMs = millis();
  Serial.println("\n=== Smart Silo - ESP32 ===");

  Wire.begin(21, 22);
  lcd.init();
  lcd.backlight();
  lcd.clear();
  lcdPrintFixed(0, 0, "Smart Silo Booting");
  if (LCD_ROWS >= 4) {
    lcdPrintFixed(0, 1, "Sensors init...");
    lcdPrintFixed(0, 2, "MG811 warmup 2min");
    lcdPrintFixed(0, 3, "Connecting WiFi...");
  } else {
    lcdPrintFixed(0, 1, "Init sensors...");
  }

  dhtInside.begin();
  dhtOutside.begin();

  analogReadResolution(12);
  analogSetPinAttenuation(MG811_PIN, ADC_11db);

  connectWiFi();
  delay(2500);
  readSensors();
}

void loop() {
  unsigned long now = millis();

  if (now - lastLcdMs >= LCD_REFRESH_MS) {
    lastLcdMs = now;
    readSensors();         // تحديث القيم لعرض LCD متجدّد
    updateLCD();
  }

  if (lastSendMs == 0 || now - lastSendMs >= SEND_INTERVAL_MS) {
    lastSendMs = now;
    sendReading();
  }

  delay(50);
}
