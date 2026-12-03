from datetime import datetime, timezone
from videoscope import analyze

def item(id, views):
    return {"id": id, "snippet": {"title": id, "channelTitle": "Test",
            "publishedAt": "2026-01-01T00:00:00Z"},
            "statistics": {} if views is None else {"viewCount": str(views)}}

def test_outlier():
    rows = analyze([item("a", 10), item("b", 20), item("c", 100)],
                   datetime(2026, 1, 2, tzinfo=timezone.utc))
    assert rows[0]["outlier"] == 5
    assert rows[0]["vistas_dia"] == 100

def test_missing():
    assert analyze([item("a", None)])[0]["outlier"] is None

def test_empty():
    assert analyze([]) == []

def test_zero():
    assert analyze([item("a", 0)])[0]["outlier"] is None
