#include "dsp/components/TransistorBench.h"
#include "dsp/components/EbersMoll.h"
#include "dsp/core/ParameterValidation.h"

#include <numbers>
#include <limits>

namespace rangemaster {

TransistorBench::TransistorBench(const CircuitParameters& c, const ThermalConfiguration& thermal,
                                 JunctionPair depletionScale) noexcept
    : scale_(depletionScale), junctions_(c.junctions), times_(c.diffusionTimes()) {
    if (!validateCircuitParameters(c, 48000) || c.engine == EngineType::PublishedCalibratedOC44) return;
    const auto p = c.nominalTransistor();
    em_ = p.ebersMoll;
    isGp_ = c.engine == EngineType::GummelPoonAC || c.engine == EngineType::GummelPoonDC;
    if (!isGp_ && thermal.model != ThermalModel::Reference) return;
    if (!thermalGummelPoon(p, thermal.model, thermal.temperatureK, thermal.coefficients, gp_)) return;
    gp_ = applyGpAblation(gp_, c.gpAblation);
    const bool caps = c.engine == EngineType::EbersMollAC ||
        (c.engine == EngineType::GummelPoonAC && c.gpAblation.enableJunctionCaps);
    if (caps) {
        linearCaps_ = {p.capacitances.hasCeb ? p.capacitances.Ceb : 0,
                       p.capacitances.hasCcb ? p.capacitances.Ccb : 0};
    } else {
        junctions_ = {};
        times_ = {};
    }
    // A depletion law replaces an existing linear branch in the DSP.
    auto mask = static_cast<unsigned>(junctions_.model);
    for (unsigned k = 0; k < 2; ++k)
        if (linearCaps_[k] == 0) mask &= ~(1u << k);
    junctions_.model = static_cast<JunctionModel>(mask);
    valid_ = true;
}

BjtEvaluation TransistorBench::conduct(JunctionPair v) const noexcept {
    return isGp_ ? evaluateGummelPoon(v[0], v[1], gp_) : evaluateEbersMoll(v[0], v[1], em_);
}

JunctionPair TransistorBench::terminalVoltages(JunctionPair v, const BjtEvaluation& e) const noexcept {
    if (!isGp_) return v;
    return {v[0] + gp_.Re * e.ie + gp_.Rb * e.ib,
            v[1] - gp_.Rc * e.ic + gp_.Rb * e.ib};
}

JunctionMatrix TransistorBench::terminalJacobian(const BjtEvaluation& e) const noexcept {
    JunctionMatrix j{{{1, 0}, {0, 1}}};
    if (isGp_) {
        for (unsigned k = 0; k < 2; ++k) {
            const double dib = -e.df[0][k] - e.df[1][k];
            j[0][k] += -gp_.Re * e.df[0][k] + gp_.Rb * dib;
            j[1][k] += -gp_.Rc * e.df[1][k] + gp_.Rb * dib;
        }
    }
    return j;
}

TransistorPoint TransistorBench::evaluate(BenchFixture fixture, double x, double y, bool terminal) const noexcept {
    using enum BenchFixture;
    if (!valid_ || fixture > CollectorEmitterOpenBase || !inRangeFinite(x, -24, 24) ||
        !inRangeFinite(y, -24, 24)) return {};
    const auto residual = [&](JunctionPair v, const BjtEvaluation& e, JunctionMatrix& j) -> JunctionPair {
        const auto t = terminal ? terminalVoltages(v, e) : v;
        j = terminal ? terminalJacobian(e) : JunctionMatrix{{{1, 0}, {0, 1}}};
        if (fixture == JunctionVoltages) return {t[0] - x, t[1] - y};
        // Scale current residuals to volts for the line search.
        constexpr double scale = 1e3;
        if (fixture == CollectorBaseOpenEmitter) {
            j[0] = j[1];
            j[1] = {-scale * e.df[0][0], -scale * e.df[0][1]};
            return {t[1] + x, scale * e.ie};
        }
        j[0] = {j[0][0] - j[1][0], j[0][1] - j[1][1]};
        j[1] = {-scale * (e.df[0][0] + e.df[1][0]), -scale * (e.df[0][1] + e.df[1][1])};
        return {t[0] - t[1] - x, scale * (e.ib - (fixture == ConstantBaseCurrent ? y : 0))};
    };
    JunctionPair v = fixture == JunctionVoltages ? JunctionPair{x, y}
                                                 : JunctionPair{.10, (fixture == CollectorBaseOpenEmitter ? 0 : .10) - x};
    const auto norm = [](JunctionPair a) { return std::max(std::abs(a[0]), std::abs(a[1])); };
    bool converged = false;
    for (unsigned step = 0; step < 64; ++step) {
        const auto e = conduct(v);
        if (!e.valid) return {};
        JunctionMatrix j{};
        const auto r = residual(v, e, j);
        const auto error = norm(r);
        if (error <= 1e-10) {
            converged = true;
            break;
        }
        const double det = j[0][0] * j[1][1] - j[0][1] * j[1][0];
        if (!std::isfinite(det) || std::abs(det) < 1e-20) return {};
        const JunctionPair dv{(j[1][1] * r[0] - j[0][1] * r[1]) / det,
                              (j[0][0] * r[1] - j[1][0] * r[0]) / det};
        double damping = std::min(1.0, .2 / norm(dv));
        bool accepted = false;
        for (unsigned retry = 0; retry < 24; ++retry, damping *= .5) {
            const JunctionPair next{v[0] - damping * dv[0], v[1] - damping * dv[1]};
            const auto eNext = conduct(next);
            if (eNext.valid && norm(residual(next, eNext, j)) < error) {
                v = next;
                accepted = true;
                break;
            }
        }
        if (!accepted) return {};
    }
    if (!converged) return {};

    TransistorPoint out{};
    out.internal = v;
    out.conduction = isGp_ ? evaluateGummelPoon(v[0], v[1], gp_, times_, out.diffusion, out.branches)
                           : conduct(v);
    out.external = terminalVoltages(v, out.conduction);
    out.region = v[0] > 0 ? (v[1] > 0 ? OperatingRegion::Saturation : OperatingRegion::ForwardActive)
                           : (v[1] > 0 ? OperatingRegion::ReverseActive : OperatingRegion::Cutoff);
    out.differentialCharge = out.diffusion.gradient;
    for (unsigned k = 0; k < 2; ++k) {
        const DepletionJunction law(k == 0 ? junctions_.eb : junctions_.cb);
        out.depletionCharge[k] = scale_[k] * (junctions_.replaces(k) ? law.charge(v[k]) : linearCaps_[k] * v[k]);
        out.depletionCapacitance[k] = scale_[k] * (junctions_.replaces(k) ? law.capacitance(v[k]) : linearCaps_[k]);
        out.differentialCharge[k][k] += out.depletionCapacitance[k];
    }
    out.valid = out.conduction.valid;
    return out;
}

TransistorAC TransistorBench::smallSignal(const TransistorPoint& p, double hz, double loadOhms, bool terminal) const noexcept {
    if (!p.valid || !inRangeFinite(hz, 0, 1e9) || !inRangeFinite(loadOhms, 1, 1e9)) return {};
    using C = TransistorAC::Complex;
    C y[2][2]{};
    const double w = 2 * std::numbers::pi * hz;
    for (unsigned i = 0; i < 2; ++i)
        for (unsigned j = 0; j < 2; ++j)
            y[i][j] = {-p.conduction.df[i][j], w * p.differentialCharge[i][j]};
    if (terminal && isGp_) {
        // Yext = Y (I + R Y)^-1. R includes the common base lead.
        const C a = 1.0 + (gp_.Re + gp_.Rb) * y[0][0] + gp_.Rb * y[1][0];
        const C b = (gp_.Re + gp_.Rb) * y[0][1] + gp_.Rb * y[1][1];
        const C c = gp_.Rb * y[0][0] + (gp_.Rc + gp_.Rb) * y[1][0];
        const C d = 1.0 + gp_.Rb * y[0][1] + (gp_.Rc + gp_.Rb) * y[1][1];
        const C det = a * d - b * c;
        if (std::abs(det) < 1e-20) return {};
        for (auto& row : y) {
            const C x = (row[0] * d - row[1] * c) / det;
            row[1] = (row[1] * a - row[0] * b) / det;
            row[0] = x;
        }
    }
    // Ground emitter. Voltages are now VB and VC, currents enter B and C.
    const C ybb = y[0][0] + y[1][0] + y[0][1] + y[1][1];
    const C ybc = -y[0][1] - y[1][1];
    const C ycb = -y[1][0] - y[1][1];
    const C ycc = y[1][1];
    const C loaded = ycc + 1.0 / loadOhms;
    if (std::abs(loaded) < 1e-20) return {};
    const C gain = -ycb / loaded;
    const double nan = std::numeric_limits<double>::quiet_NaN();
    const C beta = std::abs(ybb) > 1e-12 ? ycb / ybb : C{nan, nan};
    return {beta, gain, ybb + ybc * gain, ycc, ycb, true};
}

bool TransistorBench::pulseStep(const TransistorPulse& f, double drive, double inverseStep,
                                 TransistorPulseSample& state) const noexcept {
    auto v = state.voltage;
    const auto residual = [&](JunctionPair voltage, JunctionMatrix& jac, TransistorPulseSample& sample) {
        const auto p = evaluate(BenchFixture::JunctionVoltages, voltage[0], voltage[1], false);
        if (!p.valid) return JunctionPair{INFINITY, INFINITY};
        const auto& e = p.conduction;
        const JunctionPair total{p.diffusion.charge[0] + p.depletionCharge[0],
                                 p.diffusion.charge[1] + p.depletionCharge[1]};
        const double ie = e.ie + inverseStep * (total[0] - state.stored[0]);
        const double ic = e.ic - inverseStep * (total[1] - state.stored[1]);
        const double ib = ie - ic;
        const auto rb = f.terminal && isGp_ ? gp_.Rb : 0;
        const auto re = f.terminal && isGp_ ? gp_.Re : 0;
        const auto rc = f.terminal && isGp_ ? gp_.Rc : 0;
        const double vc = voltage[1] - voltage[0] - rc * ic - re * ie;
        sample = {voltage, total, vc, ib, ic};
        for (unsigned k = 0; k < 2; ++k) {
            const double de = -e.df[0][k] + inverseStep * p.differentialCharge[0][k];
            const double dc = e.df[1][k] - inverseStep * p.differentialCharge[1][k];
            jac[0][k] = (k == 0 ? 1.0 : 0.0) + re * de + (rb + f.baseOhms) * (de - dc);
            jac[1][k] = (k == 0 ? -1.0 : 1.0) - (rc + f.collectorOhms) * dc - re * de;
        }
        return JunctionPair{voltage[0] + drive + re * ie + (rb + f.baseOhms) * ib,
                            vc + f.supplyVolts - f.collectorOhms * ic};
    };
    const auto norm = [](JunctionPair r) { return std::max(std::abs(r[0]), std::abs(r[1])); };
    for (unsigned i = 0; i < 32; ++i) {
        JunctionMatrix j{};
        TransistorPulseSample sample{};
        const auto r = residual(v, j, sample);
        const double error = norm(r);
        if (!std::isfinite(error)) return false;
        if (error < 1e-9) {
            state = sample;
            return true;
        }
        const double det = j[0][0] * j[1][1] - j[0][1] * j[1][0];
        if (!std::isfinite(det) || std::abs(det) < 1e-20) return false;
        const JunctionPair dv{(j[1][1] * r[0] - j[0][1] * r[1]) / det,
                              (j[0][0] * r[1] - j[1][0] * r[0]) / det};
        double damping = std::min(1.0, .15 / norm(dv));
        bool accepted = false;
        for (unsigned retry = 0; retry < 16; ++retry, damping *= .5) {
            const JunctionPair trial{v[0] - damping * dv[0], v[1] - damping * dv[1]};
            if (norm(residual(trial, j, sample)) < error) {
                accepted = true;
                v = trial;
                break;
            }
        }
        if (!accepted) return false;
    }
    return false;
}

} // namespace rangemaster
