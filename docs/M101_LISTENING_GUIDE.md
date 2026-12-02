# Germanium Temperature & Bias listening guide

Start the web laboratory and choose **Research → Germanium Thermal Lab** to inspect or apply a temperature. Start with the input source **Test Signal** and a synthetic DI riff or sustained note. Open **Listening Session → Germanium Temperature & Bias**, select a candidate and load the pair. Switch with **Slot A / Slot B**. Try **Direct**, then the **Balanced** minimum-phase cabinet. Compare Raw Level first. Use the same excerpt to calibrate RMS Match, then enter the Blind Test. Save ties or no audible difference and free notes. Export listening results as JSON.

| Candidate | Listening contrast |
| --- | --- |
| OC44 #2 Reference | Shared 23.3 °C baseline |
| OC44 #2 10 °C | Cold shift with unchanged bias network |
| OC44 #2 40 °C Uncompensated | Warm shift with the same bias network |
| OC44 #2 40 °C Rebiased | Matched collector voltage with a different R2 |
| AC128 #1 35 °C, 220 Ω | Higher-bias-sensitivity family with AC degeneration |
| OC44 #2 40 °C, 22 nF Humbucker | Wider coupling cap and passive pickup in the same thermal model |

Exercises A–G cover the cold/reference/warm triplet, compensation, matched collector bias, temperature and Character, pickup interaction, the AC128 #1 regime, and model ablation. The PNP component and circuit curves are available in Research. Listen for pick attack and recoveries as well as harmonic texture. On AC128 sweeps above 40 °C compare level and dynamics against reference, since comparable perceived loudness should be assessed separately from gain loss.

The [listening pack](../artifacts/m101/listening-pack.zip) contains 24 48 kHz mono PCM WAVs plus the composite synthetic source. Each candidate has Direct and Balanced minimum-phase, both at fixed raw gain and RMS matched. Five common excerpts cycle through notes, soft and hard attacks, held chords and a riff. The common output scalar is 0.25 for audio-file headroom. RMS gains act after the monitor path and target the same path's OC44 reference. The manifest includes the source/IR hashes, each WAV hash, physical parameters, speaker filter, build hash and DC/solver results. [Manifest](../artifacts/m101/listening-manifest.json)

To regenerate the pack, build WASM, enter `web` and run `M101_RENDER_PACK=1 npx playwright test m101-listening-render.spec.ts --project chromium` (set the environment variable before the command in PowerShell). It writes the named WAVs and manifest to `build/m101-listening`. No real DI was supplied. Musical approval remains open.
