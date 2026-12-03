#include "abi/rangemaster_c_api.h"
#include "dsp/core/ParameterValidation.h"
#include "dsp/components/TransistorBench.h"
#include "dsp/core/RangemasterEngine.h"

#include <array>
#include <algorithm>
#include <cmath>
#include <new>
#include <limits>

static_assert(sizeof(RangemasterConfigC) == 104);
static_assert(alignof(RangemasterConfigC) == 8);
static_assert(offsetof(RangemasterConfigC, abiVersion) == 0);
static_assert(offsetof(RangemasterConfigC, structSize) == 4);
static_assert(offsetof(RangemasterConfigC, engine) == 8);
static_assert(offsetof(RangemasterConfigC, transistor) == 12);
static_assert(offsetof(RangemasterConfigC, oversampling) == 16);
static_assert(offsetof(RangemasterConfigC, gpAblationMask) == 20);
static_assert(offsetof(RangemasterConfigC, boost) == 24);
static_assert(offsetof(RangemasterConfigC, rangeNf) == 32);
static_assert(offsetof(RangemasterConfigC, inputVolts) == 40);
static_assert(offsetof(RangemasterConfigC, outputRefVolts) == 48);
static_assert(offsetof(RangemasterConfigC, outputTrimDb) == 56);
static_assert(offsetof(RangemasterConfigC, biasTrim) == 64);
static_assert(offsetof(RangemasterConfigC, supplyVolts) == 72);
static_assert(offsetof(RangemasterConfigC, sourceOhms) == 80);
static_assert(offsetof(RangemasterConfigC, loadOhms) == 88);
static_assert(offsetof(RangemasterConfigC, potTaper) == 96);
static_assert(offsetof(RangemasterConfigC, boostLinearApprox) == 100);

struct RangemasterHandle {
    rangemaster::RangemasterEngine engine;
    rangemaster::ParameterState params;
    rangemaster::ThermalConfiguration thermal{};
    double preparedR2{}, targetVc{};
    rangemaster::NodeProbe lastProbe{};
    std::array<double, 5> lastCapVoltages{}, lastCapCurrents{};
    std::size_t lastCapCount{0};
    double sampleRate{48000.0};
    std::size_t maxBlockSize{512};
    bool prepared{false};
};

namespace {

void cacheCompletedBlock(RangemasterHandle* h) noexcept {
    const auto& state = h->engine.circuit().state();
    std::copy_n(state.vcLast.begin(),5,h->lastCapVoltages.begin());
    std::copy_n(state.icLast.begin(),5,h->lastCapCurrents.begin());
    // The v1 telemetry payload has exactly five voltage/current pairs.
    const auto inductorIndex = h->engine.circuit().matrices().inductorIndex;
    const auto capacitorCount = inductorIndex >= 0 ? static_cast<std::size_t>(inductorIndex) : state.numCaps;
    h->lastCapCount = std::min(capacitorCount, h->lastCapVoltages.size());
}

bool decodeThermal(const RangemasterThermalConfigC& c, rangemaster::ThermalConfiguration& out) noexcept {
    using rangemaster::inRangeFinite;
    if (c.extensionVersion != 4 || c.structSize != sizeof(c) || c.modelVersion != 1 ||
        c.rebiasVersion != 1 || c.model > 3 || c.biasMode > 1 ||
        !inRangeFinite(c.temperatureK, 273.15, 333.15) ||
        !inRangeFinite(c.transportActivationEv, 0, 1.5) ||
        !inRangeFinite(c.emitterLeakageActivationEv, 0, 1.5) ||
        !inRangeFinite(c.collectorLeakageActivationEv, 0, 1.5) ||
        !inRangeFinite(c.transportExponent, -10, 10) ||
        !inRangeFinite(c.emitterLeakageExponent, -10, 10) ||
        !inRangeFinite(c.collectorLeakageExponent, -10, 10) ||
        !inRangeFinite(c.betaExponent, -10, 10)) return false;
    out = {static_cast<rangemaster::ThermalModel>(c.model), c.temperatureK,
           {c.transportActivationEv, c.transportExponent, c.emitterLeakageActivationEv,
            c.emitterLeakageExponent, c.collectorLeakageActivationEv, c.collectorLeakageExponent,
            c.betaExponent}};
    return true;
}

auto resolvedParameters(rangemaster::ParameterState p, double r2) noexcept {
    if (r2 != 0.0) {
        p.circuit.R2 = r2;
        p.circuit.biasTrim = 1.0;
    }
    return p;
}

int32_t applyCandidateUpdate(RangemasterHandle* h, const rangemaster::ParameterState& cand,
                             const rangemaster::ThermalConfiguration& thermal,
                             double r2, double target) noexcept {
    using namespace rangemaster;
    if (!h || !validateParameterState(cand, h->sampleRate, h->maxBlockSize)) return 0;
    const bool gp = cand.circuit.engine == EngineType::GummelPoonDC ||
                    cand.circuit.engine == EngineType::GummelPoonAC;
    if (!gp && (thermal.model != ThermalModel::Reference || r2 != 0.0)) return 0;
    if (r2 != 0.0 && (!inRangeFinite(r2, 1000.0, 1e7) ||
                      !inRangeFinite(target, -cand.circuit.Vcc, 0.0))) return 0;
    const auto effective = resolvedParameters(cand, r2);
    if (h->prepared && !h->engine.setParameters(effective, thermal, r2 != 0.0 ? &target : nullptr))
        return 0;
    h->params = cand;
    h->thermal = thermal;
    h->preparedR2 = r2;
    h->targetVc = target;
    return 1;
}

int32_t applyCandidateUpdate(RangemasterHandle* h, const rangemaster::ParameterState& cand) noexcept {
    return h ? applyCandidateUpdate(h, cand, h->thermal, h->preparedR2, h->targetVc) : 0;
}

} // namespace

