"use client";

import { Orb, type OrbAdapter, type OrbSignalListener } from "orb-ui";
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
  isSameOrigin,
  levelFromSamples,
  orbSignal,
  simulatedLevel,
  skipBack,
} from "@/lib/fundisa";
import { Icon } from "../Icon";
import styles from "./learn.module.css";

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
  source: OrbSource;
  /** Screen-reader name before play, e.g. "Listen to this lesson, 2 minutes". */
  label: string;
  /** Shown in the side drawer; no Transcript button without one. */
  transcript: string | null;
  /** One line beside the orb until the learner has played it on this device. */
  invite?: { text: string; storageKey: string };
};

function subscribeColumn(onChange: () => void): () => void {
  const mq = window.matchMedia(ORB_LARGE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * The narration player (design.md §14, 2026-12-10): an orb-ui cloud orb that
 * moves with the voice, floating fixed in the bottom-right corner (300px on
 * laptops, 72px on phones). Click/tap plays and pauses; hover or
 * keyboard focus (laptop) or a pausing touch (phone) shows ↺ 10 s and
 * Transcript. Nothing is downloaded until the learner starts it.
 */
export function FundisaOrb({
  source,
  label,
  transcript,
  invite,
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
  const pointerType = useRef<string>("mouse");
  const retried = useRef(false);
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

  function connectAnalyser(el: HTMLAudioElement) {
    if (!measured || analyser.current) return;
    try {
      const ctx = (audioCtx.current ??= new AudioContext());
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
    if (invite) {
      localStorage.setItem(invite.storageKey, "1");
      setShowInvite(false);
    }
    setMeasured(got.measurable);
    setSrc(got.url);
  }

  // Play once the element has the new link (this follows the learner's press).
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !src) return;
    connectAnalyser(el);
    void audioCtx.current?.resume();
    el.play().catch(() => setPhase("paused"));
    // Only when a new link arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  function play() {
    const el = audioRef.current;
    if (!el || !src) return void start();
    void audioCtx.current?.resume();
    el.play().catch(() => setPhase("paused"));
  }

  function resume() {
    setTouchOpen(false);
    play();
  }

  function onOrbPress() {
    const touch = pointerType.current === "touch";
    if (phase === "loading") return;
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
    if (source.kind === "file" || retried.current) {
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

  function openDrawer() {
    setDrawerOpen(true);
    requestAnimationFrame(() => drawerRef.current?.showModal());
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
      aria-label="Listen"
    >
      <div className={styles.orbRow}>
        <div className={styles.orbControls}>
          {touchOpen ? (
            <button
              type="button"
              className={styles.orbControl}
              onClick={resume}
              aria-label="Play"
            >
              <Icon name="play" />
            </button>
          ) : null}
          {/* <button
            type="button"
            className={styles.orbControl}
            onClick={back}
            disabled={!src}
            aria-label="Back 10 seconds"
          >
            <Icon name="replay10" />
          </button> */}
          {transcript ? (
            <button
              type="button"
              className={styles.orbControl}
              onClick={openDrawer}
            >
              Transcript
            </button>
          ) : null}
        </div>

        <button
          type="button"
          className={styles.orbButton}
          onPointerDown={(e) => (pointerType.current = e.pointerType)}
          onClick={onOrbPress}
          aria-label={orbLabel}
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
      </div>

      {showInvite && invite && phase === "rest" ? (
        <p className={styles.orbInvite}>{invite.text}</p>
      ) : null}
      {phase === "unavailable" ? (
        <p className={styles.orbInvite} role="status">
          This audio isn&apos;t available right now. Everything you need is in
          the text.
        </p>
      ) : null}

      {src ? (
        <audio
          ref={audioRef}
          src={src}
          preload="auto"
          crossOrigin={measured ? "anonymous" : undefined}
          onPlay={() => setPhase("playing")}
          onPause={() => setPhase("paused")}
          onEnded={() => setPhase("paused")}
          onError={onError}
        />
      ) : null}

      {transcript && drawerOpen ? (
        <dialog
          ref={drawerRef}
          className={styles.orbDrawer}
          aria-labelledby={drawerTitleId}
          onClose={() => setDrawerOpen(false)}
          onClick={(e) => {
            // A click on the backdrop (the dialog itself, outside its panel) closes it.
            if (e.target === e.currentTarget) drawerRef.current?.close();
          }}
        >
          <div className={styles.orbDrawerPanel}>
            <div className={styles.orbDrawerHead}>
              <h2 id={drawerTitleId} className={styles.cardTitle}>
                Transcript
              </h2>
              <button
                type="button"
                className={styles.orbControl}
                onClick={() => drawerRef.current?.close()}
                aria-label="Close transcript"
              >
                <Icon name="close" />
              </button>
            </div>
            <div className={styles.transcriptBody}>{transcript}</div>
          </div>
        </dialog>
      ) : null}
    </aside>
  );
}
