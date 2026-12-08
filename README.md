# DocVoice AI — Multilingual Document Voice Assistant

Ask questions about a technical PDF (e.g. the EC160A elevator controller manual) by text or voice in
**English, Hindi or Gujarati**. Language is detected automatically, answers come back in the same
language with **source page citations**, and can be read aloud.

## Stack
- **Client:** React + TypeScript + Vite, Tailwind CSS, Radix UI, Lucide icons (`client/`)
- **Server:** Node.js + Express + TypeScript (`server/`)
- **RAG:** LangChain.js, OpenAI (`gpt-4o-mini` answers, `text-embedding-3-small` embeddings), Pinecone vector store
- **Voice:** speech-to-text with automatic language detection (OpenAI `gpt-4o-mini-transcribe`, swappable);
  text-to-speech via browser voices (free). Providers are modular: `server/src/voice/`.

## Setup
1. Fill in `server/.env`:
   - `OPENAI_API_KEY`
   - `PINECONE_API_KEY` (index `PINECONE_INDEX` is created automatically: serverless, dim 1536, cosine)
2. Install and run:
   ```bash
   npm run install:all
   npm run dev
   ```
3. Open **http://localhost:5190** (API runs on http://localhost:4600).
4. Knowledge Base → upload the PDF → wait for **Ready** → open AI Assistant.

Use **Microsoft Edge** for the best Hindi/Gujarati voices (Swara, Dhwani “Natural” voices).

## Deploy on AWS EC2
One Node process serves both the API and the built frontend; nginx sits in front for HTTPS.
Files are in `deploy/`.

**You need a domain name.** Browsers only allow the microphone over HTTPS, and a free
Let's Encrypt certificate needs a domain (a subdomain is fine). Plain `http://<ip>` will load,
but voice input will not work.

1. **Launch the instance:** Ubuntu 24.04, `t3.small` (2 GB RAM) or larger, 20 GB disk.
   Security group: open **80** and **443** to everyone, **22** to your IP only. Do not open 4600.
2. **Attach an Elastic IP** and point the domain's `A` record to it.
3. **On the server:**
   ```bash
   git clone https://github.com/parthik-diyora/voice-agent-demo.git
   cd voice-agent-demo
   cp server/.env.example server/.env
   nano server/.env        # API keys, and BASIC_AUTH=user:password
   bash deploy/setup-ec2.sh your-domain.com you@example.com
   ```
   The script installs Node 24, nginx, pm2 and certbot, adds swap, builds the frontend,
   starts the app, makes it start again after a reboot, and gets the HTTPS certificate.
4. **Bring your existing manuals (optional).** `server/uploads` and `server/data` are not in git.
   Copy them from your PC before the first start, or simply upload the PDFs again in the app:
   ```bash
   scp -i key.pem -r server/uploads server/data ubuntu@your-domain.com:~/voice-agent-demo/server/
   ```
   Then `pm2 restart docvoice` on the server.

**Set `BASIC_AUTH`.** The app has no user accounts; without this login anyone who finds the URL
can upload and delete manuals and spend your OpenRouter / Sarvam / Pinecone credit.

| Task | Command (on the server, in the repository folder) |
| --- | --- |
| Deploy new code | `bash deploy/update.sh` |
| Logs | `pm2 logs docvoice` |
| Restart after editing `server/.env` | `pm2 restart docvoice --update-env` |
| Back up | copy `server/uploads` and `server/data` (or set `UPLOAD_DIR` / `DATA_DIR` to a separate volume). For the app database run `sqlite3 server/data/app.db ".backup app-backup.db"` instead of copying `app.db` while the server runs |

Keep it to one instance and one process: documents and chats are stored in JSON files on that disk.

## How it works
1. **Upload** → `Extracting` (page-by-page text via pdf.js) → `Chunking` (per page, so every chunk keeps
   its page number) → `Embedding` → `Indexing` (Pinecone, one namespace per document) → `Ready`.
2. **Question** → language detected from script (Gujarati / Devanagari / Latin; romanized Hindi/Gujarati
   handled by the LLM) → follow-up rewritten into standalone English search queries →
   hybrid retrieval (Pinecone similarity + exact match for fault/parameter codes like `E30`, `F1-02`) →
   grounded answer in the user's language with `[p. N]` citations → clickable page preview.
3. If the manual doesn't contain the answer, the assistant says so in the user's language and points
   the way: a related section of the manual, another manual, or the manufacturer's support. A vague
   report ("lift not working") gets a question for the missing detail (usually the fault code).
4. Conversation (greetings, "what can you do", off-topic questions) gets a short, natural reply
   that leads back to the manual, and answers follow the user's tone: calm and straight to the
   first step when they are stressed or in a hurry, simpler when they seem new, short when they are expert.
5. For a fault code the exact row of the manual's fault table is given to the model, so it does
   not take a neighbouring row's description.

