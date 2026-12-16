"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { Prefs } from "@/lib/seraaa/types";

// =====================================================
// Native Chrome recognition
// =====================================================

interface NativeRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;

  onstart: (() => void) | null;

  onaudiostart: (() => void) | null;

  onspeechstart: (() => void) | null;

  onspeechend: (() => void) | null;

  onresult: ((event: {
    resultIndex: number;
    results: SpeechRecognitionResultList;
  }) => void) | null;

  onerror: ((event: {
    error: string;
    message?: string;
  }) => void) | null;

  onend: (() => void) | null;

  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionConstructor =
  new () => NativeRecognition;

type VoiceStatus =
  | "idle"
  | "listening"
  | "processing"
  | "speaking"
  | "muted"
  | "error";

type VoiceControls = {
  enable(): void;
  mute(): void;
  begin(): void;
  finish(text: string): void;
  stop(): void;
};

// =====================================================
// Configuration
// =====================================================

const RESTART_DELAY = 250;

const BACKGROUND_RESTART_DELAY = 500;

const DUPLICATE_WINDOW = 2500;

const MAX_FAILURES = 5;

const START_TIMEOUT = 12000;

const PAUSE_MS = 2500;
const FINAL_TIMEOUT = 10000;

const STOP_TIMEOUT = 2000;

const SESSION_TIMEOUT = 60000;

const WAKE_PATTERN =
  /^(?:hey[,\s]+)?(?:ser+a+|sarah?|sera+h|sierra|cer+a+|sara|serah)\b[,.!?\s:-]*/i;

// =====================================================
// Main hook
// =====================================================

