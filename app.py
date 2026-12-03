import csv
import io
import os
import streamlit as st
from videoscope import YouTube

st.set_page_config(page_title="VideoScope", page_icon="🔎", layout="wide")
st.title("VideoScope")
st.caption("v0.2.0 · Inteligencia audiovisual · YouTube Data API v3")
key = st.sidebar.text_input("Clave API de YouTube", value=os.getenv("YOUTUBE_API_KEY", ""), type="password")
st.sidebar.caption("Clave local: variable YOUTUBE_API_KEY. No se guarda en el repositorio.")
quota = st.sidebar.empty()
mode = st.sidebar.radio("Módulo", ["Videos por tema", "Buscar canales", "Videos de un canal", "Comparar canales"])
st.header(mode)
query = st.text_area("Un @handle, URL o ID por línea (máximo 5)") if mode == "Comparar canales" else st.text_input("Tema" if mode == "Videos por tema" else "Nombre, @handle, URL o ID")
if st.button("Investigar", type="primary", disabled=not (key and query.strip())):
    st.session_state.pop("rows", None)
    api = YouTube(key)
    try:
        with st.spinner("Consultando YouTube..."):
            if mode == "Comparar canales":
                rows = []
                for ref in query.splitlines()[:5]:
                    if ref.strip():
                        rows.extend(api.channels(ref)[:1])
                rows = list({r["id"]: r for r in rows}.values())
            elif mode == "Buscar canales":
                rows = api.channels(query)
            elif mode == "Videos de un canal":
                rows = api.uploads(query)
            else:
                rows = api.search(query)
            st.session_state.rows = rows
            st.session_state.result_mode = mode
    except RuntimeError as exc:
        st.error(str(exc))
    finally:
        st.session_state.units = st.session_state.get("units", 0) + api.units
quota.metric("Unidades estimadas en esta sesión", st.session_state.get("units", 0))
rows = st.session_state.get("rows", [])
if rows and st.session_state.get("result_mode") == mode:
    if "suscriptores" in rows[0]:
        for row in rows[:5]:
            with st.container(border=True):
                image, info = st.columns([1, 5])
                if row["imagen"]:
                    image.image(row["imagen"], width=90)
                info.subheader(row["canal"])
                info.caption(row["id"])
                info.write(row["descripcion"][:500])
                info.link_button("Abrir canal", row["url"])
                cols = st.columns(3)
                for col, label, field in zip(cols, ["Suscriptores", "Videos", "Vistas totales"], ["suscriptores", "videos", "vistas"]):
                    col.metric(label, row[field] if row[field] is not None else "N/D")
        if len(rows) > 1:
            st.bar_chart(__import__("pandas").DataFrame(rows), x="canal", y="vistas")
    else:
        cols = st.columns(3)
        cols[0].metric("Videos encontrados", len(rows))
        cols[1].metric("Vistas de la muestra", sum(r["vistas"] or 0 for r in rows))
        cols[2].metric("Mayor vistas/día", max((r["vistas_dia"] or 0 for r in rows), default=0))
        st.bar_chart(__import__("pandas").DataFrame(rows[:10]), x="titulo", y="vistas_dia")
        st.caption("Outlier: vistas/día respecto a la mediana de la muestra; no es volumen de búsqueda.")
    st.dataframe(rows, use_container_width=True)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows({k: "'" + v if isinstance(v, str) and v.startswith(("=", "+", "-", "@", "\t", "\r")) else v for k, v in row.items()} for row in rows)
    st.download_button("Exportar CSV", buffer.getvalue(), "videoscope.csv", "text/csv")
elif "rows" in st.session_state and st.session_state.get("result_mode") == mode:
    st.info("No se encontraron resultados.")
st.sidebar.caption("Consumo estimado, no saldo oficial de Google.")
