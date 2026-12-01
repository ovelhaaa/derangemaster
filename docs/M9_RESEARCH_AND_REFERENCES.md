# M9 research and provenance

Reviewed the existing RESEARCH_SYNTHESIS, CIRCUIT_DERIVATION, M81 state/implementation reports and current source. Holmes/HHW17 remains the transistor authority. Pickup references supplement the linear source network; they do not authorize modifying GP parameters.

| Reference | Evidence and category | Conditions | Limitations / use here |
|---|---|---|---|
| [Giampiccolo, Bernardini, Sarti 2023](https://re.public.polimi.it/handle/11311/1236166) | Published nonlinear direct/inverse circuit modeling and WDF virtualization | Assumed vertical string excitation; validation with pickup output | Repository abstract consulted; its complete algorithm is not reproduced. Does not establish arbitrary DI inversion. |
| [Novak et al., Applied Sciences 2017](https://doi.org/10.3390/app7010050) | Published low-frequency nonlinear identification | Controlled excitation and synchronized swept sine | Electromechanical nonlinearities exceed the present linear electrical equivalent. No commercial RLC values imported. |
| [Novak et al., DAFx 2016](https://dafx.de/paper-archive/details/nYGG-scGJyirQMKzKj-obw) | Published Hammerstein identification | Controlled experimental setup | Archive abstract consulted. Not a source of universal coil parameters. |
| [Macalister 2023](https://macalisterelectronics.com/guitar-pickup-equivalent-circuits.html) | Measured impedance, estimated equivalent-circuit fit | Analog Discovery; one guitar and a measured 3 m cable (380 pF) | Fit: Rp 8.68 kohm, Lp 2.24 H, pickup/wiring Cp 233 pF after cable subtraction, fitted volume 291 kohm. Single specimen; estimates, not a transferable commercial specification. |
| [University of Illinois Physics 406](https://courses.physics.illinois.edu/phys406/sp2017/406emi_guitar_pickup_results.html) | Published complex impedance measurement methodology and specimen data | Nominal 1 V generator, 5 Hz–20.005 kHz; 1.5 Mohm injection resistor; lock-in quadrature acquisition | Measurement loading and specimen conditions matter. No numerical commercial profile imported without fitting its full dataset. |
| User-suggested five generic profiles | Hypothetical engineering exploration | Lumped, linear, frequency-independent R/L/C | All values retain hypothetical status; no claim of measured brand accuracy. |
| 250/500 kohm pots, 47/22 nF tone | Conventional configuration examples from task; exploratory assumptions | Modern wiring, logarithmic volume mapping | Not universal rules or measurements. Components editable independently. |

No new pickup measurements were performed. Published measurements, fitted estimates and hypothetical catalog values are distinct. Additional eddy-current losses, hysteresis, magnetic nonlinearity and string dynamics are excluded until supported and independently qualified.
