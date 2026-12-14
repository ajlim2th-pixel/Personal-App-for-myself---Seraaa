"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  useSeraaaVoice as useVoiceCore,
} from "./useSeraaaVoiceCore";

import type {
  Prefs,
} from "@/lib/seraaa/types";

import {
  createSpeechSegments,
  getCharacterMood,
  selectExpressiveVoice,
} from "@/lib/seraaa/expressiveSpeech";

type Controls = {
  enable(): void;

  mute(): void;

  begin(): void;

  finish(text: string): void;

  stop(): void;
};

type SpeechJob = {
  id: number;
  text: string;
};

export function useSeraaaVoice(
  prefs: Prefs,
  onFinal: (text: string) => void
) {
  const core = useVoiceCore(
    prefs,
    onFinal
  );

  const {
    api: coreApi,
    pulse,
    enabled,
    voices,
  } = core;

  const api =
    useRef<Controls | null>(null);

  const [job, setJob] =
    useState<SpeechJob | null>(null);

  const [
    expressiveSpeaking,
    setExpressiveSpeaking,
  ] = useState(false);

  const [
    playbackIssue,
    setPlaybackIssue,
  ] = useState("");

  const jobId = useRef(0);

  const activePlayback =
    useRef<(() => void) | null>(null);

  const currentJob =
    useRef<SpeechJob | null>(null);

  const mounted = useRef(false);

  const latest = useRef({
    prefs,
    voices,
    enabled,
  });

  useLayoutEffect(() => {
    latest.current = {
      prefs,
      voices,
      enabled,
    };
  }, [
    prefs,
    voices,
    enabled,
  ]);

  // ===================================================
  // Connect dashboard controls
  // ===================================================

  useEffect(() => {
    mounted.current = true;

    function cancelPlayback() {
      jobId.current++;

      currentJob.current = null;

      const cancel =
        activePlayback.current;

      activePlayback.current = null;

      cancel?.();

      if (mounted.current) {
        setJob(null);

        setExpressiveSpeaking(false);
      }
    }

    function settleCore() {
      coreApi.current?.finish("");
    }

    api.current = {
      enable() {
        setPlaybackIssue("");

        coreApi.current?.enable();
      },

      mute() {
        const wasSpeaking =
          currentJob.current !== null;

        cancelPlayback();

        coreApi.current?.mute();

        if (wasSpeaking) {
          settleCore();
        }

        setPlaybackIssue("");
      },

      begin() {
        cancelPlayback();

        setPlaybackIssue("");

        coreApi.current?.begin();
      },

      finish(text: string) {
        const reply = text.trim();

        cancelPlayback();

        if (
          !reply ||
          !latest.current.enabled
        ) {
          settleCore();

          return;
        }

        if (
          !window.speechSynthesis ||
          !window.SpeechSynthesisUtterance
        ) {
          setPlaybackIssue(
            "Speech playback is unavailable."
          );

          settleCore();

          return;
        }

        // Hold recognition while the
        // expressive voice is speaking.

        coreApi.current?.begin();

        const nextJob: SpeechJob = {
          id: ++jobId.current,
          text: reply,
        };

        currentJob.current = nextJob;

        setJob(nextJob);

        setExpressiveSpeaking(true);
      },

      stop() {
        const wasSpeaking =
          currentJob.current !== null;

        cancelPlayback();

        if (wasSpeaking) {
          settleCore();
        } else {
          coreApi.current?.stop();
        }
      },
    };

    return () => {
      mounted.current = false;

      jobId.current++;

      currentJob.current = null;

      const cancel =
        activePlayback.current;

      activePlayback.current = null;

      cancel?.();

      api.current = null;
    };
  }, [coreApi]);

  // ===================================================
  // Cancel speech if the core gets muted
  // ===================================================

  useEffect(() => {
    if (
      enabled ||
      !currentJob.current
    ) {
      return;
    }

    jobId.current++;

    currentJob.current = null;

    const cancel =
      activePlayback.current;

    activePlayback.current = null;

    cancel?.();

    setJob(null);

    setExpressiveSpeaking(false);

    coreApi.current?.finish("");
  }, [
    enabled,
    coreApi,
  ]);

  // ===================================================
  // Expressive playback
  // ===================================================

  useEffect(() => {
    if (
      !job ||
      !enabled ||
      currentJob.current?.id !== job.id
    ) {
      return;
    }

    const synth =
      window.speechSynthesis;

    const settings =
      latest.current.prefs;

    const mood =
      getCharacterMood(pulse);

    const segments =
      createSpeechSegments(
        job.text,
        mood,
        settings
      );

    const availableVoices =
      synth.getVoices();

    const selectedVoice =
      selectExpressiveVoice(
        availableVoices.length
          ? availableVoices
          : latest.current.voices,
        settings
      );

    let cancelled = false;

    let completed = false;

    let index = 0;

    let pauseTimer = 0;

    let animationTimer = 0;

    let watchdog = 0;

    let lastBoundary = 0;

    let activeUtterance:
      | SpeechSynthesisUtterance
      | null = null;

    function active() {
      return (
        !cancelled &&
        !completed &&
        mounted.current &&
        currentJob.current?.id ===
          job!.id &&
        jobId.current === job!.id
      );
    }

    function debug(message: string) {
      if (
        process.env.NODE_ENV ===
        "development"
      ) {
        console.info(
          `[Seraaa Voice] ${message}`
        );
      }
    }

    function clearTimers() {
      clearTimeout(pauseTimer);

      clearTimeout(watchdog);

      clearInterval(animationTimer);
    }

    function clearAnimation() {
      pulse.current
        ?.getAnimations()
        .forEach((animation) => {
          animation.cancel();
        });
    }

    function detachUtterance() {
      if (!activeUtterance) {
        return;
      }

      activeUtterance.onstart = null;

      activeUtterance.onend = null;

      activeUtterance.onerror = null;

      activeUtterance.onboundary = null;
    }

    function cancel() {
      if (cancelled) {
        return;
      }

      cancelled = true;

      clearTimers();

      clearAnimation();

      detachUtterance();

      if (activeUtterance) {
        activeUtterance = null;

        synth.cancel();
      }
    }

    function complete(
      errorMessage = ""
    ) {
      if (!active()) {
        return;
      }

      completed = true;

      clearTimers();

      clearAnimation();

      detachUtterance();

      if (
        errorMessage &&
        activeUtterance
      ) {
        synth.cancel();
      }

      activeUtterance = null;

      activePlayback.current = null;

      currentJob.current = null;

      setJob(null);

      setExpressiveSpeaking(false);

      setPlaybackIssue(
        errorMessage
      );

      // Release the original microphone
      // engine and restore listening.

      coreApi.current?.finish("");

      debug(
        "Voice response completed."
      );
    }

    // =================================================
    // Character movement
    // =================================================

    function animateWord() {
      if (
        !active() ||
        document.hidden ||
        !latest.current.prefs.animate ||
        window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches
      ) {
        return;
      }

      const element = pulse.current;

      if (!element) {
        return;
      }

      const height =
        mood === "happy"
          ? 2.5
          : mood === "thinking"
            ? 0.9
            : mood === "sassy"
              ? 1.3
              : 1.6;

      const rotation =
        mood === "sassy"
          ? -0.45
          : mood === "happy"
            ? 0.3
            : 0;

      element.animate(
        [
          {
            transform:
              "translateY(0) scale(1) rotate(0deg)",
          },
          {
            transform:
              `translateY(-${height}px) ` +
              `scale(.995,1.012) ` +
              `rotate(${rotation}deg)`,
          },
          {
            transform:
              "translateY(0) scale(1) rotate(0deg)",
          },
        ],
        {
          duration: 155,
          easing: "ease-in-out",
        }
      );
    }

    // =================================================
    // Play one sentence
    // =================================================

    function speakNext() {
      if (!active()) {
        return;
      }

      if (
        index >= segments.length
      ) {
        complete();

        return;
      }

      const segment =
        segments[index];

      try {
        const speech =
          new SpeechSynthesisUtterance(
            segment.text
          );

        activeUtterance = speech;

        speech.voice = selectedVoice;

        speech.lang =
          selectedVoice?.lang ??
          settings.lang;

        speech.rate =
          segment.rate;

        speech.pitch =
          segment.pitch;

        speech.volume = 1;

        speech.onstart = () => {
          if (
            !active() ||
            activeUtterance !== speech
          ) {
            return;
          }

          lastBoundary = Date.now();

          animateWord();

          clearInterval(
            animationTimer
          );

          animationTimer =
            window.setInterval(() => {
              if (
                !active() ||
                document.hidden
              ) {
                return;
              }

              if (
                Date.now() -
                  lastBoundary >
                420
              ) {
                animateWord();
              }
            }, 190);
        };

        speech.onboundary = (
          event
        ) => {
          if (
            !active() ||
            activeUtterance !== speech ||
            event.name !== "word"
          ) {
            return;
          }

          lastBoundary = Date.now();

          animateWord();
        };

        speech.onend = () => {
          if (
            !active() ||
            activeUtterance !== speech
          ) {
            return;
          }

          clearTimeout(watchdog);

          clearInterval(
            animationTimer
          );

          detachUtterance();

          activeUtterance = null;

          index++;

          if (
            index >= segments.length
          ) {
            complete();

            return;
          }

          // Background timers may be
          // throttled by Chrome.
          // Avoid unnecessary pauses there.

          if (document.hidden) {
            speakNext();

            return;
          }

          pauseTimer =
            window.setTimeout(
              speakNext,
              segment.pause
            );
        };

        speech.onerror = (
          event
        ) => {
          if (
            !active() ||
            activeUtterance !== speech
          ) {
            return;
          }

          debug(
            `Playback event: ${event.error}`
          );

          complete(
            "Voice playback was interrupted. Your reply is still in chat."
          );
        };

        clearTimeout(watchdog);

        watchdog =
          window.setTimeout(() => {
            if (
              !active() ||
              activeUtterance !== speech
            ) {
              return;
            }

            complete(
              "Voice playback timed out. Listening has resumed."
            );
          },
          Math.max(
            15000,
            (segment.text.length * 180) /
              segment.rate
          )
        );

        if (synth.paused) {
          synth.resume();
        }

        synth.speak(speech);
      } catch {
        complete(
          "Couldn't play this voice. Try another speaking voice."
        );
      }
    }

    activePlayback.current = cancel;

    if (!segments.length) {
      complete();

      return;
    }

    debug(
      `Mood: ${mood}`
    );

    debug(
      `Voice: ${
        selectedVoice?.name ??
        "Browser default"
      }`
    );

    debug(
      `Sentences: ${segments.length}`
    );

    // Allow recognition cancellation
    // to settle before speaking.

    pauseTimer = window.setTimeout(
      speakNext,
      180
    );

    return () => {
      cancel();

      if (
        activePlayback.current === cancel
      ) {
        activePlayback.current = null;
      }
    };
  }, [
    job,
    enabled,
    coreApi,
    pulse,
  ]);

  // ===================================================
  // Preserve the existing dashboard API
  // ===================================================

  return {
    api,

    status: expressiveSpeaking
      ? ("speaking" as const)
      : core.status,

    enabled: core.enabled,

    voices: core.voices,

    pulse: core.pulse,

    transcript: core.transcript,

    issue:
      playbackIssue ||
      core.issue,
  };
}