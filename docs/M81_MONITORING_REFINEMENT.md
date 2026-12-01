# Monitoring refinement



The 1,025-tap linear-phase synthetic reference is retained unchanged. Three explicitly synthetic candidates use the same windowed bandpass followed by real-cepstrum minimum-phase conversion (8× zero padding, log floor 1e−9, causal cepstral lifter, complex exponential/IFFT, truncate to 1,025 taps): Balanced 110–4200 Hz, Open 90–5200 Hz, Dark 130–3200 Hz. These are approximate finite minimum-phase candidates, not captured commercial cabinets. Resonance/room/stereo effects are not added.



Balanced differs from reference by at most 0.002751 dB over 200–3500 Hz in the fixture. Energy centroid changes from 512 to 39.42 samples and 50% energy from 512 to 29 samples (10.67 ms to 0.604 ms at 48 kHz). This is energy timing, **not measured end-to-end latency** or zero group delay. Frequency-dependent phase/group delay, impulse/ringing and energy are in `cabinets.json` and `monitoring-comparison.png`. Open/Dark intentionally alter magnitude. All retain 1,025 taps and the same browser convolution mechanism; no computational-cost reduction or hardware latency guarantee is asserted.



Live IR replacement uses a second convolver and 25 ms linear-amplitude crossfade. Overlapping requests coalesce to the latest validated IR, which starts only after the active fade finishes in audio time. At most two convolver paths contribute; suspension cannot cause timer-driven early cleanup. The old path remains connected through the short fade, then disconnects; it does not preserve an arbitrarily long full old tail. Initial/offline installation is immediate. Correlated equal signals maintain unity through the linear fade; opposite-phase IRs can cancel. IR normalization stays off; explicit compensation/headroom controls remain visible. Cabinet switching never calls the transistor engine. Rapid IR replacement queues the latest buffer instead of allocating additional concurrent convolution paths; no hard RT allocation guarantee is asserted on the main thread.



Stage meters add peak hold, latched overload and a manual reset. Counts are sampled over-FS windows, not distinct physical clipping events; windows can overlap and brief peaks can escape. Above 1 FS in float is destination risk, while WaveShaper input outside ±1 is its actual overload domain. Circuit saturation remains a separate junction-state observation. No hidden limiter or automatic program normalization is introduced. Musical and perceived-latency approval require listening.



FFT length is the next power of two at or above 8 × input.length: 1,025 taps use 16,384 FFT samples.


Cabinet report regeneration is explicit: `npm run generate:cabinets` from web. Tests compute/assert responses without writing qualification artifacts.
