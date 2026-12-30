import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../src/facilitator.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { question } = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));

function check(assignee, deadline_raw, text = "발표 자료 준비") {
  return question({
    transcripts: [{ id: "t", text }],
    action_items: [{ evidence_ids: ["t"], task: text, assignee, deadline_raw }],
    agendas: [],
  }, "t")?.text;
}

test("담당자가 없으면 담당자를 묻는다", () => assert.match(check(null, "오후 5시"), /누가/));
test("기한이 없으면 일정을 묻는다", () => assert.match(check("다혜", null), /언제까지/));
test("둘 다 없으면 한 번에 묻는다", () => assert.match(check(null, null), /담당자와 마감 기한/));
test("답변이 반영되면 질문하지 않는다", () => assert.equal(check("다혜", "내일"), undefined));
test("질문과 취소된 발언은 건너뛴다", () => {
  for (const text of ["누가 맡을까요?", "자료 제작 취소"]) assert.equal(check(null, null, text), undefined);
});
test("마무리할 때 진행 중인 안건을 우선한다", () => {
  const q = question({
    transcripts: [{id:"t", text:"회의를 마무리하자"}],
    action_items: [],
    agendas: [{id:"a", status:"NOT_DISCUSSED"}, {id:"b", title:"발표", status:"IN_PROGRESS"}],
  }, "t");
  assert.equal(q.key, "agenda:b");
});
