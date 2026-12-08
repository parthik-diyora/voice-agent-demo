// Outgoing HTTPS (OpenRouter, Pinecone) keeps its connections open between questions.
// Node's fetch closes an idle connection after 4 s, so every question paid new TLS handshakes to
// servers far away: about 0.8 s on the 16 parallel Pinecone queries of one question alone.
import { Agent, setGlobalDispatcher } from "undici";

setGlobalDispatcher(new Agent({ keepAliveTimeout: 120_000, keepAliveMaxTimeout: 600_000 }));
