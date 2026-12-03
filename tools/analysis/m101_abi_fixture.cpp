#include "abi/rangemaster_c_api.h"

#include <array>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <memory>
#include <stdexcept>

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
void snapshot(const char* label, RangemasterHandle* handle) {
    std::array<double, 14> thermal{};
    std::array<double, 27> storage{};
    require(rangemaster_get_thermal_state(handle, thermal.data(), thermal.size()) == 1);
    require(rangemaster_get_research_storage_state(handle, 1, storage.data(), storage.size()) > 0);
    write(label, thermal);
    write("state", storage);
}
}

int main() {
    std::cout << std::setprecision(17);
    const Handle handle(rangemaster_create(), rangemaster_destroy);
    auto* h = handle.get();
    require(h);
    RangemasterThermalConfigC config{};
    config.extensionVersion = 4;
    config.structSize = sizeof(config);
    config.source.extensionVersion = 3;
    config.source.structSize = sizeof(config.source);
    config.source.physical.extensionVersion = 2;
    auto& base = config.source.physical.base;
    base.abiVersion = 1;
    base.structSize = sizeof(base);
    require(rangemaster_get_thermal_config(h, &config) == 1);
    base.oversampling = 4;
    config.source.passiveEnabled = 1;
    config.source.volume = .6;
    config.source.tone = .5;
    config.source.physical.bypassOhms = 220;
    require(rangemaster_set_solver_profile(h, 0) == 1);
    require(rangemaster_apply_thermal_config(h, &config) == 1);
    require(rangemaster_prepare(h, 48000, 128) == 1);
    require(rangemaster_set_research_integration(h, 1, 20, .55) == 1);
    RangemasterDcOpC dc{};
    rangemaster_get_dc_operating_point(h, &dc);
    const double target = dc.vc;
    config.model = 2;
    config.temperatureK = 313.15;
    require(rangemaster_apply_thermal_config(h, &config) == 1);
    snapshot("warm", h);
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
    require(rangemaster_apply_thermal_config(h, &config) == 1);
    snapshot("rebiased", h);
    config.effectiveR2 = 35000;
    require(rangemaster_apply_thermal_config(h, &config) != 1);
    snapshot("rollback", h);
    rangemaster_process_f64(h, input.data(), output.data(), input.size());
    write("rebiased-audio", output);
    config.effectiveR2 = root[0];
    base.oversampling = 8;
    require(rangemaster_apply_thermal_config(h, &config) == 1);
    require(rangemaster_prepare(h, 96000, 128) == 1 && rangemaster_reset(h) == 1);
    snapshot("reprepared", h);
    config.biasMode = 0;
    config.model = 3;
    config.betaExponent = 5;
    base.gpAblationMask &= ~4u;
    require(rangemaster_apply_thermal_config(h, &config) == 1);
    snapshot("extended-without-leakage", h);
    rangemaster_process_f64(h, input.data(), output.data(), input.size());
    write("extended-audio", output);
}
