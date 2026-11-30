# M8 — Listening guide

Start the rebuilt local lab with `npm --prefix web run dev`. Start Audio Engine, open Listening Session and select **Distortion Character**. Candidate A restores the specified nominal GP-AC / OC44 #2 / 8× reference; the older application's startup preset remains 4×.

1. Select one DI, the built-in synthetic riff, or live input. Keep Input Calibration and the physical excitation identical while comparing candidates. Test soft notes, hard attacks, sustain, chords and riffs. Do not infer a pickup model from V/FS.
2. Load baseline A / a candidate B. Wait for structural transition to finish. Capture a reference or choose the explicit synthetic reference, then use Match RMS A/B. Recalibrate after changing circuits/source/excerpt. Alternate Raw Level and RMS Match.
3. Choose a single monitoring context for each comparison: Direct, Cabinet IR, or Aux Amp + IR. For Cabinet, press Synthetic reference cabinet and select Cabinet IR in Monitoring Chain. Check that the audit panel says Convolution ON, rather than bypassed. The neutral diagnostic is not a speaker simulation.
4. Run Convolution self-test while audio is running. Check Input, Circuit Output, Pre-Amp, Post-Amp, Post-Cabinet and Final Output. If Pre-Amp exceeds ±1, reduce Amp Drive; Aux Amp otherwise adds endpoint clipping. Use Amp Output/Cabinet Level/Monitor Volume independently. Output Trim changes post-circuit level, not transistor drive.
5. Keep the same monitoring settings for A and B. Shared cabinet/amp latency cancels within the pair; do not change contexts halfway through a blind trial. The laboratory aligns core paths to 73 samples. Cabinet On/Off changes the context and may change its delay.
6. Use Blind Test for concealed circuit identities. Record preference/tie/undecided and comments there; the identity-bearing character form is hidden while blind mode is locked. After reveal, record character ratings or “No audible difference”. The form supports harshness, metallic character, saturation naturalness, body, clarity, articulation, compression, pick response, chords and fatigue.
7. Export session JSON. It includes candidate configurations, actual confirmed slot configurations, source/excerpt, matching gains, monitor settings, IR identity/metadata and comments/ratings. Uploaded IR SHA-256 identifies its content. User files and live audio remain local.

Do not choose a winner solely from THD or the preset names. Candidate E is wider and more strongly excited, not promised to be smoother. The cause of the original reported metallic sound remains unproven until the user repeats listening with the qualified chain.

Generated listening files are under `artifacts/m8/`:

- `A-0.35-raw-direct.wav` / `C-0.35-rms-direct.wav`, and corresponding Cabinet files.
- Aux Amp + Cabinet files use `-amp-cabinet.wav` and have their own manifest.
- Five candidates × three physical input levels × three contexts × raw/RMS = 90 comparison WAVs, plus the original synthetic DI. They are derived artifacts excluded from Git.

The DI is an original deterministic additive pluck/chord/riff stimulus, not a recording of a real guitar or a commercial pickup. Direct/Cabinet RMS matching uses the direct output RMS; the same static gain is carried through the linear cabinet. Aux Amp pack matching is applied after the complete nonlinear monitoring chain to candidate A within each input level. The realtime lab's Level Match precedes monitoring; these two level-matching conventions are identified separately.

Regenerate native files with `python tools/analysis/m8_physical.py`. For the exact browser Aux Amp renders in PowerShell:

```powershell
$env:M8_RENDER_PACK='1'
npm --prefix web run test:browser -- m8-render --project chromium
Remove-Item Env:M8_RENDER_PACK
```

The currently hosted GitHub Pages lab passed its existing smoke test in Chromium/Firefox. The M8 work in this workspace has not been published to that site.
