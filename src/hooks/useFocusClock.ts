"use client";
import { useEffect, useRef, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { getWorkspaceUid, ownerCollection } from "@/lib/firebase";
import { schoolDate } from "@/data/schedule";
import type { StudySession } from "@/lib/study";

type Round = {
  id: string;
  subject: string;
  minutes: number;
  rest: boolean;
  end: number;
  left: number;
};
type State = {
  round: Round | null;
  count: number;
  done: "study" | "break" | null;
};
const empty: State = { round: null, count: 0, done: null };
export type Sound = "Off" | "Rain" | "Brown noise";

function playNoise(ctx: AudioContext, sound: Sound) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = sound === "Rain" ? white * 0.055 : last * 0.65;
  }
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = sound === "Rain" ? 3500 : 500;
  source.buffer = buffer;
  source.loop = true;
  source.connect(filter).connect(ctx.destination);
  source.start();
  return source;
}

export function useFocusClock() {
  const [state, setState] = useState<State>(empty);
  const [ready, setReady] = useState(false);
  const [sound, setSound] = useState<Sound>("Off");
  const [error, report] = useState("");
  const audio = useRef<AudioContext | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const key = "study-v1:" + getWorkspaceUid();
  const { round, count, done } = state;
  function stopAudio() {
    source.current?.stop();
    source.current = null;
  }
  function play(option: Sound) {
    stopAudio();
    try {
      const ctx = (audio.current ??= new AudioContext());
      void ctx
        .resume()
        .catch(() => report("Audio unavailable. The timer still works."));
      if (option !== "Off") source.current = playNoise(ctx, option);
    } catch {
      report("Audio unavailable. The timer still works.");
    }
  }
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) setState(JSON.parse(saved));
    } catch {
      report("This tab cannot restore your timer.");
    }
    setReady(true);
    return () => {
      stopAudio();
      void audio.current?.close();
      audio.current = null;
    };
  }, [key]);
  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(key, JSON.stringify(state));
    } catch {
      report("Timer won't survive a refresh.");
    }
  }, [key, state, ready]);
  function finish(current: Round) {
    stopAudio();
    const ctx = audio.current;
    if (ctx?.state === "running") {
      const bell = ctx.createOscillator(),
        gain = ctx.createGain();
      bell.frequency.value = 660;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1);
      bell.connect(gain).connect(ctx.destination);
      bell.start();
      bell.stop(ctx.currentTime + 1);
    }
    if (!current.rest) {
      const session: StudySession = {
        minutes: current.minutes,
        subject: current.subject,
        finished: current.end,
        date: schoolDate(current.end),
      };
      try {
        void setDoc(
          doc(ownerCollection("studySessions"), current.id),
          session,
        ).catch(() =>
          report(
            "Could not save the completed session. Check your connection and permissions.",
          ),
        );
      } catch {
        report("Could not save the completed session.");
      }
    }
    setState((s) => ({
      count: s.count + (current.rest ? 0 : 1),
      round: null,
      done: current.rest ? "break" : "study",
    }));
  }
  useEffect(() => {
    if (!round?.end) return;
    let fired = false;
    let timer = 0;
    const check = () => {
      clearTimeout(timer);
      if (fired) return;
      const wait = round.end - Date.now();
      if (wait > 0) timer = window.setTimeout(check, wait);
      else {
        fired = true;
        finish(round);
      }
    };
    timer = window.setTimeout(check, Math.max(0, round.end - Date.now()));
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [round]);
  function start(subject: string, minutes: number, rest = false) {
    if (
      !ready ||
      round ||
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > 180
    )
      return;
    report("");
    play(rest ? "Off" : sound);
    const left = minutes * 60000;
    setState({
      count,
      done: null,
      round: {
        id: doc(ownerCollection("studySessions")).id,
        subject,
        minutes,
        rest,
        end: Date.now() + left,
        left,
      },
    });
  }
  function toggle() {
    if (!round) return;
    if (round.end && round.end <= Date.now()) return;
    if (round.end) stopAudio();
    else play(round.rest ? "Off" : sound);
    setState({
      ...state,
      round: round.end
        ? { ...round, left: round.end - Date.now(), end: 0 }
        : { ...round, end: Date.now() + round.left },
    });
  }
  function reset() {
    if (
      round &&
      !round.rest &&
      !window.confirm("Discard this unfinished session?")
    )
      return;
    stopAudio();
    setState({ round: null, count, done: null });
  }
  return {
    round,
    done,
    count,
    ready,
    error,
    start,
    toggle,
    reset,
    sound,
    changeSound: (v: Sound) => {
      setSound(v);
      if (round?.end && !round.rest) play(v);
    },
  };
}
export type FocusClock = ReturnType<typeof useFocusClock>;
