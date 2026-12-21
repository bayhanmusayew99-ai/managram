# ManaGram — Telegram meňzeş platforma

ManaGram — Telegram Web K görnüşinde işleýän, doly işjeň (full-stack) habarlaşma platformasy.
Backend: Node.js (daşarky npm paketleri ýok). Frontend: arassa HTML + CSS + JavaScript.
Maglumatlar JSON faýlda saklanýar, real wagtly habarlaşma SSE (Server-Sent Events) arkaly işleýär.

> **Hemişelik internet salgysy:** https://managramchat.serveousercontent.com
> (`tunnel.bat`-y bir gezek işlediň — salgy mydama şol bir bolup durýar; kompýuter we tunnel penjiresi açyk bolmaly)

## 1. Çalt başlamak

**Windows-da:** bu papkadaky `start.bat` faýlyna iki gezek basyň — serwer açylýar we brauzer özi açylýar.

**El bilen (islendik OS):**

```bash
cd ManaGram
node server.js
```

Soňra brauzerde: **http://localhost:5173**

Talap: Node.js 18 ýa-da ondan täze. Başga zat gerek däl (`npm install` gerek däl).

Porty üýtgetmek: `set PORT=8080 && node server.js` (Windows) / `PORT=8080 node server.js` (Linux/macOS).

## 2. Demo hasaplar

| Login | Parol | Kim |
|---|---|---|
| `aman` | `123456` | Aman Berdiýew (esasy demo hasap) |
| `merdan` | `123456` | Merdan Orazow |
| `aynabat` | `123456` | Aýnabat Hallyýewa |
| `berk` | `123456` | Berk Saryýew |
| `elena` | `123456` | Elena Ivanova |
| `john` | `123456` | John Smith |

Iki brauzerde (ýa-da biri normal, biri gizlin penjirede) `aman` we `merdan` bilen girip, hakyky wagtda habar alyşmagy barlap bilersiňiz.
Täze hasap hem özüňiz açyp bilersiňiz — "Hasaba durmak" düwmesi arkaly.

## 3. Işleýän funksiýalar

**Habarlaşma**
- Şahsy çatlar, toparlar (çäklendirilmedik agza), kanallar (diňe admin ýazýar)
- Hakyky wagtda habar ibermek / almak (SSE), "ýazýar..." görkezijisi, onlaýn ýagdaý
- Habary jogap berip sitirlemek, üýtgetmek (edited), pozmak, göçürmek, berk-i tutmak (pin)
- Başga çata geçirmek (forward), faýl we surat ibermek (ýükleme + lightbox), emoji paneli
- Okalan bellikleri (✓ / ✓✓), okalmadyk sany, çatyň içinde gözleg, umumy gözleg
- Söhbetdeş ýazýarka "draft" saklanýar, Enter = ibermek, Shift+Enter = täze setir
- Habarlaryň sahypalama arkaly ýüklenmegi (scroll up), senä görä aýyrgyçlar (Şu gün / Düýn)

**Çat dolandyryşy**
- Täze çat / topar / kanal döretmek (agzalary köp sanly saýlamak)
- Çat menyusy: okalan diýip bellemek, berk-i tutmak, sesini öçürmek, pozmak/çykmak
- Çat maglumat paneli: agzalar, rollar, surat, beýany, taryhy arassalamak
- Papka tablary: Ähli / Okalmadyk / Toparlar / Kanallar

**Sesli we wideojaňlar (WebRTC)**
- Şahsy çatda sesli (📞) we wideojaň (🎥) etmek — çat sözbaşynyň ýokarsyndaky düwmeler arkaly
- Jaň gelende doly ekranly bildiriş: "Ret et" / "Kabul et", jaň sesi (WebAudio bilen döredilýän)
- Birleşenden soň: jaň dowamlylygy (00:12), mikrofon öçüriji, kamera öçüriji, "Gutar"
- Jaň gutaranda iki tarapa hem netije görkezilýär: "Jaň gutardy · 00:38", "Jogap bolmady", "Jaň kabul edilmedi"
- Gözegçilik: 45 sekuntda jogap bolmasa awtomatiki gutarýar; brauzer ýapylsa beýleki tarapa habar berilýär
- Topar/kanal üçin entek ýok ("Topar jaňlary entek goldanmaýar")

**Sazlamalar**
- Umumy: Garňky / Ýagty tema, tekst ölçegi, çat fondaky surat
- Profil: at, ulanyjy ady, bio, profil suraty
- Gizlinlik: soňky gezek onlaýn görkezmek, okalan bellikleri, profil suraty
- Bildirişler: ses, görkezme oýy, öňdengörüjilik
- Enjamlar: işjeň sessiýalar
- **Dil: Türkmen / English / Русский** — birbada üýtgeýär
- Goşmaça: hasaby pozmak

**UI/UX (Telegram Web K bilen deňeşdirip edildi)**
- Iki sütünli deslapky görnüş (404px sidebar + çat), mobil görnüşe uýgunlaşýan (760px)
- Awtomatiki ösmek bilen habar ýazgy meýdany, düwmeleriň hover effektleri, ýumşak animasiýalar
- 38 sany SVG ikon, gradient avatarlar, unread badge-lar, sistem habarlary

## 4. Faýl gurluşy

