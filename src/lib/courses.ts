const titles: Record<string, string> = {
  CPE104L: "Programming Logic and Design",
  COE104: "Calculus 2",
  COE105L: "Physics for Engineers - Laboratory",
  AE101: "Academic English",
  CPE103: "Computer Engineering as a Discipline",
  RPH101: "Readings in Philippine History",
  CPE105L: "Computer Hardware Fundamentals",
  COE105: "Physics for Engineers - Lecture",
  STS101: "Science, Technology and Society",
};

export function courseId(subject: string) {
  const key = subject.trim().toUpperCase().replace(/\s+/g, " ");
  const compact = key.replace(/[\s-]/g, "");
  return "c-" + encodeURIComponent(titles[compact] ? compact : key);
}

export function courseName(subject: string) {
  return titles[courseId(subject).slice(2)] ?? subject;
}
