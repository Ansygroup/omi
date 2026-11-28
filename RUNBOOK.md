# دليل التشغيل (RUNBOOK)

## المتطلبات
- Windows 11 أو أي بيئة Node 22.6+ (المُختبر: Node v26.4.0).
- لا حاجة إلى Docker أو PostgreSQL أو مفاتيح API في هذه النسخة.

## تشغيل سريع
```bash
cd C:\Users\ansy0\omi
npm test
node src/cli.ts doctor
node src/cli.ts demo "deploy a web app"
node src/cli.ts probe "hello local"
node src/cli.ts serve --port 18765
# افتح http://127.0.0.1:18765/ui
```

## الواجهات المحلية
| المسار | الوظيفة |
|---|---|
| `GET /health` | `{ok, skills, node}` |
| `GET /skills` | فهرس المهارات بلا أجسام |
| `GET /ui` | واجهة دردشة محلية |
| `POST /chat` | `{message, actor?, tier?}` → دورة أدلة أو بطاقة موافقة |
| `GET /cards` · `POST /approve` | بطاقات الموافقة/الرفض |
| `GET/POST /routines` · `POST /routine` | روتينات موقوفة، enable/disable/run |
| `GET/POST /memory` · `POST /memory/item` | ذاكرة بمصدر، owner فقط للتعديل |
| `POST /team/export` · `POST /team/import` | حزمة فريق محمولة، روتيناتها موقوفة |

## قواعد الأمان
- كل الجسم يُحدّ بـ 64 KiB؛ الحقول بحدودها (`bounded`).
- المسارات تمرّ عبر `inside()`؛ أي `..` أو مسار Windows مطلق مرفوض.
- `safeEnv()` يمرّر مسارات النظام فقط، لا مفاتيح المزوّدين.
- `engine live` مرفوض صراحةً؛ أي تشغيل حي يحتاج إذنًا منفصلًا.
- الروتينات لا تعمل في الخلفية؛ `run` يدوي فقط وعند الاستحقاق.

## استكشاف الأخطاء
| العَرَض | السبب | الحل |
|---|---|---|
| `doctor: FAIL` | Node أقدم أو وصف مهارة >60 | حدّث Node أو shorten الوصف |
| `body too large` | طلب >64 KiB | قسّم الطلب |
| `path outside project` | محاولة `../` | استخدم مسارًا داخل المشروع |
| `card expired` | TTL انتهى | أنشئ بطاقة جديدة عبر `/chat` |
| `routine is paused` | لم يُفعّل | `POST /routine {action:'enable'}` |
| `routine not due` | قبل `nextAt` | انتظر أو استخدم ساعة اختبار |

## سياسة الاحتفاظ
المستخدم 30 يومًا، بيئة 7 أيام، إيصالات الحذف 365 يومًا.
```bash
node src/cli.ts privacy sweep --file data/state.json --receipts data/privacy-receipts.json
```

## الخصوصية
```bash
node src/cli.ts privacy export --file data/state.json --receipts data/privacy-receipts.json
node src/cli.ts privacy erase --file data/state.json --receipts data/privacy-receipts.json --ids ID
```
الحذف يضيف إيصالًا محليًا ولا يمسّ مزوّدًا خارجيًا.

## نسخ الحالة الاحتياطية
```bash
node src/cli.ts state backup --file data/state.json --dir data/backups
node src/cli.ts state list --dir data/backups
node src/cli.ts state restore --generation 1 --file data/state.json --dir data/backups
```
تُحفظ 3 نسخ كحد أقصى، ومع كل نسخة SHA-256. الاستعادة لا تلمس الملف الحالي إلا بعد نجاح التحقق.

## تقييمات ذهبية
```bash
node src/cli.ts eval
node src/cli.ts eval --json
```
تسعة سيناريوهات: المحادثة، الموافقة، الروتين، الذاكرة، رؤوس الأمان، حاجز الأصل، سجل التدقيق، النسخ الاحتياطي، مسح الخصوصية.

## حاجز الأصل
الخادم يرفض أي طلب بـ `Host` أو `Origin` غير محلي برمز 403، ويسمح بطلبات CLI بلا `Origin`.
المرفوضات تُسجَّل في التدقيق كـ `origin_rejected`.

## فحص الواجهة في البوابة
يتحقق `omi gate` الآن من وجود `/app.js` و`/app.css`، وغياب inline script/style، وCSP بلا `unsafe-inline`.

## حدود الخادم
15 ثانية للطلب، 10 ثوانٍ للرأس، 5 ثوانٍ keep-alive، 100 طلب لكل اتصال، 16 KiB للرأس.
تظهر القيم في `node src/cli.ts doctor`.

## رؤوس الأمان
كل استجابة من الخادم تحمل CSP صارمًا، `nosniff`، منع الإطارات، `no-referrer` و`no-store`.
سكربت الواجهة و تنسيقها ملفان خارجيان: `/app.js` و `/app.css`، لذلك لا يوجد `unsafe-inline`.

## حزمة التسليم
```bash
node src/cli.ts bundle build --file data/bundle.json
node src/cli.ts bundle verify --file data/bundle.json
```
الحزمة تحتوي التقرير، البوابة، المسارات، الأهداف، الوثائق، دليل الأدلة وسجل التدقيق،
ومعها manifest بصيغة SHA-256، وتشمل الآن `privacy.json`. أي تعديل في ملف داخل الحزمة يكسر التحقق.

## بوابة الإصدار
```bash
node src/cli.ts gate
node src/cli.ts gate --json
```
تتحقق البوابة من وقت التشغيل، عدد المهارات وأطوال أوصافها، المسارات، وضع عدم الاتصال،
نماذج المصدر الممنوعة، الوثائق، الـ evals، حالات الأهداف، وسلسلة التدقيق إن وُجدت.

## سجل التدقيق
```bash
curl http://127.0.0.1:18765/audit
curl -X POST http://127.0.0.1:18765/audit/save -H 'content-type: application/json' -d '{}'
node src/cli.ts audit tail --file data/audit.json
```
كل طلب يُضاف بسلسلة hash؛ أي تعديل يدوي يكسر التحقق.

## تقرير القبول
```bash
node src/cli.ts report --md
node src/cli.ts report --json
```
أو من الخادم: `GET /report`. التقرير يجمع الجرد، والمقاييس، والأهداف، والحدود دون اتصال خارجي.

## Rust (حد آمن فقط)
```bash
node src/cli.ts toolchain check     # installed=false على هذا الجهاز
node src/cli.ts toolchain install   # مرفوض: يحتاج إذن صريح
```
لبناء حقيقي لاحقًا: `POST /toolchain/build` يفتح بطاقة، ثم `POST /toolchain/approve` يشغّل `cargo --offline` داخل المشروع فقط. لا تثبيت ولا تنزيل crates تلقائيًا.

## ما لا يفعله هذا الإصدار
لا يرسل إلى مزوّد نموذج، لا يدفع، لا يربط Telegram/WhatsApp، لا ينشر على GitHub.
