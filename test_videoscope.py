from videoscope import analyze

def item(id, views):
    return {"id": id, "snippet": {"title": id, "channelTitle": "Test",
            "publishedAt": "2026-01-01T00:00:00Z"},
            "statistics": {} if views is None else {"viewCount": str(views)}}

def test_original_statistics_only_and_sorted():
    rows = analyze([item("a", 10), item("b", 20), item("c", 100)])
    assert [row["id"] for row in rows] == ["c", "b", "a"]
    assert rows[0]["vistas"] == 100
    assert "outlier" not in rows[0]
    assert "vistas_dia" not in rows[0]

def test_missing_statistics():
    row = analyze([item("a", None)])[0]
    assert row["vistas"] is None
    assert "outlier" not in row

def test_empty():
    assert analyze([]) == []

def test_zero_is_original_value():
    assert analyze([item("a", 0)])[0]["vistas"] == 0

from videoscope import YouTube, channel_reference, channel_row
import pytest

@pytest.mark.parametrize("query,expected", [
    ("@TeleTreinta", ("forHandle", "@TeleTreinta")),
    ("https://www.youtube.com/@TeleTreinta/videos", ("forHandle", "@TeleTreinta")),
    ("youtube.com/channel/UCylJe5QnD00InD88Alpy31A", ("id", "UCylJe5QnD00InD88Alpy31A")),
    ("Tele Treinta", ("search", "Tele Treinta")),
])
def test_reference(query, expected):
    assert channel_reference(query) == expected

def test_exact_handle(monkeypatch):
    api = YouTube("test")
    def get(endpoint, **params):
        assert endpoint == "channels"
        assert params["forHandle"] == "@TeleTreinta"
        return {"items": [{"id": "test", "snippet": {"title": "TeleTreinta"}, "statistics": {"subscriberCount": "1"}}]}
    monkeypatch.setattr(api, "get", get)
    assert api.channels("@TeleTreinta")[0]["suscriptores"] == 1

def test_hidden_subscribers():
    assert channel_row({"id": "test", "snippet": {"title": "Test"}, "statistics": {"hiddenSubscriberCount": True, "subscriberCount": "0"}})["suscriptores"] is None

def test_invalid_url():
    with pytest.raises(RuntimeError):
        channel_reference("https://example.com/@test")
