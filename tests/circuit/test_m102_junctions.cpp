#include "dsp/circuit/RangemasterCircuit.h"

#include <bit>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <source_location>

using namespace rangemaster;

static void check(bool ok, std::source_location at = std::source_location::current()) {
    if (ok) return;
    std::cerr << at.file_name() << ':' << at.line() << '\n';
    std::exit(1);
}

int main() {
    for (double m : {0., 1e-8, .25, 1./3, .5, 1-1e-12, 1.}) {
        DepletionParameters p{410e-12, .25, m, .5};
        const DepletionJunction j(p);
        check(j.charge(0) == 0);
        for (double v : {-100., -6., -1e-9, 0., .124, .125, .126, .25, 2., 50.}) {
            const double c = j.capacitance(v), h = 1e-6;
            check(c > 0 && std::isfinite(c));
            check(std::abs(j.difference(v-h, v+h)/(2*h) - c) < 2e-6*c);
            const double next = std::nextafter(v, v+1);
            if (v != 0) check(std::abs(j.difference(v, next)/(next-v)-c) < 1e-12*c);
            check(std::abs(j.charge(v+h)-j.charge(v-h)-j.difference(v-h,v+h)) < 1e-19);
        }
        const double knee = p.forwardCoefficient * p.potentialV, h = 1e-5;
        const auto c = [&j](double v) { return j.capacitance(v); };
        const double left = (3*c(knee)-4*c(knee-h)+c(knee-2*h))/(2*h);
        const double right = (c(knee+h)-c(knee))/h;
        check(std::abs(left-right) < 1e-6 * c(knee));
    }
    const auto sameBits = [](double a, double b) {
        return std::bit_cast<std::uint64_t>(a) == std::bit_cast<std::uint64_t>(b);
    };
    for (double zeroBiasF : {0., 410e-12})
    for (double grading : {0., 1./3, 1.})
    for (double forwardCoefficient : {0., .5, .9}) {
        const double knee = .25 * forwardCoefficient;
        const double below = std::nextafter(knee, -std::numeric_limits<double>::infinity());
        const double above = std::nextafter(knee, std::numeric_limits<double>::infinity());
        const DepletionJunction law({zeroBiasF, .25, grading, forwardCoefficient});
        const double voltages[]{-6., -.07, below, knee, above, .32, 3.};
        for (double from : voltages) for (double to : voltages) {
            const auto step = law.evaluateStep(from, to);
            check(sameBits(step.deltaCharge, law.difference(from, to)));
            check(sameBits(step.capacitance, law.capacitance(to)));
        }
    }
    check(!DepletionParameters{1e-9, 0, .5, .5}.valid());
    check(!DepletionParameters{-1e-9, .25, .5, .5}.valid());
    check(!DepletionParameters{1e-9, .25, .5, 1}.valid());
    check(!DepletionParameters{1e-9, .25, std::numeric_limits<double>::quiet_NaN(), .5}.valid());

    CircuitParameters p;
    p.engine = EngineType::GummelPoonAC;
    p.pickup.enabled = true;
    p.pickup.volume = .6;
    p.pickup.tone = .5;
    p.bypassOhms = 220;
    constexpr double fs = 384000;
    auto nonlinear = p;
    nonlinear.junctions = {JunctionModel::NonlinearPair, JunctionAnchor::ZeroBias, {410e-12}, {10.5e-12}};
    RangemasterCircuit ref, dut;
    check(ref.prepare(fs, p));
    check(dut.prepare(fs, nonlinear));
    check(ref.dcOperatingPoint().vc == dut.dcOperatingPoint().vc);
    check(std::abs(dut.processSampleVolts(0)-ref.processSampleVolts(0)) < 1e-7);
    const auto init = dut.junctionProbe();
    check(std::abs(init.displacementAmps[0]) < 1e-10);
    check(std::abs(init.displacementAmps[1]) < 1e-10);

    auto linear = nonlinear;
    linear.junctions.eb.grading = linear.junctions.cb.grading = 0;
    check(dut.prepare(fs, linear));
    check(ref.resetToDcOperatingPoint());
    for (int i=0; i<512; ++i) {
        const double x = .45*std::sin(i*.037);
        check(dut.processSampleVolts(x) == ref.processSampleVolts(x));
    }
    // This correction is evaluated inside Newton, including the rounded
    // near-linear limit of the charge difference and its analytical slope.
    auto almostLinear = linear;
    almostLinear.junctions.eb.grading = almostLinear.junctions.cb.grading = 1e-10;
    check(dut.prepare(fs, almostLinear));
    check(ref.resetToDcOperatingPoint());
    for (int i=0; i<512; ++i) {
        const double x = .45*std::sin(i*.037);
        check(std::abs(dut.processSampleVolts(x)-ref.processSampleVolts(x)) < 1e-8);
    }
    linear.gpAblation.enableJunctionCaps = nonlinear.gpAblation.enableJunctionCaps = false;
    check(dut.prepare(fs, nonlinear));
    check(ref.prepare(fs, linear));
    for (int i=0; i<512; ++i) {
        const double x = .45*std::sin(i*.037);
        check(dut.processSampleVolts(x) == ref.processSampleVolts(x));
    }
    check(dut.junctionProbe().capacitance == std::array<double, 2>{});

    nonlinear.gpAblation.enableJunctionCaps = true;
    double maxDefect = 0, maxKcl = 0;
    for (const double theta : {.5, .55, 1.}) {
        check(dut.prepare(fs, nonlinear));
        check(dut.setEventIntegration(64, theta));
        auto current = nonlinear;
        bool seenTheta = false;
        for (int i=0; i<4096; ++i) {
            if (i == 1000) {
                const auto before = dut.junctionProbe();
                current.bypassOhms = 470;
                check(dut.updateParameters(current));
                check(dut.junctionProbe().charge == before.charge);
            }
            const auto before = dut.junctionProbe();
            NodeProbe node;
            dut.processSampleWithProbe(.5*std::sin(i*.038)+.2*std::sin(i*.122), node);
            check(node.converged);
            const auto after = dut.junctionProbe();
            seenTheta |= after.theta == theta;
            for (unsigned k=0; k<2; ++k) {
                const double integrated = (after.theta*after.displacementAmps[k] + (1-after.theta)*before.displacementAmps[k])/fs;
                maxDefect = std::max(maxDefect, std::abs(after.charge[k]-before.charge[k]-integrated));
            }
            maxKcl = std::max(maxKcl, std::abs(after.totalAmps[0]+after.totalAmps[1]-after.totalAmps[2]));
        }
        check(seenTheta);
    }
    check(maxDefect < 2e-20);
    check(maxKcl < 1e-15);
    const auto before = dut.junctionProbe();
    dut.processSampleVolts(std::numeric_limits<double>::infinity());
    check(dut.junctionProbe().charge == before.charge);
    check(dut.junctionProbe().displacementAmps == before.displacementAmps);
    NodeProbe failed;
    dut.processSampleWithProbe(std::numeric_limits<double>::max(), failed);
    check(!failed.converged);
    check(dut.junctionProbe().charge == before.charge);
    check(dut.junctionProbe().displacementAmps == before.displacementAmps);
    auto invalid = nonlinear;
    invalid.transistor = TransistorId::AC128_01;
    check(!dut.updateParameters(invalid));
    check(dut.junctionProbe().charge == before.charge);
    check(dut.setThermalConfiguration({ThermalModel::TransportLeakage, 313.15}));
    check(dut.junctionProbe().charge == before.charge);
    const auto rebias = dut.setThermalRebiased({ThermalModel::TransportLeakage, 313.15},
        ref.dcOperatingPoint().vc, 30000, 100000);
    check(rebias.status == RebiasStatus::Success);
    check(dut.junctionProbe().charge == before.charge);
    std::cout << "Maximum theta charge defect " << maxDefect << " C, terminal KCL " << maxKcl << " A\n";
}
