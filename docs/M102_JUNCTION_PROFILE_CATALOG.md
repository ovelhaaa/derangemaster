# Junction profile catalog

The nominal DC fit reference is 296.45 K (23.3 °C). Holmes used pulsed Keithley 2602B I–V and distinct fitted GP conduction/resistance parameters. The capacitances in Table 4.3 are fixed small-signal datasheet values at known bias, common to each family in the model. There is no specimen-specific C–V table in these sources. OC44's published point is (V_{EC}=6) V, (I_C=1) mA. AC128's collector reading is at (V_{CB}=-5) V, (I_E=0). AC128 EB remains absent. DAFx-17's collector constant is 10 pF. A forward-biased small-signal EB datum can include storage contributions and supplies no estimate of diffusion charge in isolation. [Holmes Table 4.3 and extraction](https://pureadmin.qub.ac.uk/ws/portalfiles/portal/169350312/main.pdf#page=95)

| Profile | Ceb pF | Ccb pF | Rb Ω | Re mΩ | Rc µΩ |
| --- | ---: | ---: | ---: | ---: | ---: |
| OC44 #1 | 410 | 10.5 | 32.83 | 968.7 | 989.9 |
| OC44 #2 | 410 | 10.5 | 23.60 | 604.9 | 22.63 |
| OC44 #3 | 410 | 10.5 | 15.03 | 606.2 | 1032 |
| OC44 DAFx-17 | 410 | 10 | 32.83 | 968.7 | 989.9 |
| AC128 #1 | absent | 100 | 2.234 | 215.3 | 36.15 |
| AC128 #2 | absent | 100 | 2.403 | 183.1 | 11.82 |
| AC128 #3 | absent | 100 | 3.477 | 290.2 | 7.453 |
| AC128 #4 | absent | 100 | 1.885 | 306.4 | 17.27 |

The zero-bias hypothesis uses the published constant numerically as Cj0. The operating-point hypothesis divides that constant by the ratio C(Vref)/C(0), using Legacy GP-AC, nominal R2 68 kΩ, 9 V, zero Character and the selected transistor at T0. The exported configuration stores the resulting Cj0 values. In OC44 #2, EB is about +0.111 V and CB −5.562 V at this anchor. With Vj=0.25 V, m=1/3 and FC=0.5 this gives about 337 pF EB and 30.0 pF CB. Both curves remain model hypotheses. An explicit choice is available for external data. For AC128, the editor and core reject substituting an invented nonzero EB curve. [Anchor values for all profiles](../artifacts/m102/anchors.json) · [Computed C–V and Q–V data](../artifacts/m102/curves.csv)

J0 selects the original constant matrix stamps. J1 replaces EB, J2 replaces CB and J3 selects both. J0 and the published constants also remain available through existing configurations. [Full source profile catalog](TRANSISTOR_PROFILES.md)
