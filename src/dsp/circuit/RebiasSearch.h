#pragma once

#include <array>
#include <cmath>

namespace rangemaster {

enum class RebiasStatus { Success, InvalidInput, CandidateFailed, MultipleSolutions, TargetOutOfRange, NotConverged, NoResolvedRoot };
struct RebiasResult {
    RebiasStatus status{RebiasStatus::InvalidInput};
    double effectiveR2{0.0};
    double collectorVoltage{0.0};
};

// The evaluator produces Vc minus target for each trial. A failed point
// leaves a gap in the search and is reported rather than skipped.
template <typename Evaluate>
RebiasResult findSampledRebiasRoot(double minR2, double maxR2, double targetVc, double supply,
                                  Evaluate evaluate) noexcept {
    RebiasResult result{};
    constexpr int intervals = 64;
    constexpr double tolerance = 1e-6;
    std::array<double, intervals + 1> resistance{}, residual{};
    const double logMin = std::log(minR2), logMax = std::log(maxR2);
    for (int i = 0; i <= intervals; ++i) {
        resistance[i] = i == 0 ? minR2 : i == intervals ? maxR2 :
            std::exp(logMin + (logMax - logMin)*i/intervals);
        if (!evaluate(resistance[i], residual[i])) return {RebiasStatus::CandidateFailed};
    }

    unsigned roots = 0;
    const auto addRoot = [&](double r, double error) {
        ++roots;
        result = {RebiasStatus::Success, r, targetVc + error};
    };
    for (int i = 0; i <= intervals; ++i) {
        if (std::abs(residual[i]) <= tolerance) {
            addRoot(resistance[i], residual[i]);
            continue;
        }
        if (i == 0 || std::abs(residual[i-1]) <= tolerance ||
            std::signbit(residual[i-1]) == std::signbit(residual[i])) continue;
        double lo = resistance[i-1], hi = resistance[i];
        bool refined = false;
        for (int step = 0; step < 60; ++step) {
            const double mid = std::sqrt(lo*hi);
            double error{};
            if (!evaluate(mid, error)) return {RebiasStatus::CandidateFailed};
            if (std::abs(error) <= tolerance) {
                addRoot(mid, error);
                refined = true;
                break;
            }
            if (std::signbit(error) == std::signbit(residual[i-1])) lo = mid;
            else hi = mid;
        }
        if (!refined) return {RebiasStatus::NotConverged};
    }
    if (roots > 1) return {RebiasStatus::MultipleSolutions};
    if (roots == 0) {
        // Only reject as unreachable when it violates the passive supply rails.
        // A finite grid cannot exclude unsampled extrema or tangential roots.
        return {targetVc < -supply || targetVc > 0.0 ?
            RebiasStatus::TargetOutOfRange : RebiasStatus::NoResolvedRoot};
    }
    return result;
}

} // namespace rangemaster
