import os, sqlite3
from contextlib import closing
from .schema import Meeting


def query(sql, args=()):
    with closing(sqlite3.connect(os.getenv("MEETING_DB", "meetings.sqlite"))) as db, db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS meetings(id TEXT PRIMARY KEY, body TEXT NOT NULL)"
        )
        return db.execute(sql, args).fetchall()


def save(m):
    query(
        "INSERT INTO meetings VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
        (m.id, m.model_dump_json()),
    )


def read(id):
    rows = query("SELECT body FROM meetings WHERE id=?", (id,))
    if rows:
        return Meeting.model_validate_json(rows[0][0])


def markdown(m):
    lines = [
        "# " + m.title,
        m.created_at.isoformat(),
        ", ".join(m.participants),
        "최종 분석 완료" if m.final else "최종 분석 미완료",
        "사용자 검토 완료" if m.reviewed else "사용자 검토 전",
        m.error,
    ]
    for title, items, display in [
        ("요약", m.summary, lambda x: x.text),
        ("안건", m.agendas, lambda x: f"{x.title} · {x.status}"),
        (
            "결정 및 변경 이력",
            m.decisions,
            lambda x: f"{x.topic} · {x.value} ({x.status})",
        ),
        (
            "업무",
            sorted(m.action_items, key=lambda x: x.assignee or ""),
            lambda x: (
                f"{x.assignee or '미정'} · {x.task} · {x.deadline_raw or '기한 미정'} ({x.status})"
            ),
        ),
    ]:
        lines += ["## " + title] + [
            f"- {display(x)} [{', '.join(x.evidence_ids)}]" for x in items
        ]
    history = [
        f"- {a.task} · {h.previous} → {h.current} [{', '.join(h.evidence_ids)}]"
        for a in m.action_items for h in a.deadline_history
    ]
    if history:
        lines += ["## 기한 변경 이력", *history]
    lines += ["## 확인 필요"] + ["- " + s for s in m.suggestions] + ["## 발언"]
    lines += [
        f"- {t.id} ({t.start_ms}–{t.end_ms} ms) {t.speaker} · {t.text}"
        for t in m.transcripts
    ]
    return "\n\n".join(lines)