## Mobile SDK API (`/api/v1`)
The React Native SDK talks to `/api/v1`. It has its own login, so it works while `BASIC_AUTH`
protects the web app. Set `SDK_ACCESS_CODE` and `JWT_SECRET` in `server/.env` to turn it on.
Users, sites (buildings), sessions and messages are kept in SQLite at `server/data/app.db`
(Node's built-in `node:sqlite`, nothing to install).

- **Login:** one shared password for everyone (`SDK_ACCESS_CODE`) + the user's own name (+ optional phone). The same name, or the same phone, signs back
  into the same account. Returns a 15-minute access token and a 30-day refresh token; the refresh
  token is replaced on every use, and using an old one signs that user out everywhere.
- **Sites:** shared by everyone. Each user has one session per site, so typing the site name again
  resumes their earlier conversation. Spelling differences such as "XYZ Bldg." match exactly;
  near matches ("XYZ" vs "XYZ Building") come back as suggestions for the user to confirm, and the
  confirmed spelling is remembered as an alias.

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| POST | `/auth/login` | `{ accessCode, name, phone?, deviceId? }` | `{ user, accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt }` |
| POST | `/auth/refresh` | `{ refreshToken }` | same as login |
| POST | `/auth/logout` | `{ refreshToken }` | `{ ok }` |
| GET / PATCH | `/me` | PATCH `{ preferredLang: "en" \| "hi" \| "gu" \| null }` | user |
| GET | `/manuals` | | manuals to choose from (one per category) |
| GET | `/documents/:id/file` | | the PDF of a source (open at `#page=N`) |
| GET | `/sites` | `?q=` | sites for the picker, the user's own first (`visited`) |
| POST | `/sites/resolve` | `{ name }`, `{ name, createNew: true }` or `{ siteId, name? }` | `{ match: "exact" \| "new" \| "confirmed", site, session, resumed, messages }` or `{ match: "suggest", candidates }` |
| GET | `/sessions` | | the user's sessions, most recent first |
| GET / PATCH | `/sessions/:id` | PATCH `{ docId }` | `{ session, messages }` / session |
| GET | `/sessions/:id/messages` | `?before=<seq>&limit=` | older messages, oldest first |
| POST | `/sessions/:id/chat` | `{ message, lang?, docId? }` | `{ sessionId, userMessage, assistantMessage, found }` |
| POST | `/sessions/:id/chat/stream` | same | NDJSON: `meta`, `token`…, then `done` (same payload as `/chat`) or `error` |
| GET / POST | `/voice/config`, `/voice/stt`, `/voice/tts` | as in the web app | |

Every route except `/auth/*` needs `Authorization: Bearer <accessToken>`. A `401` with
`code: "unauthorized"` means refresh the token and retry. Errors are `{ error, code? }`.
A stream can end with `done` and no `token` events (for example when no manual is indexed).

### Live voice calls (`/api/v1/live`, WebSocket)

A hands-free call: the app streams the microphone, the server notices when the user has
finished talking, answers from the session's manual and speaks the answer. The user can talk
over an answer to stop it. Needs `SARVAM_API_KEY` and `SDK_ACCESS_CODE`; `GET /voice/config`
returns `live: true` when calls are available.

```
phone mic ──PCM──▶ server ──▶ Sarvam streaming speech-to-text (end-of-turn detection, live transcript)
                     │  final question ──▶ manual RAG, streamed, short spoken-style answer
                     │  each finished sentence ──▶ Sarvam streaming text-to-speech
phone speaker ◀──PCM─┘  the screen shows "Checking the manual…" while the answer is looked up
```

- Audio both ways: binary frames of 16 kHz mono 16-bit little-endian PCM.
- First message: `{"type":"start","token":"<accessToken>","sessionId":"…","lang"?,"voice"?,"bargeIn"?}`.
  Then `{"type":"text","text"}` (typed question), `{"type":"interrupt"}`, `{"type":"mute","muted"}`,
  `{"type":"config","lang"}`, `{"type":"ping"}`.
- Server events: `ready`, `speech {active}`, `partial {text}`, `user {text}`, `thinking`, `meta {lang}`,
  `token {text}`, `reply_done {userMessage, assistantMessage}`, `audio_done`, `interrupted`
  (drop queued audio), `error {code, message, fatal}`.
- Talking over the answer (barge-in): the server stops the answer only for real speech — at least
  3 words in the live transcript (2 in a finished one), not "hmm"/"ok"/"haan", and not the agent's
  own voice coming back through the microphone (compared with what it is saying, up to 8 s after).
  "stop", "wait", "ruko", "bas" stop it at once. `bargeIn:false` ignores all speech while the answer
  plays and 2.5 s after; the app sends it on phones without echo cancelling and on emulators.
- The answer is in the call's language, else the language spoken, else detected from the question.
- Messages are saved in the session like typed ones. One call per user; a call ends after
  `LIVE_MAX_MINUTES` (30) or 2 minutes without audio.
- Settings in `server/.env`: `LIVE_END_SILENCE_MS` (pause that ends a turn, default 600),
  `LIVE_FILLER=on` to also say "Okay, let me check the manual" while it looks up, `LIVE_MAX_MINUTES`.
- nginx must pass the WebSocket upgrade: `deploy/nginx.conf` has a `location = /api/v1/live`
  block for this. On a server set up before it existed, copy that block into
  `/etc/nginx/sites-available/docvoice` and run `sudo nginx -t && sudo systemctl reload nginx`.

## Plugging in another voice model
Create `server/src/voice/<name>.ts` implementing `VoiceProvider` (`transcribe` and/or `synthesize`),
register it in `server/src/voice/index.ts`, and set `VOICE_STT=<name>` / `VOICE_TTS=<name>` in `server/.env`.
The frontend switches to server-side audio automatically.
# voice-agent-demo
