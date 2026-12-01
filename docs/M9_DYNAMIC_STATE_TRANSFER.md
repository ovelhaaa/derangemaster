# Dynamic state and transition qualification

C companion incoming history solves the current sample: i[n]=g v[n]-hIn. Processing then stores outgoing hOut=g v[n]+i[n] for the next sample. Reanchoring solves constrained physical voltage at the switching instant, yielding hIn; it must convert to hOut. Baseline 1ebc0be already corrected that distinction. This investigation did not assume another history-direction error.

L differs: i[n] is continuous at unchanged L; v[n]=r i[n]+hIn and hOut=-r i[n]-v[n]. Fixed-L resistance automation preserves current (and flux/energy at that L), recomputes instantaneous algebraic voltage, then stores the correct voltage history. It does not reuse capacitor charge logic. L/C/profile changes initialize a candidate; no conservation claim is made for instant component-value changes.

Interior volume/tone edits are transactional constrained updates. At fixed ideal endpoint topology, redundant parallel capacitor voltage rows are replaced with equal i/C constraints. A permanently grounded cable capacitor has v=i=0. Moving into/out of volume zero/one or tone zero is structural and uses candidate preparation/replay/crossfade. This avoids arbitrary leakage resistors, but may increase transition latency.

Independent ngspice test reveals short ringing after abrupt Character changes. Maximum adjacent native output steps (including signal slope): instantaneous 0.954425 V; 16 increments every 2 ms 0.102992 V; four coalesced increments every 5 ms 0.372229 V; resistance-limited 30 ohm/ms 0.172128 V. Different trajectories/durations/costs prevent treating this as a perceptual ranking. No matrices rebuild per sample; updates occur only at scheduled increments.

Small increments reduce this fixture's jump substantially but require up to 16 rebuilds versus one. Their 2 ms schedule is not adopted blindly into the 20 Hz qualified Worklet control policy. Existing responsive coalescence/replay remains default. Continuous musical click/zipper approval and a qualified bounded slew policy remain open.

Replay remains bounded to 1.25 quanta per callback. No rewrite of AudioWorklet or blanket removal of replay. The existing 16,384-sample warmup remains provisional for new high-Q networks; a comprehensive initial-state error sweep and replay cost reduction are still outstanding.
