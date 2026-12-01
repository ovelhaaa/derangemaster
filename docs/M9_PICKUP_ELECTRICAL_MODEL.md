# Electrical source model

Induced ideal source -> series Rp + Lp -> pickup hot. Cp connects hot to ground, across the external pickup terminals. Tone is modern wiring: hot -> variable tone resistance -> tone capacitor -> ground. Volume upper segment connects hot to wiper; lower segment connects wiper to ground. Cable capacitance connects wiper to ground. The existing C1 connects that same wiper to the pedal base network. There is no fixed substitute for the pedal input impedance.

Volume alpha is the existing taper function. Upper R=(1-alpha)Rv; lower R=alpha Rv. Linear and normalized logarithmic tapers are supported; alpha reaches exactly zero/one. Tone resistance is tone-position times total resistance; no other wiring or treble bleed is included. Ideal endpoints use MNA zero-volt constraints, with no artificial leakage resistance.

Cable is a lumped capacitor, zero through 2000 pF. Zero omits its branch/state. UI edits pF directly; length times capacitance/metre gives the same total (e.g. 3 m × 100 pF/m = 300 pF; engineering example). Series cable resistance is omitted, not invented. This is not a distributed transmission line.

For L: r=2 L fs, vL[n]=r iL[n]+hIn[n], hOut[n]=-r iL[n]-vL[n]. The MNA branch equation is Vs-Vhot-(Rp+r)iL=hIn. At DC r=0, leaving Rp; DC current initializes h=-r iDC. C uses g=2 C fs, iC=g vC-hIn, hOut=g vC+iC. Energies are L i²/2 and C v²/2. The inductor is part of the eliminated linear system, not an external digital filter.

Qualification bounds: Rp 100–50000 ohm; L 0.1–15 H; Cp 10–2000 pF; pots 10–2000 kohm; tone C 1–100 nF; cable 0–2000 pF. Finite bounds do not certify every Cartesian combination as musically useful. Matrix/solver rejection remains transactional.
