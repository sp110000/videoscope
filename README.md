# VideoScope v0.2.0

Local-first YouTube research tool. Python 3.10+.

## Run
Install requirements with pip install -r requirements.txt, then streamlit run app.py.
Enable YouTube Data API v3 in Google Cloud. Restrict your API key to that service.
Enter the key in the sidebar or supply YOUTUBE_API_KEY through your local environment or OS secret manager. Never commit credentials. Rotate exposed keys.

## Features
Exact @handle, channel ID and supported YouTube URL resolution; channel name search; public channel statistics; comparison of up to five channels; topic search; recent uploads (up to 50); charts and CSV.
Quota estimates use traditional unit costs (search 100, other calls 1), not the official remaining quota. Public subscriber counts may be rounded or hidden. Outlier scores are relative to the sample; no keyword search volume or private analytics.
Run python -m pytest -q. Live API validation of this release remains pending.
