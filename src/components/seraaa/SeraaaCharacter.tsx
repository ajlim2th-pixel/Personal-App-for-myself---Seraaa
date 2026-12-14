"use client";

import {
  useLayoutEffect,
  type ComponentProps,
} from "react";

import SeraaaCharacterArt from "./SeraaaCharacterArt";

import {
  setCharacterMood,
} from "@/lib/seraaa/expressiveSpeech";

type Props = ComponentProps<
  typeof SeraaaCharacterArt
>;

export default function SeraaaCharacter(
  props: Props
) {
  const {
    mood,
    pulse,
  } = props;

  useLayoutEffect(() => {
    setCharacterMood(
      pulse,
      mood
    );
  }, [
    mood,
    pulse,
  ]);

  return (
    <SeraaaCharacterArt
      {...props}
    />
  );
}