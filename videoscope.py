from datetime import datetime, timezone
from statistics import median
import requests

BASE = "https://www.googleapis.com/youtube/v3"

class YouTube:
    def __init__(self, key):
        self.key = key

    def get(self, endpoint, **params):
        try:
            response = requests.get(f"{BASE}/{endpoint}", params={**params, "key": self.key}, timeout=20)
        except requests.RequestException:
            raise RuntimeError("No se pudo conectar con YouTube.") from None
        if not response.ok:
            raise RuntimeError(f"YouTube API: HTTP {response.status_code}. Revisa la clave y cuota.")
        return response.json()

    def search(self, query, limit=25):
        data = self.get("search", part="snippet", type="video", q=query, maxResults=limit, relevanceLanguage="es")
        return self.details([x["id"]["videoId"] for x in data.get("items", [])])

    def channels(self, query):
        data = self.get("search", part="snippet", type="channel", q=query, maxResults=25)
        return [{"id": x["id"]["channelId"], "canal": x["snippet"]["title"]} for x in data.get("items", [])]

    def uploads(self, channel_id):
        data = self.get("channels", part="contentDetails", id=channel_id)
        if not data.get("items"):
            return []
        playlist = data["items"][0]["contentDetails"]["relatedPlaylists"]["uploads"]
        data = self.get("playlistItems", part="contentDetails", playlistId=playlist, maxResults=50)
        return self.details([x["contentDetails"]["videoId"] for x in data.get("items", [])])

    def details(self, ids):
        if not ids:
            return []
        data = self.get("videos", part="snippet,statistics", id=",".join(ids))
        return analyze(data.get("items", []))

def analyze(items, now=None):
    now = now or datetime.now(timezone.utc)
    rows = []
    for item in items:
        snippet = item["snippet"]
        published = datetime.fromisoformat(snippet["publishedAt"].replace("Z", "+00:00"))
        days = max(1, (now - published).total_seconds() / 86400)
        raw = item.get("statistics", {}).get("viewCount")
        views = int(raw) if raw is not None else None
        rows.append({"titulo": snippet["title"], "canal": snippet["channelTitle"],
                     "publicado": snippet["publishedAt"], "vistas": views,
                     "vistas_dia": round(views / days, 2) if views is not None else None,
                     "url": "https://www.youtube.com/watch?v=" + item["id"]})
    rates = [r["vistas_dia"] for r in rows if r["vistas_dia"] is not None]
    baseline = median(rates) if rates else 0
    for row in rows:
        rate = row["vistas_dia"]
        row["outlier"] = round(rate / baseline, 2) if baseline > 0 and rate is not None else None
    return sorted(rows, key=lambda r: r["vistas_dia"] if r["vistas_dia"] is not None else -1, reverse=True)
