# Experimental offline DI load reconstruction

Three signal domains are explicit: Legacy/Buffered (default, old source), Virtual Passive Pickup (digital excitation approximates induced volts), and experimental offline reconstruction. Common DI already includes pickup/pots/cable/interface response; using it as induced voltage can color it twice. The UI states this and keeps realtime reconstruction disabled.

`tools/analysis/m9_di_reconstruct.py` is a mono offline CLI using a separate capture JSON, not target-guitar controls. Capture fields include R/L/C, pots/positions/taper, tone/cable, interface R/C, acquisition gain, V/FS and provenance. `artifacts/m9/reference-capture.json` is an explicitly estimated example. Output float WAV values represent volts of equivalent excitation; use target Input Calibration=1 V/FS when deliberately loading that file.

The implementation uses conjugate H/(|H|²+lambda(f)), lambda=lambda0(1+(f/12000)^8), and an explicit magnitude cap. Default lambda0=.01, maximum gain 18 dB; accepted cap never exceeds 30 dB. Zero-padding to at least twice record length reduces circular wrap, but edges remain uncertain. This spectral estimate is noncausal, has whole-file latency/storage and is not a proven stable causal realtime inverse.

Rejects nonfinite/non-mono/short records, near-full-scale samples indicating possible clipping, unqualified sample rates, nearly closed volume, missing/unknown/invalid capture fields, and invalid regularization/gain bounds. Noise/clipping unknown below full scale and unknown EQ/compression cannot be reliably detected; those remain user acquisition prerequisites. Nothing recovers lost information, string motion, magnetic fields or another physical pickup's timbre.

Reproduce: `python tools/analysis/m9_di_validate.py`. Thirty-six synthetic cases cover sine, noise, multitone, impulse, decaying note/chord; zero/two noise levels; nominal/+20% L estimates. See di-validation.json for relative RMS errors, including weak broadband reconstruction. This does not qualify an original/reconstructed target-output equivalence or a real guitar DI. A full acquisition-editor and inverse-response UI remain outstanding.

CLI: `python tools/analysis/m9_di_reconstruct.py input.wav artifacts/m9/reference-capture.json estimated-volts.wav --regularization .01 --max-gain-db 18`. Read its sidecar before interpreting results.
