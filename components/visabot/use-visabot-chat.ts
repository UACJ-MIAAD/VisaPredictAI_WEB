"use client";

// Shared VisaBot chat state machine (BB1). Both chat surfaces — the floating
// widget (visabot.tsx) and the /asistente console (assistant-console.tsx) —
// compose this hook; only their UI shells and legitimate divergences remain
// in the components:
//   • surface "console" attaches a data chart to answers via `prepare` and
//     tracks events with a `surface` prop; the widget NEVER builds charts
//     (invariant of the Claude proxy: the widget prompt says no charts).
//   • widget aborts with vbNoIndex when retrieval fails (it has nothing else
//     to answer from); the console continues (a chart can still ground it).
import * as React from "react";
import { tr } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { resolveConversationQuery } from "@/lib/visabot/conversation";
import { PRIORITY_SOURCE } from "@/lib/visabot/priority-check.mjs";
import {
  retrieve,
  generate,
  warmUp,
  warmUpSemantic,
  isModelReady,
  isSemanticStarted,
  downloadProgress,
} from "./engine";
import { answerEventProps, isGuardRefusal, isTruncated } from "./observability";
import type { AgentChart, ChatMessage, ChartPayload, Lang, ServerSource, Source, SyntheticDescriptor } from "./types";

export type Surface = "widget" | "console";

// US I5: the DISPLAYED source list for an LLM answer is EXACTLY the server's
// {t:"sources"} frame — every source that actually entered the grounded prompt
// (rebuilt synthetics + hash-verified chunks) and nothing else. A chunk the
// server rejected is absent from the frame, so it can never be displayed.
// Local retrieval results contribute only the deep-link URL, matched by
// identical text (the server verified those exact bytes) or, for synthetics,
// by their reserved citation number.
export function mergeServerSources(local: Source[], server: ServerSource[] | undefined): Source[] {
  if (!server) return []; // no frame → nothing verifiably grounded the answer
  const byText = new Map(local.map((s) => [s.text, s]));
  return server.map((sv) => {
    // Agent tool sources carry a server-owned site path; only same-site paths are honoured.
    const serverUrl = typeof sv.url === "string" && /^\/(?!\/)/.test(sv.url) ? sv.url : "";
    // A tool source is never one of the local synthetics: pair those by number
    // only for legacy frames without a server path (same text still pairs).
    const l = byText.get(sv.text) ?? (serverUrl ? undefined : local.find((s) => s.synthetic && s.n === sv.n));
    const priority=Object.values(PRIORITY_SOURCE).includes(sv.source);
    const fallback=sv.source===PRIORITY_SOURCE.en?"/en/datos-historicos/#historico":"/datos-historicos/#historico";
    return { n: sv.n, title: sv.title, source: sv.source, text: sv.text, url: l?.url ?? (serverUrl || (priority?fallback:"")), synthetic: l?.synthetic ?? priority };
  });
}

// localStorage flag: the user already consented to the ~150 MB semantic
// download once — don't re-ask on later visits (AZ1).
const SEMANTIC_OK_KEY = "vb-semantic-ok";

type NetInfo = { saveData?: boolean; effectiveType?: string };

// Data-saver mode or a 2g-class connection → never auto-start the ~150 MB
// download, even with stored consent; only the explicit manual button.
export function isConstrainedConnection(): boolean {
  if (typeof navigator === "undefined") return false;
  const c = (navigator as Navigator & { connection?: NetInfo }).connection;
  if (!c) return false;
  return c.saveData === true || /(^|-)2g$/.test(c.effectiveType || "");
}

