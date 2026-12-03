import re
from urllib.parse import urlparse
from datetime import datetime, timezone
from statistics import median
import requests

BASE = "https://www.googleapis.com/youtube/v3"

class YouTube:
    def __init__(self, key):
        self.key = key.strip()
        self.units = 0

    def get(self, endpoint, **params):
        self.units += 100 if endpoint == "search" else 1
        try:
            response = requests.get(f"{BASE}/{endpoint}", params={**params, "key": self.key}, timeout=20)
        except requests.RequestException:
            raise RuntimeError("No se pudo conectar con YouTube.") from None
        if not response.ok:
            try:
                error = response.json().get("error", {})
                reasons = [x.get("reason", "") for x in error.get("errors", []) + error.get("details", [])]
                reason = ", ".join(x for x in reasons if re.fullmatch(r"[A-Za-z0-9_]+", x))
            except (ValueError, TypeError):
                reason = ""
            raise RuntimeError(f"YouTube API: HTTP {response.status_code}. {reason or 'Revisa la clave y cuota.'}")
        return response.json()

    def search(self, query, limit=25):
        data = self.get("search", part="snippet", type="video", q=query, maxResults=limit, relevanceLanguage="es")
        return self.details([x["id"]["videoId"] for x in data.get("items", [])])

    def channels(self, query):
        kind, value = channel_reference(query)
        if kind == "search":
            data = self.get("search", part="snippet", type="channel", q=value, maxResults=25)
            ids = [x["id"]["channelId"] for x in data.get("items", [])]
            if not ids:
                return []
            params = {"id": ",".join(ids)}
        else:
            params = {kind: value}
        data = self.get("channels", part="snippet,statistics,contentDetails", **params)
        return [channel_row(x) for x in data.get("items", [])]

    def uploads(self, channel_id):
        kind, value = channel_reference(channel_id)
        if kind == "search":
            raise RuntimeError("Introduce un @handle, URL o ID de canal.")
        data = self.get("channels", part="contentDetails", **{kind: value})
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

def channel_reference(query):
    value = query.strip()
    if value.startswith(("youtube.com/", "www.youtube.com/", "m.youtube.com/")):
        value = "https://" + value
    if value.startswith(("https://", "http://")):
        url = urlparse(value)
        if url.hostname not in ("youtube.com", "www.youtube.com", "m.youtube.com"):
            raise RuntimeError("URL de YouTube no válida.")
        parts = url.path.strip("/").split("/")
        if parts[0].startswith("@"):
            value = parts[0]
        elif len(parts) >= 2 and parts[0] == "channel":
            value = parts[1]
        elif len(parts) >= 2 and parts[0] == "user":
            return "forUsername", parts[1]
        else:
            raise RuntimeError("Usa una URL de canal con @handle o ID.")
    if value.startswith("@") and len(value) > 1:
        return "forHandle", value
    if re.fullmatch(r"UC[A-Za-z0-9_-]{22}", value):
        return "id", value
    return "search", value

def channel_row(item):
    s = item["snippet"]
    stats = item.get("statistics", {})
    def count(name):
        return int(stats[name]) if name in stats else None
    return {"id": item["id"], "canal": s["title"],
            "descripcion": s.get("description", ""),
            "imagen": s.get("thumbnails", {}).get("default", {}).get("url"),
            "suscriptores": None if stats.get("hiddenSubscriberCount") else count("subscriberCount"),
            "videos": count("videoCount"), "vistas": count("viewCount"),
            "url": "https://www.youtube.com/channel/" + item["id"]}
