# Research and references

Holmes, Holters and van Walstijn compare fitted germanium transistor models and apply them to effect circuits. The DERangeMaster GP equations and their nominal profile data retain that provenance, including the separate later thesis profiles. [DAFx-17 proceedings and paper](https://www.dafx.de/paper-archive/details/WArE-_jX9kqCS3vD56Vyxg) · [Profile provenance and extraction tables](TRANSISTOR_PROFILES.md)

The thermal voltage tracks the ratio of imposed junction temperature to the published reference. The 0.66 eV default is motivated by germanium's room-temperature band gap. Its use as an activation energy for each fitted current is an engineering hypothesis. The repo records the independent Ise and Isc laws and a separate beta exponent. [Germanium band structure](https://www.ioffe.ru/SVA/NSM/Semicond/Ge/bandstr.html) · [Model derivation and limits](M101_THERMAL_PARAMETER_MODEL.md)

ngspice documents its own device temperature conventions. The behavioral fixtures calculate this project's thermal transform in SPICE and let ngspice independently solve the topology. The built-in PNP model serves as a separate comparison in the DC study. [ngspice temperature analysis](https://nmg.gitlab.io/ngspice-manual/introduction/analysisatdifferenttemperatures.html) · [Independent validation](M101_SPICE_VALIDATION.md)

Selected thermal mechanisms were tested in isolation under imposed electrical conditions. The component bench solves open emitter and open base, and the circuit compares fixed R2 with physical rebias. Listening preference requires audition. [Leakage characterization](M101_LEAKAGE_CHARACTERIZATION.md) · [Listening guide](M101_LISTENING_GUIDE.md)
