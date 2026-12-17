"use client";

import dynamic from "next/dynamic";
import { Orb, type OrbAdapter, type OrbSignalListener } from "orb-ui";
import type { FundisaTab } from "fundisa-ui/panel";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type NarrationGrant, getNarrationAction } from "@/app/(learn)/actions";
import {
  FUNDISA_ORB_THEME,
  ORB_LARGE_QUERY,
  ORB_SIZE,
  type OrbPhase,
  autoplayedKey,
  isSameOrigin,
  levelFromSamples,
  orbSignal,
  simulatedLevel,
  skipBack,
} from "@/lib/fundisa";
import { Icon } from "../Icon";
import { PanelBoundary } from "./PanelBoundary";
import styles from "./learn.module.css";
import clsx from "clsx";

// Fundisa's panel (chat + code editor) and its styles load only when opened.
const FundisaPanel = dynamic(() => import("./FundisaPanelClient"), {
  ssr: false,
  loading: () => <p className={styles.orbPanelLoading}>Loading…</p>,
});

/** Where the audio comes from: a file on this site, or a lesson's private narration. */
export type OrbSource =
  | { kind: "file"; src: string }
  | {
      kind: "narration";
      narrationId: string;
      /** Course preview passes its own action (preview roles, not enrolment). */
      action?: (narrationId: string) => Promise<NarrationGrant>;
    };

export type FundisaOrbProps = {
  /**
   * The audio, or null when the lesson has none yet: the orb then rests and
   * opens Fundisa's chat when pressed (design.md §14, 2026-12-17).
   */
  source: OrbSource | null;
  /** Screen-reader name before play, e.g. "Listen to this lesson, 2 minutes". */
  label: string;
  /** Shown in the side drawer; no Transcript button without one. */
  transcript: string | null;
  /** One line beside the orb until the learner has played it on this device. */
  invite?: { text: string; storageKey: string };
  /**
   * Start talking when the page opens (design.md §14, 2026-12-10). Browsers
   * allow it with sound only after the learner has clicked in the app (a
   * client-side navigation keeps that click); otherwise the orb waits for a tap.
   * Once per browser tab: after she has played, reloads don't start her again.
   */
  autoplay?: boolean;
  /**
   * Fundisa's chat (lesson pages, every course, phones too; design.md §14,
   * 2026-12-17): Transcript opens the chat, where the transcript is Fundisa's
   * first message. `editor` (coding programmes, 2026-12-11) adds the Editor
   * tab and a Code button on laptops. `scope` keeps the editor's files per
   * lesson in this browser.
   */
  chat?: { scope: string; editor: boolean };
};

/** sessionStorage can throw (storage disabled): treat that as "not played". */
function readFlag(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    // Without storage she may autoplay again after a reload; nothing breaks.
  }
}