export function useVisabotChat({
  lang,
  surface,
  prepare,
  mergeFollowUp,
  buildAgentChart,
}: {
  lang: Lang;
  surface: Surface;
  /** console-only hook point: builds the chart for the (follow-up-augmented)
   *  query, prepends its synthetic grounding sources (display + extractive
   *  fallback only) and returns the structured descriptors the server rebuilds
   *  the grounding text from (US I1, #30). */
  prepare?: (rq: string, sources: Source[]) => { sources: Source[]; chart?: ChartPayload; synthetics?: SyntheticDescriptor[] };
  /** console-only: joins a follow-up fragment to the previous question so the
   *  entities the fragment names (country, table) replace the earlier ones.
   *  Without it the two are simply concatenated. */
  mergeFollowUp?: (prev: string, fragment: string) => string;
  /** console-only: draws the chart the agent chose (show_chart). When it
   *  returns a chart, it replaces the one `prepare` guessed from the wording. */
  buildAgentChart?: (chart: AgentChart) => ChartPayload | undefined;
}) {
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<number | null>(null);
  const [atBottom, setAtBottom] = React.useState(true);
  // semantic engine: consent/download started + model ready (AZ1)
  const [semantic, setSemantic] = React.useState(false);
  const [modelReady, setModelReady] = React.useState(false);
  const [dlProgress, setDlProgress] = React.useState(0);
  const [constrained, setConstrained] = React.useState(false);
  // visually-hidden aria-live status ("thinking", "answer ready", "copied") so
  // screen readers get discrete announcements instead of the streamed answer
  // re-announcing on every token (P4).
  const [liveStatus, setLiveStatus] = React.useState("");

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  // Active-send token. Every send bumps it; async stream continuations check
  // they still own it before mutating messages, so a new-chat / stop / rapid
  // resend during a live stream can't clobber a cleared or shifted array
  // (finding 8: `messages[last]` on an emptied array threw a TypeError).
  const seqRef = React.useRef(0);

  // pick up engine state from a previous mount in the same page load (the
  // module-level engine survives widget close/reopen) + sniff the connection.
  React.useEffect(() => {
    setConstrained(isConstrainedConnection());
    if (isSemanticStarted()) setSemantic(true);
    if (isModelReady()) setModelReady(true);
  }, []);

  const enableSemantic = React.useCallback((persist = true) => {
    if (persist) {
      try {
        localStorage.setItem(SEMANTIC_OK_KEY, "1");
      } catch {
        /* private mode */
      }
    }
    warmUpSemantic();
    setSemantic(true);
  }, []);

  // call when the surface becomes visible: BM25 index always; the semantic
  // engine only resumes automatically with stored consent AND a healthy
  // connection (saveData / 2g users must re-click, AZ1).
  const warm = React.useCallback(() => {
    warmUp();
    let ok = false;
    try {
      ok = localStorage.getItem(SEMANTIC_OK_KEY) === "1";
    } catch {
      /* private mode */
    }
    if (ok && !isConstrainedConnection()) enableSemantic(false);
  }, [enableSemantic]);

  // poll model readiness for the status pill while the download runs
  React.useEffect(() => {
    if (!semantic || modelReady) return;
    const iv = setInterval(() => {
      setDlProgress(downloadProgress());
      if (isModelReady()) {
        setDlProgress(100);
        setModelReady(true);
        clearInterval(iv);
      }
    }, 600);
    return () => clearInterval(iv);
  }, [semantic, modelReady]);

  const positionedChartRef = React.useRef<ChartPayload | undefined>(undefined);
  // autoscroll on new content if pinned to bottom
  React.useEffect(() => {
    const thread = scrollRef.current;
    if (!atBottom || !thread) return;
    if (!messages.length) { thread.scrollTo({top:0}); return; }
    const last = messages[messages.length - 1];
    const chart = last.chart && thread.querySelector(`#vb-chart-${messages.length - 1}`);
    const reply = chart?.closest(".vb-assistant-turn");
    // A completed chart answer opens at its visual, rather than scrolling past
    // the whole plot to the end of its explanatory text. Do this once per chart;
    // returning to the bottom later must not bounce the reader back to the plot.
    if (reply && positionedChartRef.current !== last.chart) {
      positionedChartRef.current = last.chart;
      thread.scrollTo({top:thread.scrollTop + reply.getBoundingClientRect().top - thread.getBoundingClientRect().top - 12});
    }
    else thread.scrollTo({ top: thread.scrollHeight });
  }, [messages, atBottom]);

  // Reset the auto-grown textarea back to one row once it is cleared (after
  // send): the height was set imperatively in onInput and otherwise stays tall
  // while empty (finding 20). Covers both surfaces (they share this inputRef).
  React.useEffect(() => {
    if (input === "" && inputRef.current) inputRef.current.style.height = "auto";
  }, [input]);

  const onScroll = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 60);
  }, []);

  const scrollToBottom = React.useCallback(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, []);

  const send = React.useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || busy) return;
      const mySeq = ++seqRef.current; // claim this turn
      const alive = () => seqRef.current === mySeq; // still the active turn?
      setInput("");
      setAtBottom(true);
      setBusy(true);
      setLiveStatus(tr(lang, "vbThinking"));
      track("VisaBot Query", surface === "console" ? { lang, surface } : { lang });
      const history = messages.map((m) => ({ role: m.role, content: m.content }));
      setMessages((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "" }]);

      // Época 3.1: history-aware retrieval — augment CLEAR follow-ups with the
      // previous user turn: a leading continuation connector ("y…"/"and…") OR a
      // 1–2 word fragment that is NOT itself a standalone question. Short direct
      // questions ("¿qué es FAD?", "what is DFF?") are left untouched so their
      // retrieval isn't polluted by the previous topic (finding 9).
      const rq = resolveConversationQuery(q, messages.filter((m) => m.role === "user").map((m) => m.content), mergeFollowUp);

      let sources: Source[] = [];
      try {
        sources = await retrieve(rq, lang, 6);
      } catch {
        if (surface === "widget") {
          // widget: no chart grounding — without the index there is nothing
          // to answer from, so fail honestly instead of hallucinating.
          if (alive()) {
            setMessages((m) => {
              if (!alive()) return m;
              const c = [...m];
              c[c.length - 1] = { role: "assistant", content: tr(lang, "vbNoIndex") };
              return c;
            });
            setBusy(false);
            abortRef.current = null;
            setLiveStatus(tr(lang, "vbNoIndex"));
          }
          return;
        }
        /* console: conversational — a chart can still ground the answer */
      }

      // Stop/new chat may happen while retrieval is still loading. Do not
      // start a fresh request after that turn has been invalidated.
      if (!alive()) return;

      // console-only: build the chart + synthetic grounding sources from the
      // follow-up-augmented query (rq), so "FAD" after "zoom india F1" still
      // resolves country+category+intent.
      let chart: ChartPayload | undefined;
      let synthetics: SyntheticDescriptor[] | undefined;
      if (prepare) {
        const p = prepare(rq, sources);
        sources = p.sources;
        chart = p.chart;
        synthetics = p.synthetics;
      }

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      // US I5: private latency metrics (aggregate buckets — never the query).
      const tStart = Date.now();
      let tFirst = 0;
      // Patch the live assistant placeholder (status line, agent chart).
      const patchLast = (patch: Partial<ChatMessage>) =>
        setMessages((m) => {
          if (!alive()) return m;
          const c = [...m];
          const last = c[c.length - 1];
          if (!last || last.role !== "assistant") return m;
          c[c.length - 1] = { ...last, ...patch };
          return c;
        });
      let agentChart: ChartPayload | undefined;
      let extraChart: ChartPayload | undefined; // the series chart kept under a priority-date card
      let agentChartRejected = false; // the server compared a date the local data cannot confirm
      if (chart) patchLast({ chart });
      try {
        const res = await generate(
          q,
          history,
          sources,
          lang,
          (delta) => {
            if (!tFirst) tFirst = Date.now(); // TTFT: first streamed token
            setMessages((m) => {
              if (!alive()) return m; // a newer turn / stop / new-chat superseded this stream
              const c = [...m];
              const last = c[c.length - 1];
              if (!last || last.role !== "assistant") return m;
              c[c.length - 1] = { ...last, content: last.content + delta };
              return c;
            });
          },
          ctrl.signal,
          surface,
          synthetics,
          {
            onStatus: (status) => patchLast({ status }),
            onReset: () => patchLast({ content: "" }),
            onChart: (d) => {
              const built = buildAgentChart?.(d);
              if (built && d.kind === "priority_check") {
                // The card answers "is my date current?"; the chart the user was
                // already looking at (or the forecast of that series) stays below
                // it instead of disappearing.
                const keep = chart && chart.kind !== "priorityCheck" ? chart
                  : buildAgentChart?.({ kind: "forecast", country: d.country, category: d.category, table: d.table });
                agentChart = built; extraChart = keep; agentChartRejected = false;
                patchLast({ chart: built, extraChart: keep });
              } else if (built && agentChart?.kind === "priorityCheck") {
                // a later chart never replaces the card: it becomes the chart below
                extraChart = built; patchLast({ extraChart: built });
              } else if (built) { agentChart = built; agentChartRejected = false; patchLast({ chart: built }); }
              // A rejected date comparison also removes the guessed chart, so the
              // comparison's source never points at a different picture.
              else if (d.kind === "priority_check" && !agentChart) { agentChartRejected = true; patchLast({ chart: undefined }); }
            },
          },
        );
        // US I5: for LLM answers the displayed sources are EXACTLY the server's
        // {t:"sources"} frame (everything that entered the grounded prompt —
        // synthetics + hash-verified chunks; rejected chunks are absent). The
        // extractive fallback keeps the local list: it is composed client-side
        // from those very chunks, with no server prompt involved.
        const displayed = res.extractive ? sources : mergeServerSources(sources, res.serverSources);
        // The agent's chart wins over the one guessed from the wording.
        const answerChart = agentChart ?? (agentChartRejected ? undefined : chart);
        const truncated = isTruncated(res.text); // server timeout cut (note appended by chat.mjs)
        setMessages((m) => {
          if (!alive()) return m;
          const c = [...m];
          c[c.length - 1] = {
            role: "assistant",
            content: res.text,
            sources: displayed,
            extractive: res.extractive,
            chart:answerChart,
            ...(answerChart && extraChart ? { extraChart } : {}),
            ...(truncated ? { incomplete: true } : {}),
          };
          return c;
        });
        if (alive()) setLiveStatus(tr(lang, "vbReady"));
        // US I5: aggregate answer metrics (TTFT / total / mode / nº sources /
        // guard / fallback / abstention / truncation) — fixed keys, no query.
        track(
          "VisaBot Answer",
          answerEventProps({
            lang,
            surface,
            mode: modelReady ? "dense" : "bm25",
            nSources: displayed.length,
            extractive: res.extractive,
            guard: isGuardRefusal(res.text),
            truncated,
            ttftMs: (tFirst || Date.now()) - tStart,
            totalMs: Date.now() - tStart,
          }),
        );
        if (res.extractive)
          track("VisaBot Fallback", surface === "console" ? { lang, surface } : { lang });
      } catch {
        setMessages((m) => {
          if (!alive()) return m;
          const c = [...m];
          const last = c[c.length - 1];
          if (!last) return m;
          c[c.length - 1] = { ...last, content: last.content || tr(lang, "vbError"), chart: agentChart ?? chart, extraChart, status: undefined };
          return c;
        });
        if (alive()) setLiveStatus(tr(lang, "vbError")); // don't leave SR announcing "thinking…"
      } finally {
        if (alive()) {
          setBusy(false);
          abortRef.current = null;
        }
      }
    },
    [busy, lang, messages, surface, prepare, mergeFollowUp, modelReady, buildAgentChart],
  );

  const stop = React.useCallback(() => {
    seqRef.current++; // invalidate the in-flight stream's continuations
    const hadStream = abortRef.current !== null;
    // US I5: aborting this signal propagates through engine.generate's fetch to
    // the Netlify function, whose ReadableStream `cancel` aborts the upstream
    // Anthropic request — the stop button really stops the generation.
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setLiveStatus("");
    // If stopped before any token arrived, remove the empty assistant
    // placeholder — the seq guard now prevents the finalizers from ever filling
    // it, so otherwise the "thinking…" spinner would hang forever (audit).
    // A PARTIAL answer stays visible and is marked incomplete (US I5).
    setMessages((m) => {
      if (!m.length || m[m.length - 1].role !== "assistant") return m;
      const last = m[m.length - 1];
      if (!last.content) return m.slice(0, -1);
      const c = [...m];
      c[c.length - 1] = { ...last, incomplete: true };
      return c;
    });
    if (hadStream) track("VisaBot Stop", { lang, surface }); // aggregate cancellation count — no query
  }, [lang, surface]);

  const newChat = React.useCallback(() => {
    stop();
    setMessages([]);
    setAtBottom(true);
    inputRef.current?.focus();
  }, [stop]);

  const copy = React.useCallback(
    (i: number, text: string) => {
      navigator.clipboard?.writeText(text);
      setCopiedId(i);
      setLiveStatus(tr(lang, "vbCopied"));
      setTimeout(() => setCopiedId((c) => (c === i ? null : c)), 1600);
    },
    [lang],
  );

  return {
    messages,
    setMessages,
    input,
    setInput,
    busy,
    send,
    stop,
    newChat,
    copy,
    copiedId,
    atBottom,
    setAtBottom,
    onScroll,
    scrollToBottom,
    scrollRef,
    inputRef,
    warm,
    semantic,
    modelReady,
    dlProgress,
    constrained,
    enableSemantic,
    liveStatus,
  };
}