export function useSeraaaVoice(
  prefs: Prefs,
  onFinal: (text: string) => void
) {
  const latest = useRef({
    prefs,
    onFinal,
  });

  useLayoutEffect(() => {
    latest.current = {
      prefs,
      onFinal,
    };
  }, [prefs, onFinal]);

  const api =
    useRef<VoiceControls | null>(null);

  const pulse =
    useRef<HTMLDivElement>(null);

  const [status, setStatus] =
    useState<VoiceStatus>("muted");

  const [enabled, setEnabled] =
    useState(false);

  const [transcript, setTranscript] =
    useState("");

  const [issue, setIssue] =
    useState("");

  const [voices, setVoices] =
    useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    const browser = window as Window & {
      SpeechRecognition?: RecognitionConstructor;
      webkitSpeechRecognition?: RecognitionConstructor;
    };

    const Recognition =
      browser.SpeechRecognition ??
      browser.webkitSpeechRecognition;

    const synth = window.speechSynthesis;

    let alive = true;

    let owner = false;

    let waiting = false;

    let working = false;

    let starting = false;

    let generation = 0;

    let failures = 0;

    let previousCommand = "";

    let previousCommandTime = 0;

    let recognition:
      | NativeRecognition
      | null = null;

    let utterance:
      | SpeechSynthesisUtterance
      | null = null;

    let releaseLock:
      | (() => void)
      | undefined;

    let microphoneStopped =
      Promise.resolve(true);

    let restartTimer = 0;

    let startTimer = 0;

    let sessionTimer = 0;

    let finalTimer = 0;
    let pauseTimer = 0;
    let pending = "";

    function waitForContinuation(text: string) {
      clearTimeout(pauseTimer);
      if (!text) return;
      pauseTimer = window.setTimeout(() => {
        if (!alive || !owner || working || utterance) return;
        stopRecognition();
        handleCommand(text);
      }, PAUSE_MS);
    }

    let animationTimer = 0;

    let speechWatchdog = 0;

    // =================================================
    // Logging
    // =================================================

    function debug(message: string) {
      if (
        process.env.NODE_ENV === "development"
      ) {
        console.info(
          `[Seraaa] ${message}`
        );
      }
    }

    // =================================================
    // Voice selection
    // =================================================

    function voiceScore(
      voice: SpeechSynthesisVoice
    ) {
      const preferred = [
        "microsoft aria",
        "microsoft jenny",
        "google us english",
        "samantha",
        "microsoft zira",
      ];

      const index = preferred.findIndex(
        (name) =>
          voice.name
            .toLowerCase()
            .includes(name)
      );

      if (index >= 0) {
        return index;
      }

      if (
        /^en/i.test(voice.lang) &&
        /natural/i.test(voice.name)
      ) {
        return 5;
      }

      if (/^en/i.test(voice.lang)) {
        return 6;
      }

      return 7;
    }

    function loadVoices() {
      if (!alive || !synth) {
        return;
      }

      try {
        const available = [
          ...synth.getVoices(),
        ].sort(
          (a, b) =>
            voiceScore(a) -
            voiceScore(b)
        );

        setVoices(available);
      } catch {
        setIssue(
          "Speaking voices are unavailable."
        );
      }
    }

    function selectVoice(
      settings: Prefs
    ): SpeechSynthesisVoice | null {
      if (!synth) return null;

      const available = [
        ...synth.getVoices(),
      ].sort(
        (a, b) =>
          voiceScore(a) -
          voiceScore(b)
      );

      const selected = available.find(
        (voice) =>
          voice.voiceURI ===
          settings.voice
      );

      if (selected) {
        return selected;
      }

      const languageMatch =
        available.find(
          (voice) =>
            voice.lang.toLowerCase() ===
            settings.lang.toLowerCase()
        );

      return (
        languageMatch ??
        available.find(
          (voice) =>
            /^en/i.test(voice.lang)
        ) ??
        available[0] ??
        null
      );
    }

    loadVoices();

    synth?.addEventListener(
      "voiceschanged",
      loadVoices
    );

    // =================================================
    // Timer management
    // =================================================

    function clearListeningTimers() {
      clearTimeout(restartTimer);

      clearTimeout(startTimer);

      clearTimeout(sessionTimer);

      clearTimeout(finalTimer);
    }

    function clearSpeakingTimers() {
      clearInterval(animationTimer);

      clearTimeout(speechWatchdog);
    }

    // =================================================
    // Microphone cleanup
    // =================================================

    function stopRecognition() {
      clearTimeout(pauseTimer);
      pending = "";
      clearListeningTimers();

      starting = false;

      const current = recognition;

      recognition = null;

      if (alive) {
        setTranscript("");
      }

      if (!current) {
        return;
      }

      current.onresult = null;

      current.onstart = null;

      current.onaudiostart = null;

      current.onspeechstart = null;

      current.onspeechend = null;

      current.onerror = null;

      microphoneStopped =
        new Promise<boolean>((resolve) => {
          let settled = false;

          const timeout = window.setTimeout(
            () => complete(false),
            STOP_TIMEOUT
          );

          function complete(success: boolean) {
            if (settled) return;

            settled = true;

            clearTimeout(timeout);

            current!.onend = null;

            resolve(success);
          }

          current.onend = () => {
            complete(true);
          };

          try {
            current.abort();
          } catch {
            complete(false);
          }
        });
    }

    // =================================================
    // Speech playback cleanup
    // =================================================

    function cancelSpeech() {
      clearSpeakingTimers();

      const current = utterance;

      utterance = null;

      if (current) {
        current.onstart = null;

        current.onend = null;

        current.onerror = null;

        current.onboundary = null;

        synth?.cancel();
      }

      pulse.current
        ?.getAnimations()
        .forEach((animation) => {
          animation.cancel();
        });
    }

    // =================================================
    // Manual mute
    // =================================================

    function mute(reason = "") {
      generation++;

      owner = false;

      waiting = false;

      starting = false;

      stopRecognition();

      cancelSpeech();

      const release = releaseLock;

      releaseLock = undefined;

      if (release) {
        void microphoneStopped.then(() => {
          release();
        });
      }

      if (alive) {
        setEnabled(false);

        setTranscript("");

        setIssue(reason);

        setStatus(
          reason ? "error" : "muted"
        );
      }

      debug("Microphone muted.");
    }

    // =================================================
    // Background-compatible restart scheduler
    // =================================================

    function scheduleListening(
      delay = RESTART_DELAY
    ) {
      clearTimeout(restartTimer);

      if (
        !alive ||
        !owner ||
        working ||
        starting ||
        recognition ||
        utterance
      ) {
        return;
      }

      setStatus("idle");

      const actualDelay = document.hidden
        ? Math.max(
            BACKGROUND_RESTART_DELAY,
            delay
          )
        : delay;

      restartTimer = window.setTimeout(
        () => {
          void startListening();
        },
        actualDelay
      );
    }

    // =================================================
    // Command handling
    // =================================================

    function handleCommand(raw: string) {
      if (
        !alive ||
        !owner ||
        working ||
        utterance
      ) {
        return;
      }

      const settings =
        latest.current.prefs;

      let text = raw.trim();

      setTranscript("");

      if (!text) {
        scheduleListening();

        return;
      }

      // Require a wake word in the background.
      // This reduces accidental commands from
      // videos, conversations and other audio.

      const requireWakeWord =
        settings.wake ||
        document.hidden;

      if (
        requireWakeWord &&
        !WAKE_PATTERN.test(text)
      ) {
        debug(
          "Waiting for Seraaa's wake word."
        );

        scheduleListening();

        return;
      }

      text = text
        .replace(WAKE_PATTERN, "")
        .trim();

      if (!text) {
        scheduleListening();

        return;
      }

      const key = text
        .toLowerCase()
        .replace(/[.!?]+$/, "")
        .trim();

      const now = Date.now();

      if (
        previousCommand === key &&
        now - previousCommandTime <
          DUPLICATE_WINDOW
      ) {
        debug(
          "Duplicate command ignored."
        );

        scheduleListening();

        return;
      }

      previousCommand = key;

      previousCommandTime = now;

      failures = 0;

      setIssue("");

      setStatus("processing");

      debug(
        document.hidden
          ? "Background command received."
          : "Foreground command received."
      );

      try {
        latest.current.onFinal(text);

        if (
          !working &&
          !utterance &&
          owner
        ) {
          scheduleListening(400);
        }
      } catch {
        setIssue(
          "I couldn't process that command."
        );

        scheduleListening(700);
      }
    }

    // =================================================
    // Native Chrome recognition
    // =================================================

    async function startListening() {
      if (
        !alive ||
        !owner ||
        working ||
        starting ||
        recognition ||
        utterance ||
        !Recognition
      ) {
        return;
      }

      if (synth?.speaking) {
        scheduleListening(350);

        return;
      }

      starting = true;

      const ticket = generation;

      const stopped =
        await microphoneStopped;

      if (
        !alive ||
        !owner ||
        generation !== ticket ||
        working ||
        utterance
      ) {
        starting = false;

        return;
      }

      if (!stopped) {
        microphoneStopped =
          Promise.resolve(true);

        mute(
          "Microphone cleanup timed out. Tap Unmute to retry."
        );

        return;
      }

      try {
        const current =
          new Recognition();

        recognition = current;

        starting = false;

        current.lang =
          latest.current.prefs.lang;

        current.continuous = true;

        current.interimResults = true;

        current.maxAlternatives = 1;

        let finished = false;

        let failed = false;

        let finalText = "";

        let interimText = "";

        const startedAt = Date.now();

        function active() {
          return (
            alive &&
            owner &&
            ticket === generation &&
            recognition === current &&
            !finished
          );
        }

        function recover(
          message: string
        ) {
          if (!active()) {
            return;
          }

          finished = true;

          failures++;

          stopRecognition();

          if (
            failures >= MAX_FAILURES
          ) {
            mute(message);

            return;
          }

          setIssue(message);

          scheduleListening(
            Math.min(
              500 *
                Math.pow(
                  2,
                  failures
                ),
              8000
            )
          );
        }

        // ---------------------------------------------
        // Recognition starts
        // ---------------------------------------------

        current.onstart = () => {
          if (!active()) return;

          clearTimeout(startTimer);

          setStatus("listening");

          setTranscript(pending);

          debug(
            document.hidden
              ? "Background listening active."
              : "Chrome listening active."
          );
        };

        current.onaudiostart = () => {
          if (!active()) return;

          debug("Microphone active.");
        };

        current.onspeechstart = () => {
          if (!active()) return;
          clearTimeout(pauseTimer);

          clearTimeout(finalTimer);

          setIssue("");

          setStatus("listening");

          debug("Speech detected.");
        };

        current.onspeechend = () => {
          if (!active()) return;

          if (finalText && !interimText) return;
          clearTimeout(finalTimer);

          finalTimer =
            window.setTimeout(() => {
              recover(
                "Chrome couldn't finish transcribing."
              );
            }, FINAL_TIMEOUT);
        };

        // ---------------------------------------------
        // Process transcription
        // ---------------------------------------------

        current.onresult = (event) => {
          if (!active()) return;

          failures = 0;

          const results = Array.from(
            event.results
          );

          finalText = results
            .filter(
              (result) =>
                result.isFinal
            )
            .map(
              (result) =>
                result[0].transcript
            )
            .join(" ")
            .trim();

          interimText = results
            .filter(
              (result) =>
                !result.isFinal
            )
            .map(
              (result) =>
                result[0].transcript
            )
            .join(" ")
            .trim();

          clearTimeout(finalTimer);
          clearTimeout(pauseTimer);
          const combined = [
            pending,
            finalText,
            interimText,
          ]
            .filter(Boolean)
            .join(" ")
            .trim();

          setTranscript(combined);

          setIssue("");

          // Chrome can finalize several phrases within a single question.
          if (combined && !interimText) waitForContinuation(combined);

          setStatus("listening");
        };

        // ---------------------------------------------
        // Error recovery
        // ---------------------------------------------

        current.onerror = (event) => {
          if (!active()) return;

          const code = event.error;

          debug(
            `Recognition event: ${code}`
          );

          switch (code) {
            case "no-speech": {
              return;
            }

            case "aborted": {
              failed = true;

              return;
            }

            case "network": {
              failed = true;

              setIssue(
                "Voice recognition needs an internet connection."
              );

              return;
            }

            case "not-allowed":
            case "service-not-allowed": {
              mute(
                "Chrome blocked microphone access. Return to Command Center and enable the microphone."
              );

              return;
            }

            case "audio-capture": {
              mute(
                "Your microphone is unavailable."
              );

              return;
            }

            case "language-not-supported": {
              mute(
                "Recognition language unavailable. Try English US."
              );

              return;
            }

            default: {
              failed = true;

              setIssue(
                `Recognition error: ${code}`
              );

              return;
            }
          }
        };

        // ---------------------------------------------
        // Automatic listening restart
        // ---------------------------------------------

        current.onend = () => {
          if (!active()) return;

          finished = true;

          clearListeningTimers();

          recognition = null;

          starting = false;

          microphoneStopped =
            Promise.resolve(true);

          if (!alive || !owner || working || utterance) return;

          // Chrome may close a session mid-turn. Keep completed phrases
          // through the restart, but never submit an unfinished fragment.
          if (failed || interimText) {
            clearTimeout(pauseTimer);
            pending = "";
            if (interimText) setIssue("I missed the end. Please repeat your question.");
          } else if (finalText) {
            pending = [pending, finalText].filter(Boolean).join(" ");
            waitForContinuation(pending);
          }
          setTranscript(pending);

          const duration =
            Date.now() - startedAt;

          if (
            failed ||
            duration < 1000
          ) {
            failures++;
          } else {
            failures = 0;
          }

          if (
            failures >= MAX_FAILURES
          ) {
            mute(
              "Listening paused after repeated browser errors. Tap Unmute to retry."
            );

            return;
          }

          const delay = pending ? 50 : failed
            ? Math.min(
                500 *
                  Math.pow(
                    2,
                    failures
                  ),
                8000
              )
            : RESTART_DELAY;

          scheduleListening(delay);
        };

        // ---------------------------------------------
        // Startup timeout
        // ---------------------------------------------

        startTimer = window.setTimeout(
          () => {
            recover(
              "Microphone startup timed out."
            );
          },
          START_TIMEOUT
        );

        // ---------------------------------------------
        // Session timeout
        // ---------------------------------------------

        sessionTimer =
          window.setTimeout(() => {
            if (!active()) return;

            try {
              current.stop();

              clearTimeout(finalTimer);

              finalTimer =
                window.setTimeout(() => {
                  recover(
                    "Recognition session timed out."
                  );
                }, FINAL_TIMEOUT);
            } catch {
              recover(
                "Could not restart recognition."
              );
            }
          }, SESSION_TIMEOUT);

        current.start();
      } catch (error) {
        if (
          !alive ||
          ticket !== generation
        ) {
          return;
        }

        starting = false;

        recognition = null;

        clearListeningTimers();

        if (
          error instanceof DOMException &&
          error.name === "NotAllowedError"
        ) {
          mute(
            "Allow microphone access in Chrome."
          );

          return;
        }

        failures++;

        if (
          failures >= MAX_FAILURES
        ) {
          mute(
            "Chrome couldn't start recognition. Tap Unmute to retry."
          );

          return;
        }

        scheduleListening(1000);
      }
    }

    // =================================================
    // Enable microphone manually
    // =================================================

    function enable() {
      if (
        !alive ||
        owner ||
        waiting ||
        working
      ) {
        return;
      }

      if (!Recognition) {
        mute(
          "Open Command Center in Google Chrome to use voice recognition."
        );

        return;
      }

      if (!window.isSecureContext) {
        mute(
          "Voice recognition requires HTTPS or localhost."
        );

        return;
      }

      if (!navigator.locks) {
        mute(
          "Microphone session locking is unavailable."
        );

        return;
      }

      const ticket = ++generation;

      waiting = true;

      setIssue("");

      setTranscript("");

      setStatus("idle");

      void navigator.locks
        .request(
          "emerald-seraaa-voice",
          {
            ifAvailable: true,
          },
          async (lock) => {
            if (
              !alive ||
              ticket !== generation
            ) {
              return;
            }

            if (!lock) {
              mute(
                "Seraaa is already listening in another tab."
              );

              return;
            }

            const stopped =
              await microphoneStopped;

            if (
              !alive ||
              ticket !== generation
            ) {
              return;
            }

            if (!stopped) {
              microphoneStopped =
                Promise.resolve(true);

              mute(
                "Microphone cleanup timed out. Tap Unmute again."
              );

              return;
            }

            waiting = false;

            owner = true;

            failures = 0;

            setEnabled(true);

            debug(
              "Chrome background voice enabled."
            );

            const held =
              new Promise<void>(
                (resolve) => {
                  releaseLock = resolve;
                }
              );

            void startListening();

            await held;
          }
        )
        .catch(() => {
          if (
            alive &&
            ticket === generation
          ) {
            mute(
              "Could not initialize voice control."
            );
          }
        });
    }

    // =================================================
    // Stop current spoken response
    // =================================================

    function stop() {
      generation++;

      cancelSpeech();

      stopRecognition();

      if (
        owner &&
        !working
      ) {
        scheduleListening(
          latest.current.prefs.cooldown
        );
      } else if (
        !owner &&
        alive
      ) {
        setStatus("muted");
      }
    }

    // =================================================
    // Speak assistant response
    // =================================================

    async function finish(text: string) {
      working = false;

      if (!owner) {
        if (alive) {
          setStatus("muted");
        }

        return;
      }

      const ticket = ++generation;

      stopRecognition();

      cancelSpeech();

      const stopped =
        await microphoneStopped;

      if (
        !alive ||
        !owner ||
        ticket !== generation
      ) {
        return;
      }

      if (!stopped) {
        microphoneStopped =
          Promise.resolve(true);

        mute(
          "Microphone did not stop correctly."
        );

        return;
      }

      const settings =
        latest.current.prefs;

      const reply = text.trim();

      if (!reply) {
        scheduleListening(
          settings.cooldown
        );

        return;
      }

      if (
        !synth ||
        !window.SpeechSynthesisUtterance
      ) {
        setIssue(
          "Speech playback is unavailable."
        );

        scheduleListening(
          settings.cooldown
        );

        return;
      }

      try {
        const speech =
          new SpeechSynthesisUtterance(
            reply
          );

        utterance = speech;

        const selected =
          selectVoice(settings);

        speech.voice = selected;

        speech.lang =
          selected?.lang ??
          settings.lang;

        speech.rate = Math.max(
          0.5,
          Math.min(
            2,
            settings.rate
          )
        );

        speech.pitch = Math.max(
          0,
          Math.min(
            2,
            settings.pitch
          )
        );

        speech.volume = 1;

        let lastBoundary = 0;

        // ---------------------------------------------
        // Only animate visible characters
        // ---------------------------------------------

        function animateCharacter() {
          if (
            !alive ||
            document.hidden ||
            utterance !== speech ||
            !latest.current.prefs.animate ||
            window.matchMedia(
              "(prefers-reduced-motion: reduce)"
            ).matches
          ) {
            return;
          }

          pulse.current?.animate?.(
            [
              {
                transform:
                  "translateY(0) scale(1)",
              },
              {
                transform:
                  "translateY(-1.5px) scale(.993,1.015)",
              },
              {
                transform:
                  "translateY(0) scale(1)",
              },
            ],
            {
              duration: 140,
              easing: "ease-in-out",
            }
          );
        }

        speech.onstart = () => {
          if (
            !alive ||
            utterance !== speech
          ) {
            return;
          }

          setStatus("speaking");

          setTranscript("");

          debug(
            document.hidden
              ? "Speaking in background."
              : "Speaking response."
          );

          clearInterval(animationTimer);

          animationTimer =
            window.setInterval(() => {
              if (
                !document.hidden &&
                Date.now() -
                  lastBoundary >
                  400
              ) {
                animateCharacter();
              }
            }, 160);
        };

        speech.onboundary = (event) => {
          if (
            event.name !== "word" ||
            utterance !== speech
          ) {
            return;
          }

          lastBoundary = Date.now();

          animateCharacter();
        };

        speech.onend = () => {
          if (
            !alive ||
            utterance !== speech
          ) {
            return;
          }

          utterance = null;

          clearSpeakingTimers();

          debug(
            "Response completed."
          );

          scheduleListening(
            latest.current.prefs.cooldown
          );
        };

        speech.onerror = () => {
          if (
            !alive ||
            utterance !== speech
          ) {
            return;
          }

          utterance = null;

          clearSpeakingTimers();

          setIssue(
            "Voice playback interrupted. Your reply is available in chat."
          );

          scheduleListening(
            latest.current.prefs.cooldown
          );
        };

        setStatus("speaking");

        speechWatchdog =
          window.setTimeout(
            () => {
              if (
                utterance !== speech
              ) {
                return;
              }

              stop();
            },
            Math.max(
              20000,
              (reply.length * 160) /
                speech.rate
            )
          );

        if (synth.paused) {
          synth.resume();
        }

        synth.speak(speech);
      } catch {
        cancelSpeech();

        setIssue(
          "Voice playback is unavailable."
        );

        scheduleListening(
          settings.cooldown
        );
      }
    }

    // =================================================
    // Existing dashboard controls
    // =================================================

    api.current = {
      enable,

      mute,

      stop,

      begin() {
        if (waiting) {
          mute();
        }

        generation++;

        working = true;

        stopRecognition();

        cancelSpeech();

        setTranscript("");

        setStatus("processing");

        debug("Processing command.");
      },

      finish(text: string) {
        void finish(text);
      },
    };

    // =================================================
    // Background and foreground lifecycle
    // =================================================

    function handleVisibility() {
      if (document.hidden) {
        debug(
          "Background mode active. Listening remains enabled."
        );

        return;
      }

      debug("Command Center visible.");

      if (
        owner &&
        !working &&
        !utterance &&
        !recognition &&
        !starting
      ) {
        scheduleListening(150);
      }
    }

    function handleResume() {
      if (
        owner &&
        !working &&
        !utterance &&
        !recognition &&
        !starting
      ) {
        scheduleListening(250);
      }
    }

    function handleOnline() {
      if (
        owner &&
        !working &&
        !utterance &&
        !recognition &&
        !starting
      ) {
        failures = 0;

        setIssue("");

        scheduleListening(500);
      }
    }

    function handlePageHide() {
      mute();
    }

    document.addEventListener(
      "visibilitychange",
      handleVisibility
    );

    document.addEventListener(
      "resume",
      handleResume
    );

    window.addEventListener(
      "online",
      handleOnline
    );

    window.addEventListener(
      "pagehide",
      handlePageHide
    );

    // =================================================
    // Component cleanup
    // =================================================

    return () => {
      alive = false;

      mute();

      api.current = null;

      synth?.removeEventListener(
        "voiceschanged",
        loadVoices
      );

      document.removeEventListener(
        "visibilitychange",
        handleVisibility
      );

      document.removeEventListener(
        "resume",
        handleResume
      );

      window.removeEventListener(
        "online",
        handleOnline
      );

      window.removeEventListener(
        "pagehide",
        handlePageHide
      );
    };
  }, []);

  return {
    api,
    status,
    enabled,
    voices,
    pulse,
    transcript,
    issue,
  };
}