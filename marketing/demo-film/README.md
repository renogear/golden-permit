# Demo film: "Redline to Gold" (45.5 s, 1920x1080, 30 fps)

A HyperFrames project. Narration: Kokoro `am_michael` (local, free), one file per line in `script.json`,
laid on the film clock in `starts.json`. No music.

Rebuild:
1. Serve the app's `dist/` on :8771, then `python3 capture.py` (films the real app with CDP screencast at 2x)
   and `python3 build_clips.py` (frames -> `assets/footage/*.mp4` + event timings).
2. `npx hyperframes tts "<line>" -v am_michael -o assets/vo/lNN.wav` for each line; mix with the starts.
3. Render the plan: `pdftoppm -r 288 -png -singlefile public/samples/synthetic-test-plan.pdf assets/img/plan`.
4. `npx hyperframes check`, then `npx hyperframes render -q delivery`.

Large media (footage, voice, fonts, images) are not committed.
