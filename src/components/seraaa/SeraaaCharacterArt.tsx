"use client";

import {
  useEffect,
  useState,
  type RefObject,
} from "react";

import {
  moods,
  type Mood,
} from "@/lib/seraaa/types";

import styles from "./Seraaa.module.css";

function Fallback({
  mood,
}: {
  mood: Mood;
}) {
  const happy = mood === "happy";
  const sassy = mood === "sassy";
  const thinking = mood === "thinking";

  return (
    <svg
      viewBox="0 0 160 160"
      aria-hidden="true"
      className={styles.robot}
    >
      <defs>
        <linearGradient
          id="seraaa-body"
          x1="0"
          y1="0"
          x2="1"
          y2="1"
        >
          <stop
            offset="0%"
            stopColor="#426b5d"
          />
          <stop
            offset="100%"
            stopColor="#071b14"
          />
        </linearGradient>

        <radialGradient id="seraaa-aura">
          <stop
            offset="0%"
            stopColor="#34d399"
            stopOpacity=".3"
          />
          <stop
            offset="100%"
            stopColor="#34d399"
            stopOpacity="0"
          />
        </radialGradient>
      </defs>

      <circle
        cx="80"
        cy="80"
        r="78"
        fill="url(#seraaa-aura)"
      />

      <path
        d="M80 34V19"
        stroke="#8affcf"
        strokeWidth="4"
        strokeLinecap="round"
      />

      <circle
        cx="80"
        cy="16"
        r="6"
        fill="#34d399"
        className={styles.antenna}
      />

      <rect
        x="12"
        y="59"
        width="24"
        height="37"
        rx="11"
        fill="#153b30"
        stroke="#59eab4"
      />

      <rect
        x="124"
        y="59"
        width="24"
        height="37"
        rx="11"
        fill="#153b30"
        stroke="#59eab4"
      />

      <rect
        x="25"
        y="31"
        width="110"
        height="89"
        rx="33"
        fill="url(#seraaa-body)"
        stroke="#71e9b7"
        strokeWidth="2"
      />

      <rect
        x="35"
        y="43"
        width="90"
        height="61"
        rx="23"
        fill="#02100c"
        stroke="#245c48"
      />

      <g
        className={styles.eyes}
        stroke="#76ffcb"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      >
        {happy ? (
          <>
            <path d="M48 71Q57 55 66 71" />
            <path d="M94 71Q103 55 112 71" />
          </>
        ) : sassy ? (
          <>
            <path d="M48 59L67 69" />
            <path d="M94 69L112 59" />
          </>
        ) : thinking ? (
          <>
            <circle
              cx="57"
              cy="66"
              r="6"
            />
            <circle
              cx="103"
              cy="66"
              r="6"
            />
          </>
        ) : (
          <>
            <path d="M57 59V74" />
            <path d="M103 59V74" />
          </>
        )}
      </g>

      <path
        d={
          happy
            ? "M67 83Q80 98 93 83"
            : sassy
              ? "M68 87Q84 90 94 80"
              : thinking
                ? "M74 87H86"
                : "M69 85Q80 92 91 85"
        }
        fill="none"
        stroke="#8affcf"
        strokeWidth="3"
        strokeLinecap="round"
      />

      <path
        d="M55 117Q80 111 105 117L100 135Q80 145 60 135Z"
        fill="#173f32"
        stroke="#62d4a7"
        strokeWidth="2"
      />

      <path
        d="M68 127H92"
        stroke="#64ffbd"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function SeraaaCharacter({
  mood,
  status,
  pulse,
  animate,
}: {
  mood: Mood;
  status: string;
  pulse: RefObject<HTMLDivElement | null>;
  animate: boolean;
}) {
  const [loaded, setLoaded] =
    useState<Partial<Record<Mood, boolean>>>({});

  const [tilt, setTilt] =
    useState(0);

  const [visible, setVisible] =
    useState(true);

  useEffect(() => {
    let active = true;

    const images = moods.map((name) => {
      const image = new Image();

      image.onload = () => {
        if (!active) return;

        setLoaded((current) => ({
          ...current,
          [name]: true,
        }));
      };

      image.onerror = () => {
        if (!active) return;

        setLoaded((current) => ({
          ...current,
          [name]: false,
        }));
      };

      image.src = `/seraaa/${name}.png`;

      return image;
    });

    return () => {
      active = false;

      for (const image of images) {
        image.onload = null;
        image.onerror = null;
      }
    };
  }, []);

  useEffect(() => {
    const update = () =>
      setVisible(!document.hidden);

    update();

    document.addEventListener(
      "visibilitychange",
      update,
    );

    return () =>
      document.removeEventListener(
        "visibilitychange",
        update,
      );
  }, []);

  useEffect(() => {
    if (
      !animate ||
      !visible ||
      status === "speaking" ||
      status === "processing"
    ) {
      return;
    }

    let timer = 0;

    function schedule() {
      timer = window.setTimeout(() => {
        setTilt(
          Math.random() * 4 - 2,
        );

        schedule();
      }, 4000 + Math.random() * 6500);
    }

    schedule();

    return () => clearTimeout(timer);
  }, [animate, status, visible]);

  const activeMood =
    status === "processing" ||
    status === "listening"
      ? "thinking"
      : mood;

  const useFallback =
    loaded[activeMood] !== true;

  return (
    <div
      className={styles.character}
      data-status={status}
      data-motion={animate && visible}
      aria-hidden="true"
    >
      <div className={styles.shadow} />

      <div className={styles.aura} />

      <div className={styles.ring} />

      <div className={styles.wave} />

      <div className={styles.float}>
        <div
          className={styles.observe}
          style={{
            transform:
              animate && visible
                ? `rotate(${tilt}deg)`
                : "none",
          }}
        >
          <div className={styles.breathe}>
            <div className={styles.talk}>
              <div
                ref={pulse}
                className={styles.pulse}
              >
                <div className={styles.stage}>
                  {moods.map((name) => (
                    <div
                      key={name}
                      className={styles.expression}
                      data-active={
                        name === activeMood &&
                        !useFallback
                      }
                    >
                      {loaded[name] && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/seraaa/${name}.png`}
                          alt=""
                          draggable={false}
                          onError={() =>
                            setLoaded((current) => ({
                              ...current,
                              [name]: false,
                            }))
                          }
                        />
                      )}
                    </div>
                  ))}

                  {useFallback && (
                    <div
                      className={styles.expression}
                      data-active="true"
                    >
                      <Fallback mood={activeMood} />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}