```
ManaGram/
├── server.js              # ähli backend: API, SSE, jaň signaly, statik faýllar, seed maglumatlar
├── start.bat              # Windows üçin iki gezek basyp işletmek
├── tunnel.bat             # internetde ýaýratmak (Cloudflare → serveo)
├── README.md
├── data/
│   ├── data.json          # ulanyjylar, çatlar, habarlar, sessiýalar (awtomatik döreýär)
│   ├── uploads/           # ýüklenen suratlar we faýllar
│   └── public-url.txt     # iň soňky döredilen internet salgysy
├── tools/                 # cloudflared.exe (awtomatik göçürilýär)
└── public/
    ├── index.html         # SPA gabygy + SVG ikon kitaphanasy
    ├── style.css          # doly tema we düzüliş
    ├── i18n.js            # tk / en / ru sözlikleri (~130 açar)
    ├── core.js            # ýagdaý, api(), tema, dil, SSE baýlanyşy
    ├── chats.js           # çat sanawy, çat açmak, maglumat paneli, gözleg
    ├── messages.js        # habarlary çap etmek, ibermek, jogap/üýtgetmek/forward
    ├── calls.js           # WebRTC sesli/wideo jaňlar (signal, ICE, jaň paneli)
    └── settings.js        # sazlamalaryň 8 bölümi
```

## 5. API (gysgaça)

| Metod | Ýol | Düşündiriş |
|---|---|---|
| POST | `/api/register` | Hasap açmak `{username,name,password,lang}` |
| POST | `/api/login` | Giris `{username,password}` → `{token,user}` |
| POST | `/api/logout` | Çykmak |
| GET/PATCH | `/api/me` | Profil maglumatlary / üýtgetmek |
| GET | `/api/chats` | Çat sanawy |
| POST | `/api/chats` | Çat döretmek `{type,title,memberIds}` |
| GET | `/api/chats/:id/messages` | Habarlar (sahypalama) |
| POST | `/api/chats/:id/messages` | Habar ibermek (kanalda diňe admin) |
| PATCH/DELETE | `/api/messages/:id` | Habary üýtgetmek / pozmak |
| POST | `/api/upload` | Faýl ýüklemek (base64) |
| GET | `/api/events` | SSE akymy (real wagt) |
| GET | `/api/search?q=` | Umumy gözleg |
| POST | `/api/calls` | Jaň başlamak `{chatId,video}` (diňe şahsy çat) |
| POST | `/api/calls/:id/answer` | Jaňy kabul etmek / ret etmek `{accept}` |
| POST | `/api/calls/:id/signal` | WebRTC signaly (offer/answer/ice) geçirmek |
| POST | `/api/calls/:id/end` | Jaňy gutarmak `{reason}` |

Auth: `Authorization: Bearer <token>` ýa-da `mg_token` cookie.

## 6. Internetde ýaýratmak (public HTTPS salgy)

Iki ädim: **1)** serweri işlediň (`start.bat`), **2)** tuneli açyň (`tunnel.bat`).

```bash
node server.js        # 1-nji penjire
tunnel.bat            # 2-nji penjire (Windows)
```

`tunnel.bat` ilki **Cloudflare** çalt tunelini barlaýar, işlemeýän bolsa **serveo.net** (SSH) arkaly geçýär.
Serveo bar bolsa, at hemişelik: **`https://managramchat.serveousercontent.com`** (SSH açary `data/serveo_key`, bir gezek hasaba alnan).

```
https://managramchat.serveousercontent.com
```

Munuň bilen islendik enjamdan (telefon, başga kompýuter) açyp bolýar — HTTPS, şol bir API we jaňlar işleýär.

**Bilmeli zatlar**
- Kompýuter ýa-da `tunnel.bat` penjiresi ýapylsa salgy işlemeýär (tunnel kompýuteriňyza bagly). Täzeden açanyňyzda at üýtgemeýär.
- Serveo mugt wersiýasynda käbir ýagdaýda brauzerde "tassyklama sahypasy" çykyp biler (Pro-da ýok); çyksa "Continue" basmaly.
- Doly garaşsyz (kompýutersiz) salgy üçin: **VPS** — kodu serwere göçüriň, `PORT=80 node server.js`, öňüne nginx + Let's Encrypt HTTPS goýuň.
- Jaňlar üçin diňe mugt STUN serwerleri ulanylýar. Gaty berk korporatiw torlarda (UDP/göni birikme gadagan) jaň birikmäýär — onda TURN serweri goşmaly.

### Hemişelik at nähili işleýär (ýerine ýetirilen)

1. Açar döredildi: `data/serveo_key` (`ssh-keygen -t ed25519 -f data/serveo_key`).
2. Açar serveo konsolynda hasaba alnyp tassyklandy (bir gezeklik GitHub/Google girişi).
3. Tunnel şu buýruk bilen açylýar (hemişelik at):

```bash
ssh -i data/serveo_key -R managramchat:80:127.0.0.1:5173 serveo.net
```

At üýtgetmek isleseňiz `managramchat` ýerine başga at ýazyň (boş bolmaly).
Açar ýitse: täze açar döredip, ýene bir gezek konsolda hasaba almaly.

## 7. Bellikler we çäklendirmeler

- Maglumatlar `data/data.json` faýlynda saklanýar — bu demo/öý ulanyşy üçin ýeterlik; köp ulanyjy üçin PostgreSQL/MySQL-e geçirmeli.
- Parollar `scrypt` bilen duzlanýar (salted hash).
- Häzirki wersiýada ýok: sticker/emoji-reaction, bot-lar, push-bildirişler, end-to-end şifrleme, topar jaňlary, wideojaň ýazgysy.
- Jaň maglumatlary diňe ýatda (RAM) saklanýar, taryhda galmaýar.

## 8. Nähili ösdürmeli (indiki ädimler)

1. Maglumat bazasyna geçirmek (SQLite/Postgres) — ulanyjy sany artanda.
2. WebSocket-e geçmek — habarlaşma gijikmesini azaltmak üçin.
3. Topar jaňlary (SFU), reaction-lar, story-lar, bot API.
4. Push-bildirişler (Service Worker + Web Push).
5. TURN serweri (coturn) — jaňlaryň ygtybarlylygy üçin.

