# Germanium Junction Dynamics

Open Research and start Audio Engine. In Listening Session choose Germanium Junction Dynamics. The overview provides six candidates and the A–G sub-sessions preserve matching circuit conditions for each comparison. Use the same repeated input and monitor for both slots. Compare Raw Level first, then RMS Match. Use Blind Test before selecting a preference. The logging form accepts ties, No perceptible difference, ratings and free notes, and can export the session as JSON.

The local Chromium pack includes six candidates, the common synthetic DI and 24 WAVs (Direct and Balanced minimum-phase, each Raw Level and RMS Match). All processed files use the same WASM and latency alignment. The common raw playback scale is 0.25. Each RMS file uses its own post-monitor scale to match the J0 raw RMS for that monitor. The manifest lists the per-file original/processed RMS, gain, SHA-256, settings, solver diagnostics and WASM hash. The depletion curves use the named zero-bias hypothesis. [Download the listening pack](../artifacts/m102/listening-pack.zip) · [Manifest](../artifacts/m102/listening-manifest.json)

Run Chromium with `M102_RENDER_PACK=1 npm run test:browser -- --project=chromium -g 'm102 listening'` after building/syncing WASM. Outputs land in `build/m102-listening/`. Musical approval requires listener feedback.
