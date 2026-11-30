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

## How it works
1. **Upload** → `Extracting` (page-by-page text via pdf.js) → `Chunking` (per page, so every chunk keeps
   its page number) → `Embedding` → `Indexing` (Pinecone, one namespace per document) → `Ready`.
2. **Question** → language detected from script (Gujarati / Devanagari / Latin; romanized Hindi/Gujarati
   handled by the LLM) → follow-up rewritten into standalone English search queries →
   hybrid retrieval (Pinecone similarity + exact match for fault/parameter codes like `E30`, `F1-02`) →
   grounded answer in the user's language with `[p. N]` citations → clickable page preview.
3. If the manual doesn't contain the answer, the assistant says so in the user's language.

## Plugging in another voice model
Create `server/src/voice/<name>.ts` implementing `VoiceProvider` (`transcribe` and/or `synthesize`),
register it in `server/src/voice/index.ts`, and set `VOICE_STT=<name>` / `VOICE_TTS=<name>` in `server/.env`.
The frontend switches to server-side audio automatically.
# voice-agent-demo
