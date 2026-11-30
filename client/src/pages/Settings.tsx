import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { PageHeader } from "@/components/Layout";
import { Button, Card, CardContent, CardHeader, CardTitle, Select, Switch } from "@/components/ui";
import { api } from "@/lib/api";
import { LANGS, WELCOME } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import type { Health, Lang } from "@/lib/types";
import { browserSttSupported, browserTtsSupported, pickVoice, useSpeechOutput, useVoiceConfig, voicesFor } from "@/lib/voice";

export default function Settings() {
  const { settings, updateSettings } = useApp();
  const voiceCfg = useVoiceConfig();
  const [health, setHealth] = useState<Health | null>(null);
  const [, force] = useState(0);
  const speech = useSpeechOutput({ serverTts: voiceCfg.serverTts, rate: settings.speechRate, voiceNames: settings.voiceNames, serverVoices: settings.serverVoices });

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
    // Voices load asynchronously in some browsers.
    const t = setTimeout(() => force((n) => n + 1), 600);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8">
      <PageHeader title="Settings" description="Voice and assistant preferences. Language is detected automatically from each question." />

      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Conversation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Row title="Speak answers automatically" body="Read every answer aloud in the detected language.">
              <Switch checked={settings.autoSpeak} onCheckedChange={(v) => updateSettings({ autoSpeak: v })} />
            </Row>
            <Row title="Hands-free mode" body="After a spoken answer finishes, start listening for your follow-up question automatically.">
              <Switch checked={settings.handsFree} onCheckedChange={(v) => updateSettings({ handsFree: v })} />
            </Row>
            <Row title="Speaking speed" body={`${settings.speechRate.toFixed(2)}×`}>
              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={settings.speechRate}
                onChange={(e) => updateSettings({ speechRate: Number(e.target.value) })}
                className="w-40 accent-brand-600"
              />
            </Row>
          </CardContent>
        </Card>

        {voiceCfg.serverTts && voiceCfg.voices && (
          <Card>
            <CardHeader>
              <CardTitle>Voices</CardTitle>
              <span className="text-xs capitalize text-slate-500">{voiceCfg.tts} AI voices</span>
            </CardHeader>
            <CardContent className="space-y-3">
              {LANGS.map((l) => {
                const list = voiceCfg.voices?.[l.code] ?? [];
                const fallback = voiceCfg.defaultVoices?.[l.code] ?? list[0]?.id ?? "";
                const chosen = settings.serverVoices[l.code];
                const current = chosen && list.some((v) => v.id === chosen) ? chosen : fallback;
                return (
                  <div key={l.code} className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        {l.label} <span className="text-slate-400">· {l.native}</span>
                      </p>
                      <p className="text-xs text-slate-500">{list.length} voice(s) available · press play to hear it</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Select
                        className="w-64"
                        value={current}
                        onValueChange={(v) => updateSettings({ serverVoices: { ...settings.serverVoices, [l.code]: v } })}
                        options={list.map((v) => ({ value: v.id, label: v.id === fallback ? `${v.label} (default)` : v.label }))}
                      />
                      <Button variant="outline" size="icon" onClick={() => speech.speak(`test-${l.code}`, WELCOME[l.code as Lang].title + " " + WELCOME[l.code as Lang].body, l.code)}>
                        <Play />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}

        {!voiceCfg.serverTts && (
          <Card>
            <CardHeader>
              <CardTitle>Voices</CardTitle>
              <span className="text-xs text-slate-500">Browser text-to-speech</span>
            </CardHeader>
            <CardContent className="space-y-3">
              {!browserTtsSupported && <p className="text-sm text-red-600">This browser does not support speech output.</p>}
              {LANGS.map((l) => {
                const list = voicesFor(l.code);
                const current = pickVoice(l.code, settings.voiceNames[l.code]);
                return (
                  <div key={l.code} className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        {l.label} <span className="text-slate-400">· {l.native}</span>
                      </p>
                      <p className="text-xs text-slate-500">{list.length ? `${list.length} voice(s) available` : "No voice installed — try Microsoft Edge"}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {list.length > 0 && (
                        <Select
                          className="w-64"
                          value={current?.name ?? ""}
                          onValueChange={(v) => updateSettings({ voiceNames: { ...settings.voiceNames, [l.code]: v } })}
                          options={list.map((v) => ({ value: v.name, label: v.name.replace(/^Microsoft /, "").replace(/ - .*$/, "") }))}
                        />
                      )}
                      <Button variant="outline" size="icon" onClick={() => speech.speak(`test-${l.code}`, WELCOME[l.code as Lang].title + " " + WELCOME[l.code as Lang].body, l.code)}>
                        <Play />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>System</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
            <Info k="Answer model" v={health?.chatModel} />
            <Info k="Embedding model" v={health?.embeddingModel} />
            <Info k="Vector store" v={health ? `Pinecone · ${health.pineconeIndex} (${health.pinecone})` : undefined} />
            <Info k="Speech-to-text" v={voiceCfg.serverStt ? `${voiceCfg.stt} (auto language detection)` : browserSttSupported ? "Browser" : "Not supported in this browser"} />
            <Info k="Text-to-speech" v={voiceCfg.serverTts ? voiceCfg.tts : "Browser voices"} />
            <Info k="Missing keys" v={health ? (health.missingKeys.length ? health.missingKeys.join(", ") : "None") : undefined} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Row({ title, body, children }: { title: string; body?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-slate-800">{title}</p>
        {body && <p className="text-xs text-slate-500">{body}</p>}
      </div>
      {children}
    </div>
  );
}

function Info({ k, v }: { k: string; v?: string }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-slate-400">{k}</p>
      <p className="truncate text-slate-700">{v ?? "…"}</p>
    </div>
  );
}
