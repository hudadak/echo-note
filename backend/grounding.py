"""High precision Korean cues for explicit assignments and replacements.

Keep source spans, never infer a person's identity from the speaker order.
"""
import re
from .schema import Op


def related(label, text):
    words = re.findall(r"[\w+#]+", label.casefold())
    return any(len(w) >= 2 and w in text.casefold() for w in words)


TIME = re.compile(
    r"(?:(?:오늘|내일|모레|[월화수목금토일]요일|\d+월\s*\d+일)\s*)?"
    r"(?:(?:오전|오후)\s*)?\d{1,2}시(?:\s*\d+분| 반)?|"
    r"\d{4}[-./]\d{1,2}[-./]\d{1,2}(?:[ T]\d\d:\d\d)?|\d+월\s*\d+일|오늘|내일|모레"
)
CHOICE = re.compile(r"([\w.+#-]+?)(?:으)?로\s*(?:변경|바꾸|확정|결정|채택|합의)")
OBJECT = re.compile(r"([\w+#-]+(?:\s+[\w+#-]+){0,2}?)(?:을|를|은|는)\s+")


def facts(m, t, confirmed):
    def emit(kind, target=None, **changes):
        return Op(kind=kind, target_id=target, changes=changes, evidence_ids=[t.id])

    for s in re.split(r"(?<=[.!?])\s+", t.text):
        agendas = [a for a in m.agendas if related(a.title, s)]
        match = CHOICE.search(s)
        if match and confirmed(s) and not TIME.search(match[1]):
            value = match[1]
            if value in ("것", "쪽", "예정", "방향"):
                continue
            old = next((d for d in reversed(m.decisions)
                        if d.value.casefold() in s.casefold() and d.status != "superseded"), None)
            if not agendas and old:
                agendas = [a for a in m.agendas if a.title == old.topic]
            if not agendas:
                previous = next((r for r in reversed(m.transcripts[:m.transcripts.index(t)])
                                 if value in r.text), None)
                if previous:
                    agendas = [a for a in m.agendas if related(a.title, previous.text)]
            topic = agendas[0].title if len(agendas) == 1 else old.topic if old else None
            if topic:
                yield emit("decision", topic=topic, value=value, status="confirmed")
                for a in agendas:
                    yield emit("agenda", a.id, status="RESOLVED")
                continue

        if confirmed(s) and not TIME.search(s) and re.search(r"기한|마감|변경|동의|합의|그렇게", s):
            pending = [a for a in m.action_items if a.proposed_deadline]
            if len(pending) == 1 and pending[0].proposal_ids[-1:] == [
                    r.id for r in m.transcripts[:m.transcripts.index(t)][-1:]]:
                a = pending[0]
                yield Op(kind="action", target_id=a.id, changes={"deadline_raw":a.proposed_deadline},
                         evidence_ids=[*a.proposal_ids, t.id])
                continue
        if not re.search(r"맡|담당|해야|만들|제작|해\s*주|마무리|까지|마감|기한|완성|완료", s):
            continue
        owners = [n for n in m.participants if re.search(
            rf"(?<!\w){re.escape(n)}(?:이가|이|가|은|는|님이|에게|님은)?(?=\s|[,.]|$)", s)]
        owner = owners[0] if len(owners) == 1 and not re.search(r"미정|아직|않|아니", s) else None
        deadline = TIME.search(s)
        existing = [a for a in m.action_items if a.task in s]
        task = None
        for obj in OBJECT.finditer(s):
            words = obj[1].split()
            while words and (words[0] in ("제가","저는","이제","일단","이번","그리고")
                             or any(words[0].startswith(n) for n in owners)
                             or TIME.search(words[0]) or words[0].endswith("까지")):
                words.pop(0)
            if words and words[-1] not in ("담당자","담당","마감","기한","시간","일정","것","저"):
                task = " ".join(words)
                break
        if not task and owner:
            part = re.split(re.escape(owner)+r"(?:이가|이|가|은|는|님이)?\s+", s)[-1]
            match = re.match(r"([\w+#-]+(?:\s+[\w+#-]+)?)\s+(?:담당|맡|마무리|완료)", part)
            task = match[1] if match else None
        if task and task in m.participants:
            task = None
        if not existing and not task and len(m.action_items) == 1 and re.search(r"마감|기한|담당자", s):
            existing = m.action_items
        if len(existing) == 1:
            task = existing[0].task
        if not task or len(existing)>1 or re.search("취소|진행하지 않|제작하지 않|만들지 않", s):
            continue
        values = {"task": task}
        if owner:
            values["assignee"] = owner
        if deadline and re.search(r"까지|마감|기한", s):
            values["deadline_raw"] = deadline[0]
        if re.search("완료했|완료됐", s):
            values["status"] = "done"
        yield emit("action", existing[0].id if existing else None, **values)
