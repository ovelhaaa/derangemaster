#pragma once

#include <array>

namespace rangemaster {

enum class StorageModel : unsigned { None, Forward, Reverse, Both };
enum class StorageHypothesis : unsigned { Additive, OperatingPoint };

struct DiffusionTimes {
    double forward{}, reverse{}; // seconds
    [[nodiscard]] bool active() const noexcept { return forward != 0 || reverse != 0; }
};

struct StorageConfiguration {
    StorageModel model{StorageModel::None};
    StorageHypothesis hypothesis{StorageHypothesis::Additive};
    double tf{}, tr{}; // seconds
    bool operator==(const StorageConfiguration&) const noexcept = default;

    [[nodiscard]] DiffusionTimes times() const noexcept {
        const auto mask = static_cast<unsigned>(model);
        return {mask & 1 ? tf : 0, mask & 2 ? tr : 0};
    }

    [[nodiscard]] bool valid() const noexcept {
        return static_cast<unsigned>(model) <= 3 && static_cast<unsigned>(hypothesis) <= 1 &&
               tf >= 0 && tf <= 10e-6 && tr >= 0 && tr <= 100e-6;
    }
};

struct DiffusionCharge {
    std::array<double, 2> charge{};
    std::array<std::array<double, 2>, 2> gradient{};
};

} // namespace rangemaster
