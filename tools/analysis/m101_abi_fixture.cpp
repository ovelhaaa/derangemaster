#include "abi/rangemaster_c_api.h"

#include <array>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string_view>

namespace {
using Handle = std::unique_ptr<RangemasterHandle, decltype(&rangemaster_destroy)>;
void require(bool valid) {
    if (!valid) throw std::runtime_error("Thermal ABI fixture failed");
}
template <std::size_t N>
void write(const char* label, const std::array<double, N>& values) {
    std::cout << label;
    for (const auto v : values) std::cout << ',' << v;
    std::cout << '\n';
}
void snapshot(const char* label, RangemasterHandle* handle, bool v5) {
    std::array<double, 14> thermal{};
    std::array<double, 27> storage{};
    require(rangemaster_get_thermal_state(handle, thermal.data(), thermal.size()) == 1);
    require(rangemaster_get_research_storage_state(handle, 1, storage.data(), storage.size()) > 0);
    write(label, thermal);
    write("state", storage);
    if (v5) {
        std::array<double, 15> j{};
        require(rangemaster_get_junction_state(handle, j.data(), j.size()) == 1);
        write("junction", j);
    }
}
}

int main(int argc, char** argv) {
    const bool v5 = argc > 1 && std::string_view(argv[1]) == "v5";
    std::cout << std::setprecision(17);
    const Handle handle(rangemaster_create(), rangemaster_destroy);
    auto* h = handle.get();
    require(h);
    RangemasterJunctionConfigC junction{};
    auto& config = junction.thermal;
    config.extensionVersion = 4;
    config.structSize = sizeof(config);
    config.source.extensionVersion = 3;
    config.source.structSize = sizeof(config.source);
    config.source.physical.extensionVersion = 2;
    auto& base = config.source.physical.base;
    base.abiVersion = 1;
    base.structSize = sizeof(base);
    junction.extensionVersion = 5;
    junction.structSize = sizeof(junction);
    require((v5 ? rangemaster_get_junction_config(h, &junction) : rangemaster_get_thermal_config(h, &config)) == 1);
    const auto apply = [&] {
        return v5 ? rangemaster_apply_junction_config(h, &junction) : rangemaster_apply_thermal_config(h, &config);
    };
    if (v5) {
        junction.model = 3;
        junction.anchor = 0;
        junction.eb = {410e-12, .25, 1./3., .5};
        junction.cb = {10.5e-12, .25, 1./3., .5};
        std::array<double, 10> cv{-6,0, 0,0, .11,0, .125,0, .33,0};
        require(rangemaster_evaluate_depletion(&junction.eb, cv.data(), 5) == 1);
        write("cv", cv);
    }
    base.oversampling = 4;
    config.source.passiveEnabled = 1;
    config.source.volume = .6;
    config.source.tone = .5;
    config.source.physical.bypassOhms = 220;
    require(rangemaster_set_solver_profile(h, 0) == 1);
    require(apply() == 1);
    require(rangemaster_prepare(h, 48000, 128) == 1);
    require(rangemaster_set_research_integration(h, 1, 20, .55) == 1);
    RangemasterDcOpC dc{};
    rangemaster_get_dc_operating_point(h, &dc);
    const double target = dc.vc;
    config.model = 2;
    config.temperatureK = 313.15;
    require(apply() == 1);
    snapshot("warm", h, v5);
    std::array<double, 128> input{}, output{};
    for (int i = 0; i < 128; ++i) input[i] = ((i*37)%127-63)/128.0;
    rangemaster_process_f64(h, input.data(), output.data(), input.size());
    write("warm-audio", output);
    config.targetVc = target;
    std::array<double, 2> root{};
    require(rangemaster_find_thermal_r2(h, &config, 30000, 100000, root.data()) == 1);
    write("root", root);
    config.biasMode = 1;
    config.effectiveR2 = root[0];
    require(apply() == 1);
    snapshot("rebiased", h, v5);
    config.effectiveR2 = 35000;
    require(apply() != 1);
    snapshot("rollback", h, v5);
    rangemaster_process_f64(h, input.data(), output.data(), input.size());
    write("rebiased-audio", output);
    config.effectiveR2 = root[0];
    base.oversampling = 8;
    require(apply() == 1);
    require(rangemaster_prepare(h, 96000, 128) == 1 && rangemaster_reset(h) == 1);
    snapshot("reprepared", h, v5);
    config.biasMode = 0;
    config.model = 3;
    config.betaExponent = 5;
    base.gpAblationMask &= ~4u;
    require(apply() == 1);
    snapshot("extended-without-leakage", h, v5);
    rangemaster_process_f64(h, input.data(), output.data(), input.size());
    write("extended-audio", output);
}
