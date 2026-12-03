#include "dsp/circuit/RangemasterCircuit.h"
#include "dsp/components/GummelPoon.h"
#include "dsp/core/RangemasterEngine.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <limits>
#include <numeric>
#include <numbers>
#include <string>
#include <string_view>

using namespace rangemaster;
namespace {
constexpr double pi = std::numbers::pi_v<double>;
constexpr std::array temperatures{283.15, 293.15, 296.45, 298.15, 303.15, 308.15, 313.15, 318.15, 323.15};

PassivePickup makePickup(int source, double volume) {
    PassivePickup p{};
    if (!source) return p;
    p.enabled = true;
    p.volume = volume;
    p.tone = .5;
    if (source == 2) {
        p.windingOhms = 8000; p.inductanceH = 4.5; p.parasiticF = 120e-12;
        p.volumeOhms = 500e3; p.toneOhms = 500e3; p.toneF = 22e-9;
    }
    return p;
}

void transistorBench() {
    std::cout << "profile,temperature_k,leakage_activation_ev,test,veb,vcb,vec,ib,ic,ie,If,Ir,Ibe,Ibc,Icc,nonideal_be,nonideal_bc,gbe,gbc,beta,valid\n";
    for (int id = 0; id < static_cast<int>(TransistorId::Count); ++id) {
        const auto& nominal = getTransistorProfile(static_cast<TransistorId>(id));
        for (const double temp : temperatures) for (const double activation : {.66, .33}) {
            ThermalCoefficients c{};
            c.emitterLeakageActivationEv = c.collectorLeakageActivationEv = activation;
            GummelPoonParams p{};
            if (!thermalGummelPoon(nominal, ThermalModel::TransportLeakage, temp, c, p)) continue;
            const auto emit = [&](const char* test, double veb, double vcb, bool valid = true) {
                const auto gp = evaluateGummelPoon(veb, vcb, p);
                std::cout << nominal.id << ',' << temp << ',' << activation << ',' << test << ',';
                if (!gp.valid || !valid) {
                    std::cout << ",,,,,,,,,,,,,,,,,0\n";
                    return;
                }
                double ef{}, er{}, df{}, dr{};
                expm1Safe(veb/(p.Nf*p.Vt), ef, df);
                expm1Safe(vcb/(p.Nr*p.Vt), er, dr);
                const auto be = evaluateGummelPoon(veb, 0, p);
                const auto bc = evaluateGummelPoon(0, vcb, p);
                const double ibe = be.ib, ibc = bc.ib;
                const double h = 1e-6;
                const auto ePlus = evaluateGummelPoon(veb+h, 0, p);
                const auto eMinus = evaluateGummelPoon(veb-h, 0, p);
                const auto cPlus = evaluateGummelPoon(0, vcb+h, p);
                const auto cMinus = evaluateGummelPoon(0, vcb-h, p);
                std::cout << veb << ',' << vcb << ',' << veb-vcb << ',' << gp.ib << ',' << gp.ic << ',' << gp.ie << ','
                          << p.Is*ef << ',' << p.Is*er << ',' << ibe << ',' << ibc << ',' << gp.ic+ibc << ','
                          << ibe-p.Is*ef/p.betaF << ',' << ibc-p.Is*er/p.betaR << ',';
                if (ePlus.valid && eMinus.valid) std::cout << (ePlus.ib-eMinus.ib)/(2*h);
                std::cout << ',';
                if (cPlus.valid && cMinus.valid) std::cout << (cPlus.ib-cMinus.ib)/(2*h);
                std::cout << ',';
                if (std::abs(gp.ib) > 1e-9) std::cout << gp.ic/gp.ib;
                std::cout << ",1\n";
            };
            if (activation == .66) {
                for (int step = 0; step <= 60; ++step) {
                    const double v = -.25+step*.01;
                    emit("BE", v, 0);
                    emit("BC", 0, v);
                    emit("transfer", v, v-5);
                }
                for (const double base : {-.1, .0, .08, .14, .20, .24})
                    for (int step = 0; step <= 62; ++step)
                        emit("output", base, base-(-.2+step*.1));
            }
            for (const double reverse : {.25, .5, 1., 2., 3., 5., 6.}) for (const bool ce : {false, true}) {
                // Hold Vcb for E open. Hold Vec for B open. The driven
                // terminal series resistances do not enter internal voltage.
                const auto current = [&](double v) {
                    const auto gp = evaluateGummelPoon(v, ce ? v-reverse : -reverse, p);
                    return gp.valid ? (ce ? gp.ib : gp.ie) : std::numeric_limits<double>::quiet_NaN();
                };
                double lo = -.3, hi = .4;
                bool valid = current(lo) < 0 && current(hi) > 0;
                for (int iteration = 0; valid && iteration < 64; ++iteration) {
                    const double mid = std::midpoint(lo, hi), f = current(mid);
                    if (!std::isfinite(f)) valid = false;
                    else if (f < 0) lo = mid;
                    else hi = mid;
                }
                const auto v = std::midpoint(lo, hi);
                emit(ce ? "ICEO" : "ICBO", v, ce ? v-reverse : -reverse,
                     valid && std::abs(current(v)) <= 1e-12);
            }
        }
    }
}

void rebiasSweep() {
    std::cout << "profile,temperature_k,source,character_ohm,condition,status,r2,vc,search_us,apply_us\n";
    for (const int id : {0, 1, 2, 4}) for (const double temp : temperatures)
        for (const int source : {0, 1, 2}) for (const double character : {0., 220.}) {
            CircuitParameters p{};
            p.transistor = static_cast<TransistorId>(id);
            p.engine = EngineType::GummelPoonAC;
            p.pickup = makePickup(source, .6);
            p.bypassOhms = character;
            RangemasterCircuit ref, warm;
            ThermalConfiguration thermal{ThermalModel::TransportLeakage, temp};
            if (!ref.prepare(384000, p) || !warm.prepare(384000, p, thermal)) continue;
            for (const bool d : {false, true}) {
                const auto idName = ref.transistorProfile().id;
                const auto& cfg = d ? ref.thermalConfiguration() : thermal;
                const double target = (d ? warm : ref).dcOperatingPoint().vc;
                auto circuit = ref;
                const auto start = std::chrono::steady_clock::now();
                const auto result = circuit.findThermalR2(cfg, target, 30000, 100000);
                const auto searched = std::chrono::steady_clock::now();
                auto candidate = p;
                candidate.R2 = result.effectiveR2;
                const bool applied = result.status == RebiasStatus::Success &&
                    circuit.updateParameters(candidate, cfg, &target);
                const auto finished = std::chrono::steady_clock::now();
                const auto status = result.status != RebiasStatus::Success || applied ?
                    result.status : RebiasStatus::CandidateFailed;
                std::cout << idName << ',' << temp << ',' << source << ',' << character << ',' << (d ? 'D' : 'C')
                          << ',' << static_cast<int>(status) << ',';
                if (applied) std::cout << result.effectiveR2 << ',' << circuit.dcOperatingPoint().vc;
                else std::cout << ',';
                std::cout << ',' << std::chrono::duration<double,std::micro>(searched-start).count()
                          << ',' << std::chrono::duration<double,std::micro>(finished-searched).count() << '\n';
            }
        }
}

void rebiasDomain() {
    std::cout << "profile,temperature_k,r2_ohm,vc,converged\n";
    for (const int id : {1, 4}) for (const double temp : temperatures) {
        CircuitParameters p{};
        p.transistor = static_cast<TransistorId>(id);
        p.engine = EngineType::GummelPoonAC;
        ThermalConfiguration thermal{ThermalModel::TransportLeakage, temp};
        for (int i = 0; i <= 64; ++i) {
            p.R2 = i == 0 ? 30000 : i == 64 ? 100000 :
                std::exp(std::log(30000.0) + i*(std::log(100000.0)-std::log(30000.0))/64);
            RangemasterCircuit circuit;
            const bool valid = circuit.prepare(192000, p, thermal);
            std::cout << getTransistorProfile(p.transistor).id << ',' << temp << ',' << p.R2 << ',';
            if (valid) std::cout << circuit.dcOperatingPoint().vc;
            std::cout << ',' << valid << '\n';
        }
    }
}

int impulse(char** arg) {
    const double temp = std::stod(arg[2]);
    CircuitParameters p{};
    p.engine = EngineType::GummelPoonAC;
    p.pickup = makePickup(std::stoi(arg[3]), std::stod(arg[4]));
    p.C1 = std::stod(arg[5])*1e-9;
    p.bypassOhms = std::stod(arg[6]);
    RangemasterCircuit plus, minus;
    const ThermalConfiguration config{ThermalModel::TransportLeakage, temp};
    if (!plus.prepare(192000, p, config) || !minus.prepare(192000, p, config)) return 2;
    constexpr double amplitude = .001;
    constexpr int count = 65536;
    std::cout << "out,input_v,input_a,converged\n";
    for (int i = 0; i < count; ++i) {
        NodeProbe a{}, b{};
        plus.processSampleWithProbe(i ? 0 : amplitude, a);
        minus.processSampleWithProbe(i ? 0 : -amplitude, b);
        std::cout << (a.vout-b.vout)/(2*amplitude) << ',' << (a.inputTerminalVolts-b.inputTerminalVolts)/(2*amplitude)
                  << ',' << (a.inputCurrentAmps-b.inputCurrentAmps)/(2*amplitude) << ','
                  << (a.converged && b.converged) << '\n';
    }
    return 0;
}
int trace(int argc, char** arg) {
    const auto fs = std::stod(arg[2]);
    const auto id = static_cast<TransistorId>(std::stoi(arg[3]));
    const auto model = static_cast<ThermalModel>(std::stoi(arg[4]));
    const auto temperature = std::stod(arg[5]);
    const auto source = std::stoi(arg[6]);
    const auto character = std::stod(arg[7]);
    const auto range = std::stod(arg[8]);
    const auto amplitude = std::stod(arg[9]);
    const auto frequency = std::stod(arg[10]);
    const std::string stimulus = arg[11];
    const double duration = std::stod(arg[12]);
    const double r2 = std::stod(arg[13]);
    const double volume = std::stod(arg[14]);
    const double beta = std::stod(arg[15]);
    CircuitParameters p{};
    p.transistor = id; p.engine = EngineType::GummelPoonAC;
    p.pickup = makePickup(source, volume); p.bypassOhms = character;
    p.C1 = range*1e-9;
    if (r2 > 0) p.R2 = r2;
    const bool custom = std::string_view(arg[1]) == "custom-storage-trace";
    const bool storageTrace = custom || std::string_view(arg[1]) == "storage-trace";
    if (custom) {
        const auto stock = p.nominalTransistor();
        p.customTransistor = CustomTransistorParameters{stock.referenceTempK, stock.ebersMoll, stock.gummelPoon, stock.capacitances};
        p.customTransistor->gp.betaF *= std::stod(arg[24]);
        p.customTransistor->capacitances = {std::stod(arg[25]), std::stod(arg[26]), true, true};
    }
    const bool junctionTrace = storageTrace || std::string_view(arg[1]) == "junction-trace";
    if (junctionTrace) {
        const auto caps = p.nominalTransistor().capacitances;
        const double m = argc > 17 ? std::stod(arg[17]) : 1./3;
        const double vj = argc > 18 ? std::stod(arg[18]) : .25;
        const double fc = argc > 19 ? std::stod(arg[19]) : .5;
        p.junctions = {static_cast<JunctionModel>(std::stoi(arg[16])), JunctionAnchor::ZeroBias,
            {caps.Ceb,vj,m,fc}, {caps.Ccb,vj,m,fc}};
    }
    if (storageTrace)
        p.storage = {static_cast<StorageModel>(std::stoi(arg[20])),
            static_cast<StorageHypothesis>(std::stoi(arg[21])), std::stod(arg[22]), std::stod(arg[23])};
    if (storageTrace && argc == 26) {
        p.junctions.eb.zeroBiasF = std::stod(arg[24]);
        p.junctions.cb.zeroBiasF = std::stod(arg[25]);
    }
    ThermalConfiguration config{model, temperature};
    config.coefficients.betaExponent = beta;
    if (argc == 17 && !junctionTrace) {
        const std::string mechanism = arg[16];
        if (mechanism == "transport") {
            config.coefficients.emitterLeakageActivationEv = 0;
            config.coefficients.emitterLeakageExponent = 0;
            config.coefficients.collectorLeakageActivationEv = 0;
            config.coefficients.collectorLeakageExponent = 0;
        } else if (mechanism == "leakage") {
            config.coefficients.transportActivationEv = 0;
            config.coefficients.transportExponent = 0;
        } else return 1;
    }
    RangemasterCircuit circuit;
    if (const char* policy = std::getenv("M105_OPTIMIZATION_POLICY"))
        circuit.setExactOptimization(std::string_view(policy) != "reference");
    if (!circuit.prepare(fs, p, config)) return 2;
    const auto& d = circuit.dcOperatingPoint();
    std::cout << "t,in,out,vc,vb,ve,veb,vcb,ib,ic,ie,c1,c2,c3,il,input_v,input_a,converged,iterations,vc_dc,veb_dc,vcb_dc,ib_dc,ic_dc,vbint,veint,vcint,pickup_cp,pickup_tone,pickup_cable";
    if (junctionTrace) std::cout << ",ceb,ccb,qeb,qcb,ieb,icb,ib_total,ic_total,ie_total";
    if (storageTrace) std::cout << ",qf,qr,cross_eb_cb,cross_cb_eb,jacobian_condition";
    std::cout << '\n';
    for (int i = 0; i < static_cast<int>(std::round(fs*duration)); ++i) {
        const double t = i/fs;
        const double cycles = 2*pi*t;
        double signal = std::sin(cycles*frequency);
        if (stimulus == "multi") signal = .5*(signal+std::sin(cycles*(frequency+200)));
        if ((stimulus == "burst" && t >= .025) || (stimulus == "short-burst" && t >= .004))
            signal = 0.0;
        NodeProbe probe{};
        circuit.processSampleWithProbe(amplitude*signal, probe);
        const auto& s = circuit.state();
        const auto& m = circuit.matrices();
        const auto pickupVoltage = [&](int index) { return index >= 0 ? s.vcLast[index] : 0.0; };
        std::cout << t << ',' << probe.vin << ',' << probe.vout << ',' << probe.vc << ',' << probe.vb << ','
                  << probe.ve << ',' << probe.veb << ',' << probe.vcb << ',' << probe.ib << ',' << probe.ic
                  << ',' << probe.ie << ',' << s.vcLast[0] << ',' << s.vcLast[1] << ',' << s.vcLast[2]
                  << ',' << probe.inductorCurrentAmps << ',' << probe.inputTerminalVolts << ','
                  << probe.inputCurrentAmps << ',' << probe.converged << ',' << probe.iterations
                  << ',' << d.vc << ',' << d.veb << ',' << d.vcb << ',' << d.ib << ',' << d.ic << ','
                  << probe.vbInt << ',' << probe.veInt << ',' << probe.vcInt << ','
                  << pickupVoltage(m.pickupParasiticIndex) << ',' << pickupVoltage(m.pickupToneIndex) << ','
                  << pickupVoltage(m.pickupCableIndex);
        if (junctionTrace) {
            const auto j = circuit.junctionProbe();
            for (const auto v : j.capacitance) std::cout << ',' << v;
            for (const auto v : j.charge) std::cout << ',' << v;
            for (const auto v : j.displacementAmps) std::cout << ',' << v;
            for (const auto v : j.totalAmps) std::cout << ',' << v;
            if (storageTrace) std::cout << ',' << j.diffusionCharge[0] << ',' << j.diffusionCharge[1]
                << ',' << j.differential[0][1] << ',' << j.differential[1][0] << ',' << j.jacobianCondition;
        }
        std::cout << '\n';
    }
    return 0;
}
}

int main(int argc, char** argv) {
    if (argc < 2) return 1;
    std::cout << std::setprecision(17);
    const std::string mode = argv[1];
    if (mode == "bench") transistorBench();
    else if (mode == "rebias") rebiasSweep();
    else if (mode == "bias-domain") rebiasDomain();
    else if (mode == "impulse" && argc == 7) return impulse(argv);
    else if (mode == "trace" && (argc == 16 || argc == 17)) return trace(argc, argv);
    else if (mode == "junction-trace" && argc >= 17 && argc <= 20) return trace(argc, argv);
    else if (mode == "custom-storage-trace" && argc == 27) return trace(argc, argv);
    else if (mode == "storage-trace" && (argc == 24 || argc == 26)) return trace(argc, argv);
    else return 1;
}
