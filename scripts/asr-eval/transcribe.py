#!/usr/bin/env python3
"""
Transcribe con Whisper, EN LOCAL (sin nube), los audios del estudio de voz (docs/ESTUDIO_VOZ.md).

  pip install faster-whisper
  python3 scripts/asr-eval/transcribe.py <carpeta> [--modelo small|medium|large-v3] [--con-vad]

Espera <carpeta>/audio/NN.<m4a|wav|mp3|ogg|flac>, donde NN es el id de la frase en frases.csv (01 a 40).
Escribe <carpeta>/transcripciones-whisper-<modelo>.csv (id,texto). No guarda ni copia el audio.

Por omisión NO usa el detector de voz (VAD), para que las pausas largas de una persona mayor no corten la frase;
--con-vad lo activa, para comparar.
"""
import argparse
import csv
import pathlib
import sys

EXT = {".m4a", ".wav", ".mp3", ".ogg", ".flac", ".aac", ".webm"}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("carpeta")
    ap.add_argument("--modelo", default="small")
    ap.add_argument("--con-vad", action="store_true")
    a = ap.parse_args()

    carpeta = pathlib.Path(a.carpeta)
    audios = sorted(p for p in (carpeta / "audio").glob("*") if p.suffix.lower() in EXT)
    if not audios:
        print(f"No hay audios en {carpeta / 'audio'}", file=sys.stderr)
        return 1
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print("Falta: pip install faster-whisper", file=sys.stderr)
        return 1

    modelo = WhisperModel(a.modelo, device="cpu", compute_type="int8")
    salida = carpeta / f"transcripciones-whisper-{a.modelo}{'-vad' if a.con_vad else ''}.csv"
    with open(salida, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "texto"])
        for p in audios:
            segmentos, _ = modelo.transcribe(str(p), language="es", vad_filter=a.con_vad, beam_size=5)
            texto = " ".join(s.text.strip() for s in segmentos).strip()
            w.writerow([p.stem, texto])
            print(f"{p.stem}: {texto}")
    print(f"Escrito: {salida}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
