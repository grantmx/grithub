"use client";

import { useEffect, useRef, useState } from "react";
import { type NarrationGrant, getNarrationAction } from "@/app/(learn)/actions";
import { Icon } from "../Icon";
import styles from "./learn.module.css";

const SPEEDS = [1, 1.25, 1.5, 0.75] as const;

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export type AudioBarProps = {
  narrationId: string;
  /** Pre-load labels, e.g. "2 min" and "~0.8 MB". */
  durationLabel: string | null;
  sizeLabel: string | null;
  /** Estimated length until the file's own duration is known. */
  durationSeconds: number;
  /** Where the signed link comes from: the learner action unless given (course preview). */
  narrationAction?: (narrationId: string) => Promise<NarrationGrant>;
};

/**
 * Slim narration player (design decision 2026-12-03): the section read aloud.
 * Nothing loads until the learner presses Listen; the signed link is fetched
 * then and playback starts from that press. Play/pause, seek, time and speed.
 */
export function AudioBar(props: AudioBarProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(props.durationSeconds);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const retried = useRef(false);

  async function fetchLink(): Promise<string | null> {
    try {
      const grant = await (props.narrationAction ?? getNarrationAction)(props.narrationId);
      return grant.available ? grant.url : null;
    } catch {
      return null;
    }
  }

  async function start() {
    setState("loading");
    const url = await fetchLink();
    if (!url) {
      setState("unavailable");
      return;
    }
    setSrc(url);
    setState("ready");
  }

  // Start playing once the element exists (this follows the learner's press).
  useEffect(() => {
    const el = audioRef.current;
    if (state !== "ready" || !el || !src) return;
    el.playbackRate = speed;
    el.play().catch(() => setPlaying(false));
    // Only when a new link arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, state]);

  async function onError() {
    // The signed link may have expired (long pause): fetch a fresh one once.
    if (retried.current) {
      setState("unavailable");
      return;
    }
    retried.current = true;
    const at = audioRef.current?.currentTime ?? 0;
    const url = await fetchLink();
    if (!url) {
      setState("unavailable");
      return;
    }
    setSrc(url);
    requestAnimationFrame(() => {
      if (audioRef.current) audioRef.current.currentTime = at;
    });
  }

  function toggle() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => setPlaying(false));
    else el.pause();
  }

  function cycleSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }

  function seek(value: number) {
    if (audioRef.current) audioRef.current.currentTime = value;
    setTime(value);
  }

  if (state === "ready" && src) {
    return (
      <div className={styles.media}>
        <audio
          ref={audioRef}
          src={src}
          preload="auto"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onError={onError}
        />
        <div className={styles.audioBar}>
          <button
            type="button"
            className={styles.audioPlay}
            onClick={toggle}
            aria-label={playing ? "Pause" : "Play"}
          >
            <Icon name={playing ? "pause" : "play"} size={32} />
          </button>
          <input
            type="range"
            className={styles.audioSeek}
            min={0}
            max={Math.max(1, Math.round(duration))}
            step={1}
            value={Math.min(Math.round(time), Math.round(duration))}
            onChange={(e) => seek(Number(e.currentTarget.value))}
            aria-label="Position"
            aria-valuetext={`${clock(time)} of ${clock(duration)}`}
          />
          <span className={styles.audioTime} aria-hidden="true">
            {clock(time)} / {clock(duration)}
          </span>
          <button
            type="button"
            className={styles.audioSpeed}
            onClick={cycleSpeed}
            aria-label={`Playback speed ${speed} times. Change speed`}
          >
            {speed}×
          </button>
        </div>
      </div>
    );
  }

  const meta = [props.durationLabel, props.sizeLabel].filter(Boolean).join(" · ");
  return (
    <div className={styles.media}>
      <button
        type="button"
        className={styles.mediaStart}
        onClick={start}
        disabled={state === "loading"}
        aria-describedby={`narration-${props.narrationId}`}
      >
        <Icon name="audio" size={32} />
        <span>
          <span className={styles.mediaLabel}>
            {state === "loading" ? "Loading…" : "Listen"}
          </span>
          {meta ? <span className={styles.mediaMeta}> · {meta}</span> : null}
          <span id={`narration-${props.narrationId}`} className={styles.srOnly}>
            This section read aloud. Optional: the text below covers the same
            material.
          </span>
        </span>
      </button>
      {state === "unavailable" ? (
        <p className={styles.mediaNote} role="status">
          This audio isn&apos;t available right now. Everything you need is in
          the text below.
        </p>
      ) : null}
    </div>
  );
}
