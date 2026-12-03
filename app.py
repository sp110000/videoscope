import csv
import io
import streamlit as st
from videoscope import YouTube

st.set_page_config(page_title="VideoScope", layout="wide")
st.title("VideoScope")
st.caption("Inteligencia audiovisual | YouTube Data API v3")
key = st.sidebar.text_input("Clave API de YouTube", type="password")
mode = st.radio("Modo", ["Videos por tema", "Buscar canales", "Videos de un canal"])
query = st.text_input("ID del canal" if mode == "Videos de un canal" else "Consulta")
if st.button("Investigar", disabled=not (key and query.strip())):
    st.session_state.pop("rows", None)
    try:
        api = YouTube(key)
        st.session_state.rows = (api.search(query) if mode == "Videos por tema"
                                 else api.channels(query) if mode == "Buscar canales"
                                 else api.uploads(query.strip()))
    except RuntimeError as exc:
        st.error(str(exc))
rows = st.session_state.get("rows", [])
if rows:
    st.dataframe(rows, use_container_width=True)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    st.download_button("Exportar CSV", buffer.getvalue(), "videoscope.csv", "text/csv")
    st.caption("Outlier: vistas/día divididas por la mediana de la muestra. No equivale a volumen de búsqueda.")
elif "rows" in st.session_state:
    st.info("No se encontraron resultados.")
