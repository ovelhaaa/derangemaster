#include "dsp/components/TransistorBench.h"

#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <numbers>
#include <string_view>

using namespace rangemaster;

int main(int argc, char** argv) {
    if (argc != 8) {
        std::cerr << "Usage: m104-bench <catalog-index> <kelvin> <J> <S> <terminal:0|1> <Veb> <Vcb>\n";
        return 2;
    }
    const int id = std::atoi(argv[1]), j = std::atoi(argv[3]), s = std::atoi(argv[4]);
    if (id < 0 || id >= static_cast<int>(transistorProfileCount()) || j < 0 || j > 3 || s < 0 || s > 3) return 2;
    const double temp = std::atof(argv[2]);
    const bool terminal = std::string_view(argv[5]) == "1";
    CircuitParameters config{};
    config.engine = EngineType::GummelPoonAC;
    config.transistor = static_cast<TransistorId>(id);
    const auto caps = config.nominalTransistor().capacitances;
    config.junctions = {static_cast<JunctionModel>(j), JunctionAnchor::Explicit,
                        {caps.Ceb}, {caps.Ccb}};
    config.storage = {static_cast<StorageModel>(s), StorageHypothesis::Additive, 30e-9, 300e-9};
    const TransistorBench bench(config, {temp == 296.45 ? ThermalModel::Reference : ThermalModel::TransportLeakage, temp});
    const auto point = bench.evaluate(BenchFixture::JunctionVoltages, std::atof(argv[6]), std::atof(argv[7]), false);
    if (!point.valid) return 1;
    const auto bias = terminal ? point.external : point.internal;
    std::cout << std::setprecision(17) << bias[0] << ',' << bias[1] << '\n';
    std::cout << "hz,beta_re,beta_im,av_re,av_im,yin_re,yin_im,yout_re,yout_im,gm_re,gm_im\n";
    for (int i = 0; i <= 70; ++i) {
        const double hz = std::pow(10.0, 1 + i / 10.0);
        const auto a = bench.smallSignal(point, hz, 10000, terminal);
        if (!a.valid) return 1;
        std::cout << hz;
        for (auto value : {a.currentGain, a.voltageGain, a.inputAdmittance, a.outputAdmittance, a.transconductance})
            std::cout << ',' << value.real() << ',' << value.imag();
        std::cout << '\n';
    }
}
