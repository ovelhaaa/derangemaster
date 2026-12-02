# Dynamic Controls & Transition Quality

The M9.1 branch has a session with that name. Public Pages remains merged M9 until this branch is merged and deployed. Start audio, select Research, expand Dynamic Integration Lab, and apply the desired policy. Confirmation comes from processed-block telemetry. Policy is global/session-only, not encoded in A/B slot presets. Use the original policy as reference and hold stimulus, input voltage, monitoring/cabinet and output gain fixed.

1. Character: sustain a note; compare 47/68/220/470 ohm edits with slew off/on and original/BE. Include silence and small edits. Record clicks and zipper noise separately from a legitimate attack/bias transient.
2. Guitar Volume: at a passive pickup, test 100->60, 80->20 and 100->0->100. Listen for saturation cleanup, endpoint replay delay, attacks and responsiveness.
3. Tone: sweep 100->0->100 on chords; repeat while moving Volume and Character. Exact zero remains structural.
4. Structural: switch Range 4.7/22 nF, pickup and transistor. Note application latency separately from crossfade continuity.
5. Integration: repeat the same gesture with original, localized BE, theta .55, slew alone and combined. A tie/no audible difference is a valid outcome. Research duration changes internal sample count with sample rate/oversampling.

For offline comparison run `python tools/analysis/m91_present.py --audio`. Policy 0=original, 1=localized BE, 2=slew, 3=combined. Files cover slow/fast/abrupt/periodic changes, silence, sustained note, chords and synthetic DI. All normal files use production 8x decimation, Direct monitoring, 1 V/FS and 9 V output reference, no peak normalization. No reconstructed or measured guitar provenance is implied by synthetic DI.

`audio-manifest.json` lists hashes, scaling and stimulus. WAVs are reproducible local artifacts and are included in artifacts/m91/dynamic-controls-listening.zip. Audition these finished outputs in an external player or DAW at fixed gain; loading them as pedal input would process them again. Short RESIDUAL-not-pedal files are diagnostic subtraction, never an alternative normal pedal tone. No participant listening approval or universal absence of audible artifacts has been asserted. Save ratings/notes/preference in the app and export the session JSON, including confirmed research policy.
