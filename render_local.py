"""Render local de VideoScope a 24 fps. Requiere FFmpeg, pip install playwright
y python -m playwright install chromium. Uso desde la raíz del repositorio:
python render_local.py proyecto.json salida.mp4
También admite el ZIP V8. Para el HTML autónomo usa --html VideoScope-Estudio.html.
"""
import argparse
import base64
import os
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('project', type=Path)
parser.add_argument('out', type=Path)
parser.add_argument('--html', type=Path, default=Path(__file__).parent/'docs/estudio.html')
parser.add_argument('--frames', type=int, help='Limitar la prueba a N cuadros')
args = parser.parse_args()
if args.out.exists() or args.out.suffix.lower() != '.mp4':
    parser.error('Elige un MP4 nuevo')
with sync_playwright() as pw, tempfile.TemporaryDirectory() as temp:
    browser = pw.chromium.launch(executable_path=os.getenv('VS_BROWSER'),
                                 args=['--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.route('http**/*', lambda r: r.abort())
    page.goto(args.html.resolve().as_uri())
    def ready():
        for _ in range(1800):
            if not page.evaluate('mode'):
                return
            page.wait_for_timeout(100)
        raise TimeoutError('El montaje tardó más de tres minutos')
    ready()
    page.evaluate('shots=[]')
    page.set_input_files('#project', args.project.resolve())
    ready()
    if not page.evaluate('shots.length && !!drawGL'):
        raise ValueError(page.evaluate("$('status').textContent")+' · Comprueba WebGL2.')
    count = round(page.evaluate('length()') * 24)
    if args.frames:
        count = min(count, args.frames)
    if count < 1:
        parser.error('Duración inválida')
    # Concatenar PCM por plano para evitar límites de entradas de FFmpeg.
    pcm = Path(temp)/'audio.raw'
    with pcm.open('wb') as audio:
        for i in range(page.evaluate('shots.length')):
            data, offset, begin, end = page.evaluate(
                'i=>[shots[i].voice,shots[i].offset,start(i),start(i+1)]', i)
            size = (round(end*48000)-round(begin*48000))*2
            raw = bytes(round(offset*48000)*2)
            if data:
                raw += subprocess.run(['ffmpeg','-v','error','-i','pipe:0','-vn',
                    '-ac','1','-ar','48000','-f','s16le','pipe:1'],
                    input=base64.b64decode(data.split(',')[1]),
                    stdout=subprocess.PIPE, check=True).stdout
            audio.write(raw[:size].ljust(size,b'\0'))
            if end*24 >= count:
                break
    cmd = ['ffmpeg','-v','error','-n','-f','image2pipe','-framerate','24',
           '-vcodec','mjpeg','-i','pipe:0','-f','s16le','-ar','48000','-ac','1',
           '-i',str(pcm),'-t',str(count/24),'-c:v','libx264','-pix_fmt','yuv420p',
           '-crf','17','-c:a','aac','-movflags','+faststart',str(args.out)]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        for frame in range(count):
            jpeg = page.evaluate("""async t=>{
                const i=locate(t),s=shots[i],local=t-start(i);
                if(s.m.video){
                    const v=s.m.el;
                    const seek=waitFile(v,'seeked');
                    v.currentTime=Math.min(local,v.duration-.001);
                    await seek;
                }
                draw(s,local);
                return screenCanvas.toDataURL('image/jpeg',.95).split(',')[1]
            }""",frame/24)
            encoder.stdin.write(base64.b64decode(jpeg))
            if frame%120 == 0:
                print(frame, '/', count, flush=True)
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError('Falló la codificación')
