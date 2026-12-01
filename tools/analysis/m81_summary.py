"""Build reviewable M8.1 reports from committed measurements (no fabricated results)."""
import json
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'artifacts/m81';DOC=ROOT/'docs'
def read(n):return json.loads((OUT/n).read_text())
def write(n,s):(DOC/n).write_text(s.strip()+'\n',encoding='utf-8')
def main():
 bench=[]
 for browser in ['chromium','firefox']:
  for row in read(f'performance-{browser}.json')['rows']:
   t=row['telemetry'][-1] if row['telemetry'] else {}
   bench.append(dict(browser=browser,kind=row['kind'],applications=len(row['applied']),control_p50_ms=row['p50_ms'],control_p95_ms=row['p95_ms'],control_p99_ms=row['p99_ms'],control_p999_ms=row['p999_ms'],control_max_ms=row['max_ms'],callbacks=t.get('callbackCount'),callback_p50_us=t.get('wholeRunP50Us'),callback_p95_us=t.get('wholeRunP95Us'),callback_p99_us=t.get('wholeRunP99Us'),callback_p999_us=t.get('wholeRunP999Us'),callback_max_us=t.get('wholeRunMaxUs'),over_budget=t.get('deadlineOverruns'),clock_step_us=t.get('observedClockStepUs'),rebuilds=t.get('matrixRebuildCount'),coalesced=t.get('coalescedRequests'),structural=t.get('structuralTransitions'),diagnostics=t.get('diag')))
 policies=[]
 for browser in ['chromium','firefox']:
  for policy in ['m8','m81']:
   r=read(f'policy-{policy}-{browser}.json');ms=[x['ms'] for x in r['applied']];policies.append(dict(browser=browser,policy=policy,requests=len(r['requests']),applications=len(ms),median_ms=float(np.median(ms)),p95_ms=float(np.percentile(ms,95)),max_ms=max(ms),kinds=sorted(set(a['kind'] for a in r['applied']))))
 (OUT/'benchmark-summary.json').write_text(json.dumps(dict(phases=bench,policy_comparison=policies),indent=2))
 def fmt(x):return '—' if x is None else f'{x:.1f}'
 table='\n'.join(f"| {r['browser']} | {r['kind']} | {r['applications']} | {fmt(r['control_p50_ms'])} | {fmt(r['control_p95_ms'])} | {r['callback_p99_us']} | {r['over_budget']} |" for r in bench)
 write('M81_PERFORMANCE_BENCHMARK.md',f'''# M8.1 performance measurements

Recorded on Windows, local Chromium/Firefox, 48 kHz and 8× reference quality. Browser versions are in each raw JSON. `web/browser/m81-performance.spec.ts` measures stable processing, Character, Drive, Bias, Range, A/B, transistor, IR and oversampling separately. Twelve parametric requests per phase are 100 ms apart; structural phases have two requests 2 s apart. IR selection has no DSP acknowledgement, so control latency is unavailable for that phase. This small run does not establish tail guarantees.

| Browser | Phase | Applied | Control P50 ms | Control P95 ms | Callback P99 µs | Over budget |
|---|---|---:|---:|---:|---:|---:|
{table}

Callback histogram resets before each phase in the final harness; 100 µs bins are upper-bound estimates. Check the raw file note to distinguish earlier cumulative runs. Clock quantization is measured and reported. No callback above budget is automatically classified as a physical dropout. Matrix/structural/coalesced counters are cumulative per instance; do not sum their snapshots. Rejections and non-finite/convergence diagnostics are available in raw telemetry. P99.9 from tiny request samples often equals maximum.

`m81-policy-comparison.spec.ts` compares the exact recorded M8 worklet source at `48cb4d4` with M8.1 scheduling on the **same M8.1 WASM core**. This isolates replay policy, not historical binary equivalence. The M8 request is structural (`transition-complete`); M8.1 applies positive resistance directly. See `benchmark-summary.json` for counts/latency. Catch-up depends on available input history: a young Chromium graph can coalesce much of a short burst before replay, unlike a full steady-history M8 soak. No favorable short-run result replaces the M8 60-second stress result or strict realtime qualification.

Reproduce: build/stamp WASM; `cd web && npm run build && npx playwright test m81-performance.spec.ts m81-policy-comparison.spec.ts`. Do not run competing browser suites during measurement. CI machines have different timing; experimental 50/100 ms targets are not product guarantees.
''')
 write('M81_CHARACTER_MAPPING.md','''# Character and physical resistance

`bypassOhms` remains the only serialized source of truth. Character is a UI transformation; it introduces no ABI or engine. Piecewise-linear interpolation uses (percent, Ω): (0,0), (15,47), (30,100), (50,220), (75,470), (100,1000). The inverse uses the same segments, is continuous and monotonic, and round trips physical values to floating-point tolerance. Zero is exactly zero and retains the nominal topology. The piecewise corners affect slope, not value continuity.

`m81_voicing.py` computes 405 steady-state rows: 15 resistances, three input amplitudes (10/350/750 mV), three frequencies (110/500/3500 Hz), OC44 #2/#1 and AC128 #2. At 500 Hz/350 mV OC44 #2, gain goes from 19.6706 to 14.1501 dB across the main range and to 10.8100 dB at 2.2 kΩ; THD changes from 29.5557% to 2.6248% and 0.9048%. H1-H30, high-order energy and spectral residual are retained. This supports a provisional 1 kΩ endpoint that still amplifies; it does not establish its musical desirability.

`m81_dynamic.py` compares linear, exponential (k=3), zero-admitting modified-log and piecewise maps using interpolated measured gain/THD. Those curve projections are explicitly interpolations, not fresh simulation or psychoacoustic distance. Piecewise puts 50% of travel in 0–220 Ω and preserves M8 anchors. It remains provisional: no numerical metric alone chooses the final musical scale. Raw/Classic/Balanced/Smooth labels are omitted pending listening to avoid implied sonic approval.

Legacy absent fields retain 47 µF / 0 Ω / connected defaults. Presets and JSON retain exact physical values. The Advanced number editor supports 0–1 MΩ, including 1.5/2.2 kΩ, plus a separate disconnect checkbox. Values above 1 kΩ display a clamped 100% projection **and their exact Ω with Advanced value**; they are not rewritten until an intentional main-knob edit. A disconnected or fixed calibrated branch does not expose an active Character knob. Bias is never changed by Character.
''')
 write('M81_DYNAMIC_STATE_TRANSFER.md','''# State-preserving resistance updates

For unchanged capacitances and capacitor identities, continuity requires vC+ = vC− and q+ = C vC−. Capacitor current generally jumps after a resistor change. The old trapezoidal companion current is therefore not copied for Rbypass updates.

At the switching instant, the existing candidate matrices satisfy vC = DC x + EC u + FC f(vn) and vn = DN x + EN u + FN f(vn). Solve the small DC constraint system for a = inv(DC)(vC−ECu), B = inv(DC)FC. Substitute x = a−Bf into the nonlinear ports: vn = (DNa+ENu) + (FN−DNB)f(vn). The existing bounded Newton solver solves this algebraic system; no time integration, matrix interpolation or arbitrary output mix is involved. The solved xConstraint = a−Bf is incoming history: iC+ = gC vC−xConstraint. Store outgoing history xNext = gC vC+iC+ for the next integration sample. The voltage-constraint test reconstructs incoming history from vC/iC and independently checks emitter-branch KCL. `lastInputVolts` stores the last successful internal-rate input so the solve uses the switching input. DC operating point metadata/anchor is recomputed separately.

The candidate is committed only after all matrix/DC/algebraic solves succeed; failure leaves parameters, capacitor histories, previous solver state and active output untouched. The next solve starts from the new consistent nonlinear ports; the old homotopy anchor is invalidated because its matrices changed. Oversampling filters and external latency rings are untouched. No extra integration sample is inserted. The C ABI v1/v2 layouts and last-completed-block measurement semantics are unchanged.

Native tests cover AC EM/GP with junction states, silence and strong drive, 15 positive resistance updates, invalid rejection and zero crossings. Worst capacitor constraint residual: 3.55271e−15 V, exact voltage/charge preservation in the tested updates. The large-step first-sample delta reached 4.48244 V; this is not a no-click certificate. Native/WASM automation compares 7,680 f64 samples and 20 updates with maximum difference 8.27533e−14 FS.

Scope: the fixed PublishedCalibratedOC44 branch skips resistance reanchoring; accepted supply/resistance edits do not change its effective netlist. Otherwise reanchoring is specifically invoked when resistance changes, topology is preserved and C1/C2/C3 are unchanged. Capacitance changes retain the structural browser replay/crossfade path: there is no silent choice between voltage and charge conservation. Other legacy physical updates retain their prior core policy; simultaneous changes outside these invariants require further qualification. Ill-conditioned/singular voltage-constraint solves reject transactionally. Nominal processing equations and transistor profiles are unchanged.
''')
 write('M81_CONTINUOUS_CONTROL_VALIDATION.md','''# Continuous-control qualification

Category A: Input Calibration/Drive (V/FS), Output Trim/Level, and monitoring gains; core input/output use their existing smoothers, live monitoring gains use a 10 ms time constant. Drive is solely input voltage scaling, not a hidden physical macro. Category B: positive Rbypass to positive Rbypass in the same connected topology, and existing Bias/Boost parameter paths; transactional application at a quantum boundary, coalesced latest valid request, maximum 20 Hz physical rebuild rate. Digital requests do not consume the physical throttle. Category C: engine/transistor/ablation/oversampling, C1/C2, connected/open and zero/positive transitions; candidate replay and 256-sample crossfade. Zero is never approximated by epsilon.

`automation.json` records 10/20/30/60 Hz reconstruction caps with sine, impulse, multitone, deterministic noise, decaying synthetic DI and silence, plus interleaved invalid requests and a final valid target. Positive changes trigger no replay; latest valid target is applied; convergence/non-finite counters remain zero in this fixture. Maximum adjacent sample delta and absolute peak are recorded, not equated with inaudibility. The 20 Hz production policy is retained conservatively: higher rates are explored but not established as superior for zipper noise/cost. No per-sample matrix rebuilding or matrix interpolation is added.

Existing structural/rollback/oversampling tests and M8 candidate topology tests remain. Character mapping tests cover 10,001 positions, exact anchors, inverse conversion and out-of-range projection. UI tests exercise keyboard movement/reset, mode invariance and exact advanced 2.2 kΩ. Browser pipeline covers convolution and monitoring state. Native CTest: 11 tests; WASM/UI math: 24 Vitest tests plus metadata test at this revision. Build/CI results must be checked on the actual published head.

Limit: broad finite/delta bounds are numerical checks, not click/zipper audibility thresholds. There is no blanket claim that rapid large jumps are artifact-free. Incremental physical smoothing and a perceptually calibrated residual threshold remain open; structural endpoints are intentionally slower. No real DI was supplied. Ten-minute device stress and actual audio-device dropout measurement remain opt-in.
''')
 write('M81_PHYSICAL_VOICING_MAP.md','''# Computed physical voicing grid

`voicing-map.json` contains 108 GP-AC/OC44 #2 grid rows: six resistance anchors × six input voltages, for nominal C1/bias, C1=22 nF, and bias multiplier 1.3276624083518982. Each row records H1-H30, THD, H10+ relative energy, positive/negative peak, RMS, and gain compression relative to the 50 mV row in the same physical configuration. Graphs show computed cells; no artistic interpolation is presented as simulation.

Two tones (700/900 Hz, equal input amplitudes) separately measure selected IM products at 200/500/1100/1600 Hz, with second harmonics at 1400/1800 Hz stored separately. IM amplitude is normalized to RSS of both output fundamentals; dBc = 20 log10(product RSS / fundamental RSS). Unit-RSS matched products are retained alongside absolute amplitudes. This separates level reduction from nonlinear-ratio change but is not exhaustive IM energy: unlisted products, spectral weighting and psychoacoustic loudness are not covered. The selected IM ratio excludes those second harmonics; neither subset is the exhaustive undesired spectrum.

`dynamic-interactions.json` adds six structured C1/Rbypass/bias combinations: burst recovery, collector excursion and junction-voltage-sign occupancy proxies. These are sparse dynamic measurements, not a full two-dimensional operational-region map. A 400 ms strong 110 Hz burst is followed by a weak 500 Hz sine; recovery is the first 20 ms window within max(0.001 FS, 1% reference peak) of the low-level render. A null means no recovery in the record. See raw thresholds and notes before interpreting time constants. Musical regions/preset names remain audition hypotheses.

Reproduce `python tools/analysis/m81_voicing.py`, then `python tools/analysis/m81_dynamic.py`, then `python tools/analysis/m81_summary.py`. Python needs numpy, scipy, soundfile and matplotlib; native renderer must be built. Files currently default to the local build/m8 renderer path. No additional transistor equations or nonlinear junction charge model is introduced.
''')
 maps=read('voicing-map.json')['rows'];fig,axes=plt.subplots(2,3,figsize=(12,7));nom=[r for r in maps if r['range_nf']==4.7 and r['bias_trim']==1]
 for ax,key in zip(axes.flat,['fundamental','thd','high_order_energy_ratio','im_dbc','compression_db','positive_peak']):
  z=np.array([[next(v[key] for v in nom if v['ohms']==r and v['input_v']==a) for r in [0,47,100,220,470,1000]] for a in [.05,.1,.2,.35,.5,.75]])
  im=ax.imshow(z,origin='lower',aspect='auto');ax.set(title=key,xlabel='Character anchors',ylabel='Drive V/FS');ax.set_xticks(range(6),['0','15','30','50','75','100']);ax.set_yticks(range(6),['.05','.1','.2','.35','.5','.75']);fig.colorbar(im,ax=ax)
 fig.tight_layout();fig.savefig(OUT/'voicing-map.png');plt.close(fig)
 cabinets=read('cabinets.json');fig,axes=plt.subplots(1,3,figsize=(13,4))
 for row in cabinets:
  h=np.array(row['impulse']);f=np.fft.rfftfreq(8192,1/48000);H=np.fft.rfft(h,8192);phase=np.unwrap(np.angle(H));gd=-np.gradient(phase,2*np.pi*f/48000)
  axes[0].semilogx(f[1:],20*np.log10(np.maximum(abs(H[1:]),1e-8)),label=row['kind']);axes[1].semilogx(f[1:],gd[1:]);axes[2].plot(np.arange(len(h))/48,np.cumsum(h*h)/sum(h*h))
 axes[0].set(xlim=(80,10000),ylim=(-60,3),title='Magnitude dB');axes[0].legend();axes[1].set(xlim=(100,5000),ylim=(-30,550),title='Group delay samples');axes[2].set(xlabel='ms',title='Cumulative energy');fig.tight_layout();fig.savefig(OUT/'monitoring-comparison.png');plt.close(fig)
 write('M81_MONITORING_REFINEMENT.md','''# Monitoring refinement

The 1,025-tap linear-phase synthetic reference is retained unchanged. Three explicitly synthetic candidates use the same windowed bandpass followed by real-cepstrum minimum-phase conversion (8× zero padding, log floor 1e−9, causal cepstral lifter, complex exponential/IFFT, truncate to 1,025 taps): Balanced 110–4200 Hz, Open 90–5200 Hz, Dark 130–3200 Hz. These are approximate finite minimum-phase candidates, not captured commercial cabinets. Resonance/room/stereo effects are not added.

Balanced differs from reference by at most 0.002751 dB over 200–3500 Hz in the fixture. Energy centroid changes from 512 to 39.42 samples and 50% energy from 512 to 29 samples (10.67 ms to 0.604 ms at 48 kHz). This is energy timing, **not measured end-to-end latency** or zero group delay. Frequency-dependent phase/group delay, impulse/ringing and energy are in `cabinets.json` and `monitoring-comparison.png`. Open/Dark intentionally alter magnitude. All retain 1,025 taps and the same browser convolution mechanism; no computational-cost reduction or hardware latency guarantee is asserted.

Live IR replacement uses a second convolver and 25 ms linear-amplitude crossfade. Overlapping requests coalesce to the latest validated IR, which starts only after the active fade finishes in audio time. At most two convolver paths contribute; suspension cannot cause timer-driven early cleanup. The old path remains connected through the short fade, then disconnects; it does not preserve an arbitrarily long full old tail. Initial/offline installation is immediate. Correlated equal signals maintain unity through the linear fade; opposite-phase IRs can cancel. IR normalization stays off; explicit compensation/headroom controls remain visible. Cabinet switching never calls the transistor engine. Rapid IR replacement queues the latest buffer instead of allocating additional concurrent convolution paths; no hard RT allocation guarantee is asserted on the main thread.

Stage meters add peak hold, latched overload and a manual reset. Counts are sampled over-FS windows, not distinct physical clipping events; windows can overlap and brief peaks can escape. Above 1 FS in float is destination risk, while WaveShaper input outside ±1 is its actual overload domain. Circuit saturation remains a separate junction-state observation. No hidden limiter or automatic program normalization is introduced. Musical and perceived-latency approval require listening.
''')
 write('M81_LISTENING_GUIDE.md','''# Continuous Character & Voicing

Start with nominal GP-AC / OC44 #2, 4.7 nF, 47 µF, connected 0 Ω, nominal 68 kΩ R2, 0.35 V/FS, Boost 100%, Level 0 dB. Choose 8× explicitly for listening; the original application startup remains unchanged at 4×. Use a comfortable monitor level and repeat the same captured or synthetic DI. No real DI was supplied for this qualification.

1. Character: audition 0, 47, 100, 220 and 470 Ω. First use Raw Level, then calibrate RMS Match for each A/B pair. Observe lower gain separately from changes in harmonics/articulation. Include 1 kΩ and Advanced 2.2 kΩ only after the primary contrasts.
2. Bias: compare nominal and Sweet Bias at unchanged Character. The R2 control exposes the actual resistance; no target-voltage search or automatic rebias is applied. Circuit Monitor reports calculated collector DC in Research.
3. Range/Wide Drive: compare 4.7/10/22 nF exact buttons at unchanged Drive, then Wide Germanium and Full Range Overdrive as explicit combinations. Continuous C1 commits on release and shows the structural-transition notice.
4. Monitoring: compare Direct, Synthetic reference cabinet, and Synthetic Balanced minimum-phase, then Open/Dark. Keep Aux Amp bypassed first; enable it deliberately afterward. Cabinet is selected separately and is not hidden inside a physical preset.
5. Use Blind Test, ties, no audible difference or undecided. Judge saturation naturalness/metallic character, body, pick sensitivity, cleanup, chords, sustain and amplifier interaction. Export notes and physical JSON. Do not select a new default yet.

The session offers six initial contrasts (nominal, 100 Ω, 220 Ω, bias, midrange and wide); the eight experimental presets fully specify engine/profile/C1/C2/Rbypass/bias/input/boost/output/oversampling. Names are hypotheses. Small-signal gain/spectra/THD and normalized products are in the sweep/grid; sparse burst/collector behavior is in dynamic-interactions. Original/100/220 Ω span distinct distortion/gain; bias isolates operating point; mid/wide explore spectral weighting. There is no claim of subjective superiority. M8 A–E remain available in Distortion Character.
''')
 write('M81_IMPLEMENTATION_REPORT.md','''# M8.1 implementation and delivery

Effective baseline: merged M8 `48cb4d4a562edd5674bd188812ddae7c45426bc0`, PR #2, on branch `codex/m81-continuous-character`. M8 PR head `d2bf4fd` passed Native/WASM. Merge Native passed and Pages deploy succeeded; a subsequent merge WASM smoke failed on Firefox session visibility. This branch waits for the first monitoring telemetry before that layout-sensitive click, asserts the toggle expansion, and updates the Research navigation fixture. No required checks were bypassed. Existing review fixes for cached IR analysis, monitoring remounts and coherent measurement snapshots are in the baseline. Untracked research PDFs/download scripts were not modified.

Delivered: physical Character mapping and exact Advanced editor; state-constrained resistance reanchoring; topology-aware worklet classification/coalescing/counters; Classic/Extended/Research presentation with explicit Restore Classic; distinct Drive/Range/Character/Boost/Bias/Level; release-committed logarithmic C1 with exact classic buttons; eight experimental presets and Continuous Character & Voicing session; cepstral cabinet candidates and live IR crossfade; persistent sampled meter holds; native/WASM/browser qualification and raw measurements/reproduction scripts.

Nominal Engine D hash is unchanged (`nominal-regression.json`, bitwise true); M8 candidates/import defaults and ABI v1/v2 remain. Transistor equations/profiles and oversampling filters are untouched. `d5c5a77` is incorporated by merge `29898b6`, not after it; both M8 baseline descriptions are corrected.

Quantitative evidence and limits are separated across the seven companion reports. **This is an experimental implementation, not unconditional satisfaction of every proposed acceptance criterion.** Perceptual no-click/zipper qualification, long-duration device realtime approval, a full operational-region grid, exhaustive matched IM products, target-voltage Bias UI and actual user musical approval remain open. Physical response targets are measured on short local runs, not guaranteed. Main-thread IR changes retain bounded short fades rather than an unlimited old tail. No new sonic default is chosen.

M8 hosted deployment was independently checked: HTTP 200 and deployed offline-worker metadata identifies commit `48cb4d4` and milestone M8. M8.1 is a separate PR delivery; it is not automatically integrated or deployed. CI/deployment status must always be tied to the final head, not inferred from old runs. See the PR for final Actions state.

Reproduce: native CMake build + CTest; build WASM with scripts/build-wasm.ps1; `node tools/analysis/m81_equivalence.mjs`; `cd web && npm run build && npm test && npx playwright test`; Python voicing/dynamic/summary scripts. The browser ten-minute soak and M8 60-second soak remain opt-in. Measurement JSON contains environment/clock notes; binary WAV audition renders are intentionally not committed. No musical approval is claimed.
''')
if __name__=='__main__':main()
