export const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const subjects = [
  "CPE 104L",
  "COE 104",
  "COE 105L",
  "AE 101",
  "CPE 103",
  "RPH-101",
  "CPE 105",
  "STS 101",
  "Personal",
] as const;

export interface ClassSlot {
  id: string;
  day: number;
  subject: string;
  section: string;
  start: string;
  end: string;
}

// Philippine Standard Time is UTC+08:00 year-round.
export function schoolDate(time = Date.now()) {
  return new Date(time + 8 * 3_600_000).toISOString().slice(0, 10);
}

export function schoolInstant(date: string, time = "00:00") {
  return Date.parse(`${date}T${time}:00+08:00`);
}

export function clockLabel(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export function schoolDateLabel(time: number) {
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(time);
}