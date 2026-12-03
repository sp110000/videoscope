# VideoScope

Open-source local-first YouTube research tool.

## Development
Python 3.10+. Create a virtual environment, install `requirements.txt`, and run `streamlit run app.py`. Obtain a YouTube Data API v3 key from Google Cloud and enter it in the sidebar. Never commit credentials.

Public metrics only; search results are not search volume. Outlier scores compare videos in the retrieved sample, not the entire platform.

Status: initial development; live API validation pending.
