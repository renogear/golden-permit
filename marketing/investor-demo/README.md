# Investor demo (about 75 s)

The real product on a real plan: San Diego County's standard Plan F (a public, county-published
ADU plan set, 14 sheets). Narration is Archie (ElevenLabs via Higgsfield text2speech_v2,
voice id bd072316-f77c-588b-b6e5-e46b9b03d008), one file per line: assets/archie/aNN.wav.

`build.py` times every scene to the words of the narration. To swap or add a line:
put aNN.wav in the archie folder, transcribe it (`npx hyperframes transcribe aNN.wav`,
saved as tr_aNN.json), run `python3 build.py`, then `npx hyperframes render -q delivery`.

Footage: `capture_real.py` films the app with CDP screencast at 2x; `build_real.py` assembles clips.
