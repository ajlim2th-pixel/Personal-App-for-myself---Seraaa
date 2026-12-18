const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript"),
  fs = require("node:fs");
function load(file) {
  const source = fs.readFileSync("src/lib/" + file + ".ts", "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, require);
  return exports;
}
const { saveDecision, revision } = load("noteSync");
test("offline phone cannot overwrite laptop submission", () => {
  const base = revision({ updatedAt: 1 });
  assert.equal(saveDecision({ updatedAt: 1 }, base, "laptop"), "save");
  assert.equal(saveDecision({ revision: "laptop" }, base, "phone"), "recover");
});
test("retry is idempotent and deletion wins against stale drafts", () => {
  assert.equal(saveDecision({ revision: "ack" }, "old", "ack"), "acknowledged");
  assert.equal(saveDecision(undefined, "old", "op"), "recover");
  assert.equal(saveDecision(undefined, "new", "op"), "save");
  assert.equal(saveDecision({ revision: "old" }, "new", "op"), "recover");
});
const { standing } = load("grading");
const scores = [
  { date: "2026-01-01", kind: "Exam", earned: 70, possible: 100 },
  { date: "2026-01-02", kind: "Quiz", earned: 3, possible: 10 },
  { date: "2026-01-03", kind: "Quiz", earned: 15, possible: 20 },
];
test("default grade ignores missing categories", () => {
  assert.equal(standing(scores).value, 65);
  assert.equal(standing(scores).coverage, 60);
});
test("course policy is isolated and applies dates and lowest quiz", () => {
  const rule = { weights: [50, 20, 20, 10], from: "2026-01-02", drop: true };
  assert.equal(standing(scores, rule).value, 75);
  assert.equal(
    standing(scores, { ...rule, drop: false, average: true }).value,
    52.5,
  );
  assert.equal(standing(scores).value, 65);
});
const { matches } = load("paperSearch");
test("search uses literal text, case and word boundaries", () => {
  const doc = {
    descendants: (fn) =>
      fn(
        {
          isTextblock: true,
          content: { size: 15 },
          textBetween: () => "Lab lab labs .+",
        },
        0,
      ),
  };
  assert.equal(matches(doc, "lab").length, 3);
  assert.equal(matches(doc, "Lab", true).length, 1);
  assert.equal(matches(doc, "lab", false, true).length, 2);
  assert.equal(matches(doc, ".+").length, 1);
});
