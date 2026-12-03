#pragma once

#include <cmath>

namespace rangemaster {

struct DepletionParameters {
    double zeroBiasF{};
    double potentialV{.25};
    double grading{1.0 / 3.0};
    double forwardCoefficient{.5};
    bool operator==(const DepletionParameters&) const noexcept = default;

    [[nodiscard]] bool valid() const noexcept {
        return zeroBiasF >= 0 && zeroBiasF <= 2e-9 &&
            potentialV >= .1 && potentialV <= 1 &&
            grading >= 0 && grading <= 1 &&
            forwardCoefficient >= 0 && forwardCoefficient <= .9;
    }
};

// PNP forward voltages are Ve-Vb and Vc-Vb. Charge is on the E/C plate.
class DepletionJunction {
public:
    explicit DepletionJunction(DepletionParameters p = {}) noexcept
        : p_(p), knee_(p.potentialV * p.forwardCoefficient),
          kneeCap_(reverseCap(knee_)),
          kneeSlope_(p.grading * kneeCap_ / (p.potentialV - knee_)) {}

    [[nodiscard]] double capacitance(double v) const noexcept {
        if (p_.zeroBiasF == 0 || p_.grading == 0) return p_.zeroBiasF;
        return v <= knee_ ? reverseCap(v) : kneeCap_ + kneeSlope_ * (v - knee_);
    }

    struct Evaluation {
        double deltaCharge;
        double capacitance;
    };

    // A descending reverse-bias step uses the same endpoint capacitance
    // in the local integral and in the Jacobian.
    [[nodiscard]] Evaluation evaluateStep(double from, double to) const noexcept {
        const double slope = capacitance(to);
        if (p_.zeroBiasF == 0 || p_.grading == 0 || !(to < from && to < knee_))
            return {difference(from, to), slope};
        if (from <= knee_) return {-reverseDifference(to, from, slope), slope};
        return {-(reverseDifference(to, knee_, slope) + forwardDifference(knee_, from)), slope};
    }

    [[nodiscard]] double charge(double v) const noexcept { return difference(0, v); }

    // Local integrals avoid subtracting two nearly equal absolute charges.
    [[nodiscard]] double difference(double from, double to) const noexcept {
        if (p_.zeroBiasF == 0) return 0;
        if (p_.grading == 0) return p_.zeroBiasF * (to - from);
        if (from > to) return -difference(to, from);
        if (to <= knee_) return reverseDifference(from, to);
        if (from >= knee_) return forwardDifference(from, to);
        return reverseDifference(from, knee_) + forwardDifference(knee_, to);
    }

private:
    [[nodiscard]] double reverseCap(double v) const noexcept {
        return p_.zeroBiasF * std::exp(-p_.grading * std::log1p(-v / p_.potentialV));
    }

    [[nodiscard]] double reverseDifference(double from, double to) const noexcept {
        return reverseDifference(from, to, reverseCap(from));
    }

    [[nodiscard]] double reverseDifference(double from, double to, double fromCap) const noexcept {
        const double width = p_.potentialV - from;
        const double relative = -(to - from) / width;
        const double logarithm = relative > -.5 ? std::log1p(relative)
            : std::log((p_.potentialV - to) / width);
        const double exponent = 1 - p_.grading;
        const double integral = exponent == 0 ? -logarithm : -std::expm1(exponent * logarithm) / exponent;
        return fromCap * width * integral;
    }

    [[nodiscard]] double forwardDifference(double from, double to) const noexcept {
        const double dv = to - from;
        return dv * (kneeCap_ + kneeSlope_ * ((from - knee_) + .5 * dv));
    }

    DepletionParameters p_;
    double knee_, kneeCap_, kneeSlope_;
};

enum class JunctionModel : unsigned { Constant, NonlinearEB, NonlinearCB, NonlinearPair };
enum class JunctionAnchor : unsigned { ZeroBias, OperatingPoint, Explicit };

struct JunctionConfiguration {
    JunctionModel model{JunctionModel::Constant};
    JunctionAnchor anchor{JunctionAnchor::Explicit};
    DepletionParameters eb{}, cb{};
    bool operator==(const JunctionConfiguration&) const noexcept = default;

    [[nodiscard]] bool replaces(unsigned index) const noexcept {
        return (static_cast<unsigned>(model) & (1u << index)) != 0;
    }
};

} // namespace rangemaster