function subscribeColumn(onChange: () => void): () => void {
  const mq = window.matchMedia(ORB_LARGE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * The narration player (design.md §14, 2026-12-10): an orb-ui cloud orb that
 * moves with the voice, floating fixed in the bottom-right corner (300px on
 * laptops, 72px on phones). Click/tap plays and pauses; hover or
 * keyboard focus (laptop) or a pausing touch (phone) shows one row under the
 * orb: ↺ 10 s, Play/Pause, Transcript and (coding programmes, laptops) Code.
 * With `autoplay` it starts by itself when the browser allows. Without a
 * `source` (no audio yet) it rests, and pressing it opens Fundisa's chat.
 */
export function FundisaOrb({
  source,
  label,
  transcript,
  invite,
  autoplay = false,
  chat,
}: FundisaOrbProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const drawerTitleId = useId();
  const [src, setSrc] = useState<string | null>(null);
  const [measured, setMeasured] = useState(false);
  const [phase, setPhase] = useState<OrbPhase>("rest");
  const [touchOpen, setTouchOpen] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  /** Set while the drawer shows Fundisa's panel instead of the plain transcript. */
  const [panelTab, setPanelTab] = useState<FundisaTab | null>(null);
  const pointerType = useRef<string>("mouse");
  const retried = useRef(false);
  /** True while the current play() was not started by the learner. */
  const autoAttempt = useRef(false);
  const phaseRef = useRef<OrbPhase>("rest");
  phaseRef.current = phase;

  // null until mounted: the orb draws on a canvas, so it renders client-side only.
  const wide = useSyncExternalStore(
    subscribeColumn,
    () => window.matchMedia(ORB_LARGE_QUERY).matches,
    () => null,
  );

  // The orb is driven through a tiny adapter so loudness updates every frame
  // without re-rendering React.
  const listeners = useRef(new Set<OrbSignalListener>());
  const [adapter] = useState<OrbAdapter>(() => ({
    subscribe(listener) {
      listeners.current.add(listener);
      listener(orbSignal(phaseRef.current, 0));
      return () => listeners.current.delete(listener);
    },
  }));
  const emit = (level: number) => {
    const s = orbSignal(phaseRef.current, level);
    for (const l of listeners.current) l(s);
  };

  // Web Audio, created on the first play (a user gesture) and kept.
  const audioCtx = useRef<AudioContext | null>(null);
  const analyser = useRef<AnalyserNode | null>(null);

  const inviteKey = invite?.storageKey;
  useEffect(() => {
    if (inviteKey) setShowInvite(localStorage.getItem(inviteKey) !== "1");
  }, [inviteKey]);

  // Loudness loop while playing.
  useEffect(() => {
    emit(0);
    if (phase !== "playing") return;
    let raf = 0;
    const started = performance.now();
    const buf = new Uint8Array(analyser.current?.fftSize ?? 0);
    const tick = (now: number) => {
      if (analyser.current && buf.length) {
        analyser.current.getByteTimeDomainData(buf);
        emit(levelFromSamples(buf));
      } else {
        emit(simulatedLevel(now - started));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  useEffect(() => () => void audioCtx.current?.close(), []);

  async function fetchSrc(): Promise<{
    url: string;
    measurable: boolean;
  } | null> {
    if (!source) return null;
    if (source.kind === "file")
      return { url: source.src, measurable: isSameOrigin(source.src) };
    try {
      const grant = await (source.action ?? getNarrationAction)(
        source.narrationId,
      );
      if (!grant.available) return null;
      // A storage link can be measured only if it allows CORS; playing it as
      // a CORS request without that would fail, so check first.
      const measurable = await fetch(grant.url, {
        method: "HEAD",
        mode: "cors",
      })
        .then((r) => r.ok)
        .catch(() => false);
      return { url: grant.url, measurable };
    } catch {
      return null;
    }
  }

  /**
   * Route the audio through an analyser to measure its loudness. Only when
   * the audio engine is running: a routed element plays through it, so a
   * suspended engine (no click yet) would make the voice silent.
   */
  async function connectAnalyser(el: HTMLAudioElement) {
    if (!measured || analyser.current) return;
    // Before any click on the page, Chrome leaves resume() pending until one
    // happens, which would hold up play(): skip measuring until then.
    if (autoAttempt.current && !navigator.userActivation?.hasBeenActive) return;
    try {
      const ctx = (audioCtx.current ??= new AudioContext());
      if (ctx.state !== "running") {
        // Never wait long on the engine: the voice matters more than the pulse.
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise((r) => setTimeout(r, 300)),
        ]);
      }
      if (ctx.state !== "running") return; // simulated pulse for now
      const node = ctx.createAnalyser();
      node.fftSize = 1024;
      ctx.createMediaElementSource(el).connect(node);
      node.connect(ctx.destination);
      analyser.current = node;
    } catch {
      analyser.current = null; // fall back to the simulated pulse
    }
  }

  async function start() {
    setPhase("loading");
    const got = await fetchSrc();
    if (!got) {
      setPhase("unavailable");
      return;
    }
    setMeasured(got.measurable);
    setSrc(got.url);
  }

  // Play once the element has the new link (after a press, or on open).
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !src) return;
    void playElement(el);
    // Only when a new link arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  const playedKey = source ? autoplayedKey(source) : null;

  // Autoplay: fetch and try to play as soon as the page opens, but only the
  // first time in this tab: once she has played, a refresh or any reload of
  // the page leaves her resting until pressed (design.md §14, 2026-12-15).
  useEffect(() => {
    if (!autoplay || !playedKey || readFlag(playedKey)) return;
    autoAttempt.current = true;
    void start();
    // Once per page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function playElement(el: HTMLAudioElement) {
    await connectAnalyser(el);
    try {
      await el.play();
    } catch {
      // Blocked autoplay rests quietly (the intro shows its invite line);
      // anything else is a pause the learner can undo.
      setPhase(autoAttempt.current ? "rest" : "paused");
    } finally {
      autoAttempt.current = false;
    }
  }

  function play() {
    autoAttempt.current = false;
    const el = audioRef.current;
    if (!el || !src) return void start();
    void playElement(el);
  }

  function pause() {
    audioRef.current?.pause();
  }

  function resume() {
    setTouchOpen(false);
    play();
  }

  function onOrbPress() {
    // No audio yet: the orb is the way into her chat.
    if (!source) {
      if (chat) openDrawer("chat");
      return;
    }
    const touch = pointerType.current === "touch";
    // Still fetching the link: the press waits for it. Link here (autoplay
    // stalled or blocked): treat the press as the learner's own play.
    if (phase === "loading" && !src) {
      autoAttempt.current = false;
      return;
    }
    if (phase === "playing") {
      audioRef.current?.pause();
      if (touch) setTouchOpen(true);
      return;
    }
    setTouchOpen(false);
    play();
  }

  async function onError() {
    // A signed link may expire during a long pause: fetch a fresh one once.
    if (!source || source.kind === "file" || retried.current) {
      setPhase("unavailable");
      return;
    }
    retried.current = true;
    const at = audioRef.current?.currentTime ?? 0;
    const got = await fetchSrc();
    if (!got) {
      setPhase("unavailable");
      return;
    }
    setSrc(got.url);
    requestAnimationFrame(() => {
      if (audioRef.current) audioRef.current.currentTime = at;
    });
  }

  function back() {
    const el = audioRef.current;
    if (el) el.currentTime = skipBack(el.currentTime);
  }

  // The chat opens on any screen; the editor is laptop-only (design.md §14,
  // 2026-12-11 and 2026-12-17).
  const editor = chat?.editor === true && wide === true;

  function openDrawer(tab: FundisaTab | null = null) {
    setPanelTab(tab);
    setDrawerOpen(true);
    requestAnimationFrame(() => drawerRef.current?.showModal());
  }

  function openTranscript() {
    openDrawer(chat ? "chat" : null);
  }

  const orbLabel =
    phase === "playing"
      ? "Pause"
      : phase === "paused"
        ? "Play"
        : phase === "loading"
          ? "Loading"
          : label;

  return (
    <aside
      className={styles.orbDock}
      data-open={touchOpen ? "true" : undefined}
      aria-label={source ? "Listen" : "Fundisa"}
    >
      <button
        type="button"
        className={styles.orbButton}
        onPointerDown={(e) => (pointerType.current = e.pointerType)}
        onClick={onOrbPress}
        aria-label={orbLabel}
        aria-haspopup={source ? undefined : "dialog"}
      >
        {wide === null ? (
          <span className={styles.orbPlaceholder} aria-hidden="true" />
        ) : (
          <Orb
            adapter={adapter}
            theme={FUNDISA_ORB_THEME}
            size={wide ? ORB_SIZE.wide : ORB_SIZE.corner}
            interactive={false}
            aria-hidden="true"
          />
        )}
      </button>

      {showInvite && invite && phase === "rest" ? (
        <p className={styles.orbInvite}>{invite.text}</p>
      ) : null}
      {phase === "unavailable" ? (
        <p className={styles.orbInvite} role="status">
          This audio isn&apos;t available right now. Everything you need is in
          the text.
        </p>
      ) : null}

      {/* One row at the bottom (design.md §14, 2026-12-11). Without audio
          there is nothing to play: only Code, on coding programmes. */}
      {source || editor ? (
        <div className={styles.orbControls}>
          {source ? (
            <>
              <button
                type="button"
                className={styles.orbControl}
                onClick={back}
                disabled={!src}
                aria-label="Back 10 seconds"
              >
                <Icon name="replay10" />
              </button>
              <button
                type="button"
                className={styles.orbControl}
                onClick={phase === "playing" ? pause : resume}
                disabled={phase === "loading" || phase === "unavailable"}
                aria-label={phase === "playing" ? "Pause" : "Play"}
              >
                <Icon name={phase === "playing" ? "pause" : "play"} />
              </button>
              {transcript ? (
                <button
                  type="button"
                  className={styles.orbControl}
                  onClick={openTranscript}
                >
                  Transcript
                </button>
              ) : null}
            </>
          ) : null}
          {editor ? (
            <button
              type="button"
              className={styles.orbControl}
              onClick={() => openDrawer("editor")}
              aria-haspopup="dialog"
            >
              <Icon name="code" /> Code
            </button>
          ) : null}
        </div>
      ) : null}

      {src ? (
        <audio
          ref={audioRef}
          src={src}
          preload="auto"
          crossOrigin={measured ? "anonymous" : undefined}
          onPlay={() => {
            setPhase("playing");
            if (playedKey) writeFlag(playedKey);
            if (inviteKey) {
              localStorage.setItem(inviteKey, "1");
              setShowInvite(false);
            }
          }}
          onPause={() => setPhase("paused")}
          onEnded={() => setPhase("paused")}
          onError={onError}
        />
      ) : null}

      {drawerOpen && (panelTab || transcript) ? (
        <dialog
          ref={drawerRef}
          className={styles.orbDrawer}
          aria-labelledby={drawerTitleId}
          onClose={() => {
            setDrawerOpen(false);
            setPanelTab(null);
          }}
          onClick={(e) => {
            // A click on the backdrop (the dialog itself, outside its panel) closes it.
            if (e.target === e.currentTarget) drawerRef.current?.close();
          }}
        >
          <div
            className={clsx(
              styles.orbDrawerPanel,
              panelTab && styles.orbDrawerFill,
            )}
          >
            <div className={styles.orbDrawerHead}>
              <h2 id={drawerTitleId} className={styles.cardTitle}>
                {panelTab ? "Fundisa" : "Transcript"}
              </h2>
              <button
                type="button"
                className={styles.orbControl}
                onClick={() => drawerRef.current?.close()}
                aria-label={panelTab ? "Close Fundisa" : "Close transcript"}
              >
                <Icon name="close" />
              </button>
            </div>
            {panelTab && chat ? (
              <div className={styles.orbPanelBody}>
                {chat.editor && !editor ? (
                  <p className={styles.orbLaptopNote}>
                    To code with Fundisa, open this lesson on a laptop.
                  </p>
                ) : null}
                <PanelBoundary
                  fallback={
                    <>
                      <p className={styles.orbLaptopNote} role="status">
                        Fundisa&apos;s chat couldn&apos;t open right now. The
                        lesson still works; try again later.
                      </p>
                      {transcript ? (
                        <div className={styles.transcriptBody}>
                          {transcript}
                        </div>
                      ) : null}
                    </>
                  }
                >
                  <FundisaPanel
                    transcript={transcript}
                    storageScope={chat.scope}
                    tab={editor ? panelTab : "chat"}
                    onTabChange={setPanelTab}
                    editor={editor}
                  />
                </PanelBoundary>
              </div>
            ) : (
              <div className={styles.transcriptBody}>{transcript}</div>
            )}
          </div>
        </dialog>
      ) : null}
    </aside>
  );
}