extern "C" {

int32_t rangemaster_set_research_integration(RangemasterHandle* h, uint32_t version, double us, double theta) {
    return h && h->engine.setResearchIntegration(version,us,theta) ? 1 : 0;
}
double rangemaster_get_research_damping_samples(const RangemasterHandle* h) {
    return h ? static_cast<double>(h->engine.circuit().dampingSamples()) : 0;
}
double rangemaster_get_research_events(const RangemasterHandle* h) {
    return h ? static_cast<double>(h->engine.circuit().integrationEvents()) : 0;
}
double rangemaster_get_research_matrix_builds(const RangemasterHandle* h) {
    return h ? static_cast<double>(h->engine.circuit().alternativeMatrixBuilds()) : 0;
}
int32_t rangemaster_get_research_storage_state(const RangemasterHandle* h, uint32_t version, double* out, uint32_t count) {
    if(!h || !h->prepared || version!=1 || !out || count<27)return 0;
    const auto& state=h->engine.circuit().state();
    std::copy_n(state.vcLast.begin(),9,out);
    std::copy_n(state.icLast.begin(),9,out+9);
    std::copy_n(state.x.begin(),9,out+18);
    return static_cast<int32_t>(state.numCaps);
}
uint32_t rangemaster_get_config_abi_version(void) { return 1; }
uint32_t rangemaster_get_config_struct_size(void) { return sizeof(RangemasterConfigC); }
static int32_t applyFull(RangemasterHandle* h, const RangemasterConfigC* c,
                         double capUf, double bypassOhms, uint32_t enabled, const rangemaster::PassivePickup* pickup=nullptr,
                         const RangemasterThermalConfigC* thermal=nullptr,
                         const rangemaster::JunctionConfiguration& junctions={},
                         const rangemaster::StorageConfiguration& storage={},
                         const std::optional<rangemaster::CustomTransistorParameters>& custom={}) {
    if (!h || !c) return -1;
    if (c->abiVersion != 1 || c->structSize != sizeof(*c)) return -2;
    using namespace rangemaster;
    using L = ParameterLimits;
    if (!(c->engine >= 0 && c->engine <= 4)) return -102;
    if (!(c->transistor >= 0 && c->transistor < static_cast<int>(transistorProfileCount()))) return -103;
    if (!(isValidOversamplingFactor(static_cast<OversamplingFactor>(c->oversampling)))) return -104;
    if (!(c->gpAblationMask <= 31)) return -105;
    if (!(inRangeFinite(c->boost, L::kMinBoost, L::kMaxBoost))) return -106;
    if (!(inRangeFinite(c->rangeNf * 1e-9, L::kMinCouplingCapF, L::kMaxCouplingCapF))) return -107;
    if (!(inRangeFinite(c->inputVolts, L::kMinInputVolts, L::kMaxInputVolts))) return -108;
    if (!(inRangeFinite(c->outputRefVolts, L::kMinOutputRefVolts, L::kMaxOutputRefVolts))) return -109;
    if (!(inRangeFinite(c->outputTrimDb, L::kMinOutputTrimDb, L::kMaxOutputTrimDb))) return -110;
    if (!(inRangeFinite(c->biasTrim, L::kMinBiasTrim, L::kMaxBiasTrim))) return -111;
    if (!(inRangeFinite(c->supplyVolts, L::kMinSupplyVolts, L::kMaxSupplyVolts))) return -112;
    if (!(inRangeFinite(c->sourceOhms, L::kMinRinOhms, L::kMaxRinOhms))) return -113;
    if (!(inRangeFinite(c->loadOhms, L::kMinResistorOhms, L::kMaxResistorOhms))) return -114;
    if (!(c->potTaper >= 0 && c->potTaper <= 2)) return -115;
    if (!(c->boostLinearApprox == 0 || c->boostLinearApprox == 1)) return -116;
    if (!inRangeFinite(capUf * 1e-6, L::kMinEmitterCapF, L::kMaxEmitterCapF)) return -117;
    if (!inRangeFinite(bypassOhms, 0, 1e6)) return -118;
    if (enabled > 1) return -119;
    auto p = h->params;
    p.circuit.junctions = junctions;
    p.circuit.storage = storage;
    p.circuit.customTransistor = custom;
    p.circuit.pickup=pickup ? *pickup : PassivePickup{};
    const double capF = capUf * 1e-6;
    if (std::abs(capF - p.circuit.C2) > 1e-15 * p.circuit.C2) p.circuit.C2 = capF;
    p.circuit.bypassOhms = bypassOhms;
    p.circuit.emitterBypassEnabled = enabled != 0;
    p.circuit.engine = static_cast<EngineType>(c->engine);
    p.circuit.transistor = static_cast<TransistorId>(c->transistor);
    p.oversampling = static_cast<OversamplingFactor>(c->oversampling);
    p.circuit.gpAblation = GummelPoonAblationFlags::fromMask(c->gpAblationMask);
    p.circuit.boost = c->boost;
    const double rangeF = c->rangeNf * 1e-9;
    // Unit round-trip (F -> nF -> F) must not turn a digital update physical.
    if (std::abs(rangeF - p.circuit.C1) > 1e-15 * p.circuit.C1) p.circuit.C1 = rangeF;
    p.inputVolts = c->inputVolts;
    p.outputRefVolts = c->outputRefVolts;
    p.outputTrimDb = c->outputTrimDb;
    p.circuit.biasTrim = c->biasTrim;
    p.circuit.Vcc = c->supplyVolts;
    p.circuit.Rin = c->sourceOhms;
    p.circuit.R4 = c->loadOhms;
    p.circuit.potTaper = static_cast<PotTaper>(c->potTaper);
    p.circuit.boostLinearApprox = c->boostLinearApprox != 0;
    ThermalConfiguration t{};
    if (thermal && !decodeThermal(*thermal, t)) return -121;
    const bool rebiased = thermal && thermal->biasMode == 1;
    if (rebiased && !inRangeFinite(thermal->effectiveR2, 1000.0, 1e7)) return -122;
    return applyCandidateUpdate(h, p, t, rebiased ? thermal->effectiveR2 : 0.0,
                               rebiased ? thermal->targetVc : 0.0) ? 1 : -3;
}
int32_t rangemaster_apply_config(RangemasterHandle* h, const RangemasterConfigC* c) {
    // A legacy full configuration always selects the legacy nominal topology.
    return applyFull(h, c, 47.0, 0.0, 1);
}
int32_t rangemaster_apply_physical_config(RangemasterHandle* h, const RangemasterPhysicalConfigC* c) {
    static_assert(sizeof(RangemasterPhysicalConfigC) == 128);
    if (!h || !c) return -1;
    if (c->extensionVersion != 2) return -2;
    return applyFull(h, &c->base, c->emitterCapUf, c->bypassOhms, c->emitterBypassEnabled);
}
static_assert(sizeof(RangemasterSourceConfigC)==216);
static_assert(offsetof(RangemasterSourceConfigC,windingOhms)==144);
static_assert(offsetof(RangemasterSourceConfigC,cableF)==208);
static_assert(offsetof(RangemasterSourceConfigC,extensionVersion)==128);
static_assert(offsetof(RangemasterSourceConfigC,structSize)==132);
static_assert(offsetof(RangemasterSourceConfigC,passiveEnabled)==136);
static_assert(offsetof(RangemasterSourceConfigC,volumeTaper)==140);
static_assert(offsetof(RangemasterSourceConfigC,inductanceH)==152);
static_assert(offsetof(RangemasterSourceConfigC,parasiticF)==160);
static_assert(offsetof(RangemasterSourceConfigC,volumeOhms)==168);
static_assert(offsetof(RangemasterSourceConfigC,volume)==176);
static_assert(offsetof(RangemasterSourceConfigC,toneOhms)==184);
static_assert(offsetof(RangemasterSourceConfigC,tone)==192);
static_assert(offsetof(RangemasterSourceConfigC,toneF)==200);

static int32_t applySource(RangemasterHandle* h, const RangemasterSourceConfigC* c,
                           const RangemasterThermalConfigC* thermal,
                           const rangemaster::JunctionConfiguration& junctions={},
                           const rangemaster::StorageConfiguration& storage={},
                         const std::optional<rangemaster::CustomTransistorParameters>& custom={}) {
    if (!h || !c) return -1;
    if (c->extensionVersion!=3 || c->structSize!=sizeof(*c) || c->physical.extensionVersion!=2) return -2;
    if (c->passiveEnabled>1 || c->volumeTaper>2) return -120;
    rangemaster::PassivePickup g{};
    g.enabled=c->passiveEnabled!=0; g.volumeTaper=static_cast<rangemaster::PotTaper>(c->volumeTaper);
    g.windingOhms=c->windingOhms; g.inductanceH=c->inductanceH; g.parasiticF=c->parasiticF;
    g.volumeOhms=c->volumeOhms; g.volume=c->volume; g.toneOhms=c->toneOhms;
    g.tone=c->tone; g.toneF=c->toneF; g.cableF=c->cableF;
    return applyFull(h,&c->physical.base,c->physical.emitterCapUf,c->physical.bypassOhms,c->physical.emitterBypassEnabled,&g,thermal,junctions,storage,custom);
}

int32_t rangemaster_apply_source_config(RangemasterHandle* h, const RangemasterSourceConfigC* c) {
    return applySource(h, c, nullptr);
}

static_assert(sizeof(RangemasterThermalConfigC) == 320);
static_assert(offsetof(RangemasterThermalConfigC, temperatureK) == 240);

int32_t rangemaster_apply_thermal_config(RangemasterHandle* h, const RangemasterThermalConfigC* c) {
    return c ? applySource(h, &c->source, c) : -1;
}

static_assert(sizeof(RangemasterJunctionConfigC) == 400);
static_assert(offsetof(RangemasterJunctionConfigC, eb) == 336);
static_assert(offsetof(RangemasterJunctionConfigC, cb) == 368);

static int32_t applyJunction(RangemasterHandle* h, const RangemasterJunctionConfigC* c,
                             const rangemaster::StorageConfiguration& storage={},
                         const std::optional<rangemaster::CustomTransistorParameters>& custom={}) {
    using namespace rangemaster;
    if (!h || !c) return -1;
    if (c->extensionVersion != 5 || c->structSize != sizeof(*c)) return -2;
    const auto decode = [](const RangemasterDepletionParametersC& p) -> DepletionParameters {
        return {p.zeroBiasF, p.potentialV, p.grading, p.forwardCoefficient};
    };
    const JunctionConfiguration junctions{static_cast<JunctionModel>(c->model),
        static_cast<JunctionAnchor>(c->anchor), decode(c->eb), decode(c->cb)};
    if (c->model > 3 || c->anchor > 2 || !junctions.eb.valid() || !junctions.cb.valid()) return -123;
    return applySource(h, &c->thermal.source, &c->thermal, junctions, storage, custom);
}

int32_t rangemaster_apply_junction_config(RangemasterHandle* h, const RangemasterJunctionConfigC* c) {
    return applyJunction(h, c);
}

int32_t rangemaster_get_junction_config(const RangemasterHandle* h, RangemasterJunctionConfigC* c) {
    if (!h || !c) return -1;
    if (c->extensionVersion != 5 || c->structSize != sizeof(*c)) return -2;
    const auto rc = rangemaster_get_thermal_config(h, &c->thermal);
    if (rc != 1) return rc;
    const auto& j = h->params.circuit.junctions;
    const auto encode = [](const rangemaster::DepletionParameters& p) -> RangemasterDepletionParametersC {
        return {p.zeroBiasF, p.potentialV, p.grading, p.forwardCoefficient};
    };
    c->model = static_cast<uint32_t>(j.model);
    c->anchor = static_cast<uint32_t>(j.anchor);
    c->eb = encode(j.eb);
    c->cb = encode(j.cb);
    return 1;
}

int32_t rangemaster_get_junction_state(const RangemasterHandle* h, double* out, uint32_t count) {
    if (!h || !h->prepared || !out || count < 15) return 0;
    const auto p = h->engine.circuit().junctionProbe();
    std::copy(p.voltage.begin(), p.voltage.end(), out);
    std::copy(p.capacitance.begin(), p.capacitance.end(), out + 2);
    std::copy(p.charge.begin(), p.charge.end(), out + 4);
    std::copy(p.displacementAmps.begin(), p.displacementAmps.end(), out + 6);
    std::copy(p.conductionAmps.begin(), p.conductionAmps.end(), out + 8);
    std::copy(p.totalAmps.begin(), p.totalAmps.end(), out + 11);
    out[14] = p.theta;
    return 1;
}

static_assert(sizeof(RangemasterStorageConfigC) == 440);
static_assert(offsetof(RangemasterStorageConfigC, tf) == 424);

static int32_t applyStorage(RangemasterHandle* h, const RangemasterStorageConfigC* c,
                            const std::optional<rangemaster::CustomTransistorParameters>& custom={}) {
    using namespace rangemaster;
    if (!h || !c) return -1;
    if (c->extensionVersion != 6 || c->structSize != sizeof(*c)) return -2;
    const StorageConfiguration storage{static_cast<StorageModel>(c->model),
        static_cast<StorageHypothesis>(c->hypothesis), c->tf, c->tr};
    if (c->modelVersion != 1 || c->reserved != 0 || !storage.valid()) return -124;
    return applyJunction(h, &c->junction, storage, custom);
}

int32_t rangemaster_apply_storage_config(RangemasterHandle* h, const RangemasterStorageConfigC* c) {
    return applyStorage(h, c);
}

int32_t rangemaster_get_storage_config(const RangemasterHandle* h, RangemasterStorageConfigC* c) {
    if (!h || !c) return -1;
    if (c->extensionVersion != 6 || c->structSize != sizeof(*c)) return -2;
    const auto rc = rangemaster_get_junction_config(h, &c->junction);
    if (rc != 1) return rc;
    const auto& storage = h->params.circuit.storage;
    c->modelVersion = 1;
    c->model = static_cast<uint32_t>(storage.model);
    c->hypothesis = static_cast<uint32_t>(storage.hypothesis);
    c->reserved = 0;
    c->tf = storage.tf;
    c->tr = storage.tr;
    return 1;
}

static_assert(sizeof(RangemasterTransistorParametersC) == 216);
static_assert(sizeof(RangemasterCustomConfigC) == 664);

static RangemasterTransistorParametersC encodeProfile(const rangemaster::TransistorProfile& p) {
    const auto& e = p.ebersMoll;
    const auto& g = p.gummelPoon;
    const auto& c = p.capacitances;
    return {1, (c.hasCeb ? 1u : 0u) | (c.hasCcb ? 2u : 0u),
            {p.referenceTempK, e.Is, e.betaF, e.betaR, e.Nf, e.Nr, e.Vt,
             g.Is, g.betaF, g.betaR, g.Nf, g.Nr, g.Vt, g.Vaf, g.Var,
             g.Ikf, g.Ikr, g.Ise, g.Isc, g.Ne, g.Nc, g.Rb, g.Re, g.Rc, c.Ceb, c.Ccb}};
}

int32_t rangemaster_get_catalog_parameters(int32_t transistor, RangemasterTransistorParametersC* out) {
    const auto id = static_cast<rangemaster::TransistorId>(transistor);
    if (!out || !rangemaster::isValidTransistorId(id)) return 0;
    *out = encodeProfile(rangemaster::getTransistorProfile(id));
    return 1;
}

int32_t rangemaster_apply_custom_config(RangemasterHandle* h, const RangemasterCustomConfigC* c) {
    if (!h || !c) return -1;
    if (c->extensionVersion != 7 || c->structSize != sizeof(*c) ||
        c->profile.modelVersion != 1 || c->profile.capacitanceMask > 3) return -2;
    const auto* v = c->profile.values;
    const auto mask = c->profile.capacitanceMask;
    const rangemaster::CustomTransistorParameters custom{
        v[0], {v[1], v[2], v[3], v[4], v[5], v[6]},
        {v[7], v[8], v[9], v[10], v[11], v[12], v[13], v[14], v[15], v[16],
         v[17], v[18], v[19], v[20], v[21], v[22], v[23]},
        {v[24], v[25], (mask & 1) != 0, (mask & 2) != 0}};
    if (!custom.valid()) return -125;
    return applyStorage(h, &c->storage, custom);
}

int32_t rangemaster_get_custom_config(const RangemasterHandle* h, RangemasterCustomConfigC* c) {
    if (!h || !c) return -1;
    if (c->extensionVersion != 7 || c->structSize != sizeof(*c)) return -2;
    if (!h->params.circuit.customTransistor) return 0;
    const auto rc = rangemaster_get_storage_config(h, &c->storage);
    if (rc == 1) c->profile = encodeProfile(h->params.circuit.nominalTransistor());
    return rc;
}

int32_t rangemaster_transistor_bench(const RangemasterHandle* h, uint32_t version, uint32_t fixture,
                                    uint32_t terminal, double loadOhms, double* rows, uint32_t count) {
    using namespace rangemaster;
    if (!h || version != 1 || fixture > 3 || terminal > 1 || !rows || count > 4096) return 0;
    const auto scale = h->prepared ? h->engine.circuit().junctionProbe().depletionScale : JunctionPair{1, 1};
    if (!h->prepared && h->params.circuit.diffusionTimes().active() &&
        h->params.circuit.storage.hypothesis == StorageHypothesis::OperatingPoint) return 0;
    const TransistorBench bench(h->params.circuit, h->thermal, scale);
    const auto& gp = bench.effectiveGp();
    const bool isGp = h->params.circuit.engine == EngineType::GummelPoonDC ||
                      h->params.circuit.engine == EngineType::GummelPoonAC;
    const auto em = h->params.circuit.nominalTransistor().ebersMoll;
    const double nan = std::numeric_limits<double>::quiet_NaN();
    for (uint32_t k = 0; k < count; ++k) {
        auto* r = rows + 46 * k;
        const auto p = bench.evaluate(static_cast<BenchFixture>(fixture), r[0], r[1], terminal != 0);
        r[3] = p.valid ? 1 : 0;
        std::fill(r + 4, r + 46, nan);
        if (!p.valid) continue;
        const auto& e = p.conduction;
        const double dc[] = {p.internal[0], p.internal[1], p.external[0], p.external[1],
            e.ib, e.ic, e.ie, isGp ? p.branches.transport : nan, isGp ? p.branches.emitterNonideal : nan,
            isGp ? p.branches.collectorNonideal : nan, isGp ? p.branches.normalizedBaseCharge : nan,
            static_cast<double>(p.region), e.df[0][0], e.df[0][1], e.df[1][0], e.df[1][1],
            p.depletionCharge[0], p.depletionCharge[1], p.diffusion.charge[0], p.diffusion.charge[1],
            p.differentialCharge[0][0], p.differentialCharge[0][1],
            p.differentialCharge[1][0], p.differentialCharge[1][1],
            p.depletionCapacitance[0], p.depletionCapacitance[1]};
        std::copy(std::begin(dc), std::end(dc), r + 4);
        const auto ac = bench.smallSignal(p, r[2], loadOhms, terminal != 0);
        if (ac.valid) {
            const TransistorAC::Complex values[]{ac.currentGain, ac.voltageGain, ac.inputAdmittance,
                                                 ac.outputAdmittance, ac.transconductance};
            for (unsigned i = 0; i < 5; ++i) {
                r[30 + 2*i] = values[i].real();
                r[31 + 2*i] = values[i].imag();
            }
        }
        const double effective[]{isGp ? gp.Vt : em.Vt, isGp ? gp.Is : em.Is, isGp ? gp.Ise : nan,
                                 isGp ? gp.Isc : nan, isGp ? gp.betaF : em.betaF, isGp ? gp.betaR : em.betaR};
        std::copy(std::begin(effective), std::end(effective), r + 40);
    }
    return 1;
}

int32_t rangemaster_transistor_pulse(const RangemasterHandle* h, uint32_t version, uint32_t terminal,
                                    const double* s, double* rows, uint32_t count) {
    using namespace rangemaster;
    if (!h || !h->prepared || version != 1 || terminal > 1 || !s || !rows || count < 256 || count > 4096 ||
        !inRangeFinite(s[0], 0, .7) || !inRangeFinite(s[1], 1, 1e6) || !inRangeFinite(s[2], 1, 1e6) ||
        !inRangeFinite(s[3], .5, 24) || !inRangeFinite(s[4], 100e-9, 500e-6) ||
        !inRangeFinite(s[5], 10e-9, 50e-6) || !inRangeFinite(s[6], 10e-9, 50e-6)) return 0;
    const TransistorPulse fixture{s[0], s[1], s[2], s[3], s[4], s[5], s[6], terminal != 0};
    const auto scale = h->engine.circuit().junctionProbe().depletionScale;
    const TransistorBench bench(h->params.circuit, h->thermal, scale);
    constexpr double start = 2e-6;
    const double fall = start + fixture.riseSeconds + fixture.durationSeconds;
    const double end = fall + fixture.fallSeconds;
    const double captureEnd = end + std::max(7.4e-6, fixture.durationSeconds);
    const double dt = captureEnd / (count - 1);
    TransistorPulseSample state{{0, -fixture.supplyVolts}};
    bool valid = true;
    for (uint32_t k = 0; k < count; ++k) {
        const double t = k * dt;
        const double level = std::min(std::clamp((t - start) / fixture.riseSeconds, 0.0, 1.0),
                                      std::clamp((end - t) / fixture.fallSeconds, 0.0, 1.0));
        const double drive = -fixture.amplitudeVolts * level;
        valid = valid && bench.pulseStep(fixture, drive, k ? 1 / dt : 0, state);
        auto* row = rows + 10 * k;
        const auto nan = std::numeric_limits<double>::quiet_NaN();
        const double values[]{t, static_cast<double>(valid), state.voltage[0], state.voltage[1],
                              state.collectorVolts, state.baseAmps, state.collectorAmps,
                              state.stored[0], state.stored[1], drive};
        std::copy(std::begin(values), std::end(values), row);
        if (!valid) std::fill(row + 2, row + 9, nan);
    }
    return 1;
}

int32_t rangemaster_get_storage_probe(const RangemasterHandle* h, double* out, uint32_t count) {
    if (!h || !h->prepared || !out || count < 19) return 0;
    const auto p = h->engine.circuit().junctionProbe();
    std::copy(p.voltage.begin(), p.voltage.end(), out);
    std::copy(p.diffusionCharge.begin(), p.diffusionCharge.end(), out + 2);
    std::copy(p.charge.begin(), p.charge.end(), out + 4);
    std::copy(p.displacementAmps.begin(), p.displacementAmps.end(), out + 6);
    std::copy(p.conductionAmps.begin(), p.conductionAmps.end(), out + 8);
    std::copy(p.differential[0].begin(), p.differential[0].end(), out + 11);
    std::copy(p.differential[1].begin(), p.differential[1].end(), out + 13);
    std::copy(p.depletionScale.begin(), p.depletionScale.end(), out + 15);
    out[17] = p.theta;
    out[18] = p.jacobianCondition;
    return 1;
}

int32_t rangemaster_evaluate_depletion(const RangemasterDepletionParametersC* c, double* pairs, uint32_t count) {
    if (!c || !pairs || count > 4096) return 0;
    const rangemaster::DepletionParameters p{c->zeroBiasF, c->potentialV, c->grading, c->forwardCoefficient};
    if (!p.valid()) return 0;
    for (uint32_t k = 0; k < count; ++k)
        if (!rangemaster::inRangeFinite(pairs[2*k], -100, 100)) return 0;
    const rangemaster::DepletionJunction law(p);
    for (uint32_t k = 0; k < count; ++k) {
        const double v = pairs[2*k];
        pairs[2*k] = law.charge(v);
        pairs[2*k+1] = law.capacitance(v);
    }
    return 1;
}

int32_t rangemaster_get_thermal_config(const RangemasterHandle* h, RangemasterThermalConfigC* c) {
    if (!h || !c) return -1;
    if (c->extensionVersion != 4 || c->structSize != sizeof(*c)) return -2;
    const auto rc = rangemaster_get_source_config(h, &c->source);
    if (rc != 1) return rc;
    const auto& t = h->thermal;
    c->modelVersion = c->rebiasVersion = 1;
    c->model = static_cast<uint32_t>(t.model);
    c->biasMode = h->preparedR2 != 0.0;
    c->temperatureK = t.temperatureK;
    c->targetVc = h->targetVc;
    c->effectiveR2 = resolvedParameters(h->params, h->preparedR2).circuit.effectiveR2();
    const auto& k = t.coefficients;
    c->transportActivationEv = k.transportActivationEv;
    c->transportExponent = k.transportExponent;
    c->emitterLeakageActivationEv = k.emitterLeakageActivationEv;
    c->emitterLeakageExponent = k.emitterLeakageExponent;
    c->collectorLeakageActivationEv = k.collectorLeakageActivationEv;
    c->collectorLeakageExponent = k.collectorLeakageExponent;
    c->betaExponent = k.betaExponent;
    return 1;
}

int32_t rangemaster_find_thermal_r2(const RangemasterHandle* h, const RangemasterThermalConfigC* c,
                                  double minR2, double maxR2, double* out) {
    rangemaster::ThermalConfiguration thermal{};
    if (!h || !h->prepared || !c || !out || !decodeThermal(*c, thermal)) return -2;
    const auto result = h->engine.circuit().findThermalR2(thermal, c->targetVc, minR2, maxR2);
    if (result.status != rangemaster::RebiasStatus::Success)
        return -1 - static_cast<int32_t>(result.status);
    out[0] = result.effectiveR2;
    out[1] = result.collectorVoltage;
    return 1;
}

int32_t rangemaster_get_thermal_state(const RangemasterHandle* h, double* out, uint32_t count) {
    using namespace rangemaster;
    if (!h || !out || !h->prepared || count < 14) return 0;
    const auto& circuit = h->engine.circuit();
    const auto& gp = circuit.effectiveGummelPoon();
    const auto reference = circuit.transistorProfile().referenceTempK;
    const std::array values{h->thermal.temperatureK,
        h->thermal.model == ThermalModel::Reference ? reference : h->thermal.temperatureK,
        reference, gp.Vt, gp.Is, gp.Ise, gp.Isc, gp.betaF, gp.betaR,
        h->params.circuit.effectiveR2(), circuit.parameters().effectiveR2(),
        h->targetVc, h->preparedR2 != 0.0 ? circuit.dcOperatingPoint().vc - h->targetVc : 0.0,
        h->preparedR2 != 0.0 ? 1.0 : 0.0};
    std::copy(values.begin(), values.end(), out);
    return 1;
}
int32_t rangemaster_get_source_config(const RangemasterHandle* h, RangemasterSourceConfigC* c) {
    if (!h || !c) return -1;
    if(c->extensionVersion!=3 || c->structSize!=sizeof(*c)) return -2;
    const auto rc=rangemaster_get_physical_config(h,&c->physical); if(rc!=1)return rc;
    const auto& g=h->params.circuit.pickup;
    c->passiveEnabled=g.enabled; c->volumeTaper=static_cast<uint32_t>(g.volumeTaper);
    c->windingOhms=g.windingOhms;c->inductanceH=g.inductanceH;c->parasiticF=g.parasiticF;
    c->volumeOhms=g.volumeOhms;c->volume=g.volume;c->toneOhms=g.toneOhms;c->tone=g.tone;
    c->toneF=g.toneF;c->cableF=g.cableF;return 1;
}
int32_t rangemaster_get_source_probe(const RangemasterHandle* h,double* out,uint32_t count) {
    if(!h || !out || count<3 || !h->prepared)return 0;
    out[0]=h->lastProbe.inputTerminalVolts;out[1]=h->lastProbe.inputCurrentAmps;out[2]=h->lastProbe.inductorCurrentAmps;return 1;
}
int32_t rangemaster_get_config(const RangemasterHandle* h, RangemasterConfigC* c) {
    if (!h || !c) return -1;
    if (c->abiVersion != 1 || c->structSize != sizeof(*c)) return -2;
    const auto& p = h->params;
    c->engine = static_cast<int32_t>(p.circuit.engine);
    c->transistor = static_cast<int32_t>(p.circuit.transistor);
    c->oversampling = static_cast<int32_t>(p.oversampling);
    c->gpAblationMask = p.circuit.gpAblation.toMask();
    c->boost = p.circuit.boost;
    c->rangeNf = p.circuit.C1 * 1e9;
    c->inputVolts = p.inputVolts;
    c->outputRefVolts = p.outputRefVolts;
    c->outputTrimDb = p.outputTrimDb;
    c->biasTrim = p.circuit.biasTrim;
    c->supplyVolts = p.circuit.Vcc;
    c->sourceOhms = p.circuit.Rin;
    c->loadOhms = p.circuit.R4;
    c->potTaper = static_cast<int32_t>(p.circuit.potTaper);
    c->boostLinearApprox = static_cast<int32_t>(p.circuit.boostLinearApprox);
    return 1;
}

int32_t rangemaster_get_physical_config(const RangemasterHandle* h, RangemasterPhysicalConfigC* c) {
    if (!h || !c) return -1;
    if (c->extensionVersion != 2) return -2;
    const auto rc = rangemaster_get_config(h, &c->base); if (rc != 1) return rc;
    c->emitterCapUf=h->params.circuit.C2*1e6;c->bypassOhms=h->params.circuit.bypassOhms;
    c->emitterBypassEnabled=h->params.circuit.emitterBypassEnabled?1:0;return 1;
}
RangemasterHandle* rangemaster_create(void) {
    auto* h = new (std::nothrow) RangemasterHandle();
    if (h) {
        h->params.circuit.engine = rangemaster::EngineType::GummelPoonAC;
        h->params.circuit.transistor = rangemaster::TransistorId::OC44_02;
        h->params.oversampling = rangemaster::OversamplingFactor::X8;
    }
    return h;
}

void rangemaster_destroy(RangemasterHandle* handle) {
    delete handle;
}

int32_t rangemaster_prepare(RangemasterHandle* handle, double sampleRateHz, uint32_t maxBlockSize) {
    if (!handle) {
        return 0;
    }
    if (!rangemaster::validateParameterState(handle->params, sampleRateHz, maxBlockSize)) {
        return 0;
    }
    if (!handle->engine.prepare(sampleRateHz, maxBlockSize,
                                resolvedParameters(handle->params, handle->preparedR2), handle->thermal,
                                handle->preparedR2 != 0.0 ? &handle->targetVc : nullptr)) {
        return 0;
    }
    handle->sampleRate = sampleRateHz;
    handle->maxBlockSize = maxBlockSize;
    handle->prepared = true;
    return 1;
}

int32_t rangemaster_reset(RangemasterHandle* handle) {
    if (!handle || !handle->prepared) {
        return 0;
    }
    return handle->engine.reset() ? 1 : 0;
}

void rangemaster_reset_diagnostics(RangemasterHandle* handle) {
    if (handle) {
        handle->engine.resetDiagnostics();
    }
}

void rangemaster_process_f64(RangemasterHandle* handle, const double* input, double* output, uint32_t numSamples) {
    if (!handle || !handle->prepared || !input || !output) {
        return;
    }
    if (numSamples > 0) {
        handle->engine.processBlock(input, output, numSamples - 1);
        output[numSamples - 1] = handle->engine.processSampleWithProbe(input[numSamples - 1], handle->lastProbe);
        cacheCompletedBlock(handle);
    }
}

void rangemaster_process_f32(RangemasterHandle* handle, const float* input, float* output, uint32_t numSamples) {
    if (!handle || !handle->prepared || !input || !output) {
        return;
    }
    if (numSamples > 0) {
        handle->engine.processBlockFloat(input, output, numSamples - 1);
        output[numSamples - 1] = static_cast<float>(handle->engine.processSampleWithProbe(input[numSamples - 1], handle->lastProbe));
        cacheCompletedBlock(handle);
    }
}

int32_t rangemaster_get_dynamic_state(const RangemasterHandle* h, double* out, uint32_t count) {
    if (!h || !out || count < 18 || !h->prepared) return 0;
    const auto& p=h->lastProbe;
    out[0]=p.veb;out[1]=p.vcb;out[2]=p.veb-p.vcb;out[3]=p.ic;out[4]=p.ib;out[5]=p.vc;out[6]=p.vb;out[7]=p.ve;
    for (unsigned i=0;i<5;i++) {out[8+i]=i<h->lastCapCount?h->lastCapVoltages[i]:0;out[13+i]=i<h->lastCapCount?h->lastCapCurrents[i]:0;}
    return static_cast<int32_t>(h->lastCapCount);
}
int32_t rangemaster_set_engine(RangemasterHandle* handle, int32_t engineId) {
    if (!handle || engineId < 0 ||
        engineId > static_cast<int32_t>(rangemaster::EngineType::PublishedCalibratedOC44)) {
        return 0;
    }
    auto cand = handle->params;
    cand.circuit.engine = static_cast<rangemaster::EngineType>(engineId);
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_transistor(RangemasterHandle* handle, int32_t transistorId) {
    if (!handle || transistorId < 0 ||
        static_cast<std::size_t>(transistorId) >= rangemaster::transistorProfileCount()) {
        return 0;
    }
    auto cand = handle->params;
    cand.circuit.transistor = static_cast<rangemaster::TransistorId>(transistorId);
    cand.circuit.customTransistor.reset();
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_transistor_by_name(RangemasterHandle* handle, const char* id) {
    if (!handle || !id) {
        return 0;
    }
    const auto* prof = rangemaster::findTransistorProfile(id);
    if (!prof) {
        return 0;
    }
    for (std::size_t i = 0; i < rangemaster::transistorProfileCount(); ++i) {
        const auto tid = static_cast<rangemaster::TransistorId>(i);
        if (&rangemaster::getTransistorProfile(tid) == prof) {
            auto cand = handle->params;
            cand.circuit.transistor = tid;
            cand.circuit.customTransistor.reset();
            return applyCandidateUpdate(handle, cand);
        }
    }
    return 0;
}

int32_t rangemaster_set_oversampling(RangemasterHandle* handle, int32_t factor) {
    if (!handle) {
        return 0;
    }
    rangemaster::OversamplingFactor os{};
    switch (factor) {
    case 1: os = rangemaster::OversamplingFactor::X1; break;
    case 2: os = rangemaster::OversamplingFactor::X2; break;
    case 4: os = rangemaster::OversamplingFactor::X4; break;
    case 8: os = rangemaster::OversamplingFactor::X8; break;
    case 16: os = rangemaster::OversamplingFactor::X16; break;
    default: return 0;
    }
    auto cand = handle->params;
    cand.oversampling = os;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_boost(RangemasterHandle* handle, double boost01) {
    if (!handle) return 0;
    auto cand = handle->params;
    cand.circuit.boost = boost01;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_pot_taper(RangemasterHandle* handle, int32_t taperId) {
    if (!handle || taperId < 0 || taperId > static_cast<int32_t>(rangemaster::PotTaper::AntiLog)) {
        return 0;
    }
    auto cand = handle->params;
    cand.circuit.potTaper = static_cast<rangemaster::PotTaper>(taperId);
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_boost_linear_approx(RangemasterHandle* handle, int32_t enabled) {
    if (!handle || (enabled != 0 && enabled != 1)) return 0;
    auto cand = handle->params;
    cand.circuit.boostLinearApprox = (enabled != 0);
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_input_volts(RangemasterHandle* handle, double voltsAtFullScale) {
    if (!handle) return 0;
    auto cand = handle->params;
    cand.inputVolts = voltsAtFullScale;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_output_ref_volts(RangemasterHandle* handle, double refVolts) {
    if (!handle) return 0;
    auto cand = handle->params;
    cand.outputRefVolts = refVolts;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_output_trim_db(RangemasterHandle* handle, double trimDb) {
    if (!handle) return 0;
    auto cand = handle->params;
    cand.outputTrimDb = trimDb;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_range_nf(RangemasterHandle* handle, double c1Nanofarads) {
    if (!handle || !std::isfinite(c1Nanofarads)) return 0;
    auto cand = handle->params;
    cand.circuit.C1 = c1Nanofarads * 1e-9;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_source_ohms(RangemasterHandle* handle, double rinOhms) {
    if (!handle) return 0;
    auto cand = handle->params;
    cand.circuit.Rin = rinOhms;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_load_ohms(RangemasterHandle* handle, double r4Ohms) {
    if (!handle) return 0;
    auto cand = handle->params;
    cand.circuit.R4 = r4Ohms;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_supply_volts(RangemasterHandle* handle, double vccVolts) {
    if (!handle) return 0;
    auto cand = handle->params;
    cand.circuit.Vcc = vccVolts;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_bias_trim(RangemasterHandle* handle, double r2Multiplier) {
    if (!handle) return 0;
    auto cand = handle->params;
    cand.circuit.biasTrim = r2Multiplier;
    return applyCandidateUpdate(handle, cand);
}

int32_t rangemaster_set_optimization_policy(RangemasterHandle* handle, uint32_t policy) {
    if (!handle || policy > 1) return 0;
    handle->engine.setExactOptimization(policy == 1);
    return 1;
}

int32_t rangemaster_set_solver_profile(RangemasterHandle* handle, int32_t profileId) {
    if (!handle || (profileId != 0 && profileId != 1)) {
        return 0;
    }
    const auto p = static_cast<rangemaster::SolverProfile>(profileId);
    handle->engine.setSolverProfile(p);
    return 1;
}

int32_t rangemaster_set_gp_ablation(RangemasterHandle* handle, uint32_t mask) {
    if (!handle || mask > 31u) {
        return 0;
    }
    auto cand = handle->params;
    cand.circuit.gpAblation = rangemaster::GummelPoonAblationFlags::fromMask(mask);
    return applyCandidateUpdate(handle, cand);
}

double rangemaster_get_sample_rate(const RangemasterHandle* handle) {
    return handle ? handle->engine.sampleRate() : 0.0;
}

double rangemaster_get_internal_sample_rate(const RangemasterHandle* handle) {
    return handle ? handle->engine.internalSampleRate() : 0.0;
}

double rangemaster_get_latency_samples(const RangemasterHandle* handle) {
    return handle ? handle->engine.latencySamples() : 0.0;
}

uint64_t rangemaster_get_matrix_rebuild_count(const RangemasterHandle* handle) {
    return handle ? handle->engine.matrixRebuildCount() : 0;
}

void rangemaster_get_conditioning(const RangemasterHandle* handle,
                                  double* outCondDyn,
                                  double* outCondDc,
                                  double* outResDyn,
                                  double* outResDc) {
    if (!handle) return;
    const auto& m = handle->engine.circuit().matrices();
    if (outCondDyn) *outCondDyn = m.condEstimateDyn;
    if (outCondDc) *outCondDc = m.condEstimateDc;
    if (outResDyn) *outResDyn = m.maxLinearResidualDyn;
    if (outResDc) *outResDc = m.maxLinearResidualDc;
}

void rangemaster_get_diagnostics(const RangemasterHandle* handle, RangemasterDiagnosticsC* outDiag) {
    if (!handle || !outDiag) return;
    const auto& d = handle->engine.diagnostics();
    outDiag->totalCalls = d.totalCalls;
    outDiag->totalIterations = d.totalIterations;
    outDiag->totalSubIterations = d.totalSubIterations;
    outDiag->maxIterationsObserved = d.maxIterationsObserved;
    outDiag->meanIterations = d.meanIterations();
    outDiag->meanSubIterations = d.meanSubIterations();
    outDiag->lastResidual = d.lastResidual;
    outDiag->maxFinalResidual = d.maxFinalResidual;
    outDiag->recoveryEvents = d.recoveryEvents;
    outDiag->convergenceFailures = d.convergenceFailures;
    outDiag->nonFiniteEvents = d.nonFiniteEvents;

    outDiag->totalNonlinearEvals = d.totalNonlinearEvals;
    outDiag->maxNonlinearEvalsPerCall = d.maxNonlinearEvalsPerCall;
    outDiag->totalJacobianEvals = d.totalJacobianEvals;
    outDiag->regularizations = d.regularizations;
    outDiag->backtrackEvents = d.backtrackEvents;
    outDiag->dcFallbackRecoveries = d.dcFallbackRecoveries;
    outDiag->homotopyRecoveries = d.homotopyRecoveries;
    outDiag->budgetExhaustionEvents = d.budgetExhaustionEvents;
    outDiag->domainGuardEvents = d.domainGuardEvents;
    outDiag->stagnationEvents = d.stagnationEvents;
    outDiag->maxConsecutiveFailures = d.maxConsecutiveFailures;
}

void rangemaster_get_dc_operating_point(const RangemasterHandle* handle, RangemasterDcOpC* outDc) {
    if (!handle || !outDc) return;
    const auto& op = handle->engine.circuit().dcOperatingPoint();
    outDc->vb = op.vb;
    outDc->ve = op.ve;
    outDc->vc = op.vc;
    outDc->veb = op.veb;
    outDc->vcb = op.vcb;
    outDc->vec = op.vec;
    outDc->ib = op.ib;
    outDc->ic = op.ic;
    outDc->ie = op.ie;
    outDc->powerWatts = op.powerWatts;
    outDc->converged = op.converged ? 1 : 0;
}

} // extern "C"
