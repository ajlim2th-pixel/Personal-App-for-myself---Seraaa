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

function slot(
  id: string,
  day: number,
  subject: string,
  start: string,
  end: string,
  section = "",
): ClassSlot {
  return { id, day, subject, section, start, end };
}

export const initialSchedule: ClassSlot[] = [
  slot("mon-cpe104l", 1, "CPE 104L", "10:00", "13:00", "CPE 1D"),
  slot("mon-coe104", 1, "COE 104", "14:00", "17:00", "CPE 1D"),
  slot("mon-coe105l", 1, "COE 105L", "17:00", "20:00", "CPE 1D"),

  slot("tue-ae101", 2, "AE 101", "08:00", "09:30"),
  slot("tue-cpe103", 2, "CPE 103", "13:00", "14:00", "CPE 1D"),
  slot("tue-rph101", 2, "RPH-101", "15:30", "17:00"),

  slot("wed-cpe104l", 3, "CPE 104L", "10:00", "13:00", "CPE 1D"),
  slot("wed-cpe105l", 3, "CPE 105L", "14:00", "17:00", "CPE 1D"),
  slot("wed-coe105", 3, "COE 105", "17:00", "20:00", "CPE 1D"),

  slot("thu-sts101", 4, "STS 101", "10:00", "12:00"),
  slot("thu-rph101", 4, "RPH-101", "14:00", "15:30"),

  slot("fri-ae101", 5, "AE 101", "07:00", "08:30"),
  slot("fri-sts101", 5, "STS 101", "11:30", "12:30", "CPE 1D"),
];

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