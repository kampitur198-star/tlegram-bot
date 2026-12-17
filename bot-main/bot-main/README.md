# GANIEV SNR Telegram botlari

Foydalanuvchilar asosiy botga yozadi. Savollar saqlanib, alohida admin Telegram
botiga yuboriladi. Javob berish uchun admin botga
`@username javob matni` ko‘rinishida bitta xabar yuboring. Admin bot bir nechta
`ADMIN_TELEGRAM_IDS` ID’larini qo‘llaydi. Web admin panel mavjud emas.
Asosiy botda **Admin bilan aloqa!** tugmasi bosilgach, matn va rasmlar boshqa
menyu tugmasi yoki `/start` bosilmaguncha yuborilib turadi.
Networking Club to‘lovi uchun karta raqami `5614 6819 1379 6045` sifatida
ko‘rsatiladi. To‘lov ko‘rsatmasidan keyin
alohida menyuda **To‘lov qildim✅**
va **Asosiy menyuga o‘tish** tugmalari chiqadi. Chek rasmi admin botga boradi;
admin javob bergach, foydalanuvchiga asosiy menyu qayta ko‘rsatiladi.

## Netlify’da 24/7 ishlatish

1. Asosiy loyiha fayllarini GitHub’dagi **Private** repozitoriyga joylang.
   `.env` faylini va bot tokenlarini repozitoriyga qo‘shmang.
2. Netlify’da **Add new site → Import an existing project** orqali Private
   repozitoriyga ulang va deploy qiling.
3. Netlify **Project configuration → Environment variables** bo‘limida
   quyidagilarni sozlang:
   - `TELEGRAM_BOT_TOKEN` — foydalanuvchilar bilan ishlaydigan bot tokeni.
   - `TELEGRAM_WEBHOOK_SECRET` — kamida 32 belgili maxfiy qiymat.
   - `ADMIN_BOT_TOKEN` — BotFather’da yaratilgan alohida admin bot tokeni.
   - `ADMIN_WEBHOOK_SECRET` — admin webhook uchun alohida, kamida 32 belgili
     maxfiy qiymat.
   - `ADMIN_TELEGRAM_IDS` — 1–10 ta admin Telegram ID’si, vergul bilan
     ajratilgan holda (masalan, `123456789,987654321`).
   - `NETWORKING_CLUB_CARD_NUMBER` — ixtiyoriy: standart karta raqamini `5614 6819 1379 6045`
     almashtirish uchun; uni faqat Netlify Environment variables bo‘limiga kiriting.

   Token va maxfiy qiymatlarni chatga yoki GitHub’ga yubormang. Tasodifiy
   webhook secret yaratish uchun `openssl rand -hex 32` buyrug‘idan foydalaning.
   O‘zgaruvchilarni kiritgach, qayta deploy qiling.
4. Har bir bot uchun webhook’ni o‘rnating. `<...>` ichidagi qiymatlarni o‘zingiz
   almashtiring:

   ```sh
   curl --fail-with-body --request POST \
     "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
     --data-urlencode "url=https://<SITE_NAME>.netlify.app/.netlify/functions/webhook" \
     --data-urlencode "secret_token=<TELEGRAM_WEBHOOK_SECRET>"

   curl --fail-with-body --request POST \
     "https://api.telegram.org/bot<ADMIN_BOT_TOKEN>/setWebhook" \
     --data-urlencode "url=https://<SITE_NAME>.netlify.app/.netlify/functions/admin-webhook" \
     --data-urlencode "secret_token=<ADMIN_WEBHOOK_SECRET>"
   ```

5. Telegram’da admin botni ochib, `/start` yuboring. Savollar admin botga shu
   akkauntdan so‘ng yuboriladi.

Har bir admin o‘z ID’sini Telegram’dagi `@userinfobot` orqali bilib,
`ADMIN_TELEGRAM_IDS` qiymatiga vergul bilan qo‘shadi. Netlify webhook
ishlayotgan paytda asosiy yoki admin botni polling rejimida ham ishga
tushirmang: har bir bot tokeni uchun faqat bitta yangilanish olish usulidan
foydalanish mumkin.

## Admin bot buyruqlari

- `/inbox` — javob kutilayotgan savollar.
- `/id` — yuborgan akkauntingizning Telegram ID’sini ko‘rish.
- `@username javob matni` — javobni shu foydalanuvchiga yuborish.
- Rasmli javob uchun rasm izohiga `@username` yozing; javob matni ixtiyoriy.
- To‘lov chekini tekshirgach, havolani `@username https://...` shaklida yuboring.
- Foydalanuvchida username bo‘lmasa, savolda ko‘rsatilgan Telegram ID’sini
  username o‘rnida yozing.

Bot kompyuter doim yoqilgan bo‘lishini talab qilmaydi. Netlify reja kvotasi va
xizmat shartlari o‘zgarishi mumkin.

Mahalliy Docker/polling rejimida `.env` ichida bot tokenlari, admin ID’lari va
`NETWORKING_CLUB_CARD_NUMBER` bo‘lishi kerak. `docker compose up -d --build`
bilan ishga tushiring; bu rejimda Mac yoki server doim yoqilgan bo‘lishi shart.
24/7 ishlash uchun yuqoridagi Netlify webhook usulidan foydalaning.

## Mahalliy tekshiruv

Node.js 22.12 yoki undan yangiroq versiya kerak:

```sh
npm install
npm test
```
