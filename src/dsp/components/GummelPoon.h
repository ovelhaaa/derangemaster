#pragma once

#include "dsp/components/GermaniumTransistor.h"
#include "dsp/components/DiffusionCharge.h"
#include "dsp/components/TransistorProfiles.h"

namespace rangemaster {

// Evaluates the PNP internal Gummel-Poon model (Holmes, Holters & van Walstijn 2017 Eqs. 4-7)
// for internal junction voltages vn = [Veb, Vcb]^T.
BjtEvaluation evaluateGummelPoon(double veb, double vcb, const GummelPoonParams& p) noexcept;
BjtEvaluation evaluateGummelPoon(double veb, double vcb, const GummelPoonParams& p,
                                DiffusionTimes times, DiffusionCharge& diffusion) noexcept;

// Reciprocals depend only on the committed effective parameters.
struct GummelPoonCoefficients {
    explicit GummelPoonCoefficients(const GummelPoonParams&) noexcept;
    double invVar, invVaf, invVf, invVr, invVe, invVc, invBf, invBr, invIkf, invIkr;
};

[[nodiscard]] BjtEvaluation evaluateGummelPoonPrepared(double veb, double vcb, const GummelPoonParams&,
                                                      const GummelPoonCoefficients&) noexcept;
[[nodiscard]] BjtEvaluation evaluateGummelPoonPrepared(double veb, double vcb, const GummelPoonParams&,
                                                      const GummelPoonCoefficients&, DiffusionTimes,
                                                      DiffusionCharge&) noexcept;

struct GummelPoonBranches {
    double transport{}, emitterNonideal{}, collectorNonideal{}, normalizedBaseCharge{};
};
BjtEvaluation evaluateGummelPoon(double veb, double vcb, const GummelPoonParams& p,
                                DiffusionTimes times, DiffusionCharge& diffusion,
                                GummelPoonBranches& branches) noexcept;

} // namespace rangemaster
